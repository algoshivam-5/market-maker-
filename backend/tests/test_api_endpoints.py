from datetime import datetime, timezone
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import ResourceNotFoundError, UpstreamServiceError
from app.models.stock import ChatConversation, ChatMessage, NewsArticleRecord
from app.schemas.ai import (
    AIAnalyzeResponse,
    ContextPreparationStats,
    NewsInsight,
)
from app.schemas.market import (
    MarketIndexQuote,
    MarketOverviewResponse,
    PricePoint,
    QuantitativeRiskMetrics,
    StockDetailResponse,
    StockHistoryResponse,
    StockSearchResponse,
    StockSearchResult,
)
from app.schemas.news import NewsArticleOut


def _sample_quote(symbol: str = "RELIANCE.NS") -> StockDetailResponse:
    return StockDetailResponse(
        symbol=symbol,
        company_name="Reliance Industries Limited",
        exchange="NSI",
        currency="INR",
        sector="Energy",
        industry="Oil & Gas Integrated",
        current_price=1284.70,
        previous_close=1278.80,
        change=5.90,
        change_percent=0.46,
        day_high=1291.4,
        day_low=1274.2,
        week_52_high=1608.8,
        week_52_low=1156.0,
        market_cap=17380000000000,
        pe_ratio=25.4,
        volume=11240000,
        beta=1.06,
        summary="Reliance Industries operates O2C, Jio telecom, and Reliance Retail across India.",
    )


def test_health_and_swagger_docs(client: TestClient):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["database"] == "connected"

    docs_resp = client.get("/docs")
    assert docs_resp.status_code == 200
    openapi_resp = client.get("/openapi.json")
    assert openapi_resp.status_code == 200
    assert "/api/health" in openapi_resp.json()["paths"]


def test_market_overview_success_and_upstream_error(client: TestClient, monkeypatch):
    from app.api.routes import market as market_route

    mock_overview = MarketOverviewResponse(
        as_of=datetime.now(timezone.utc),
        indices=[
            MarketIndexQuote(
                symbol="^NSEI",
                name="NIFTY 50",
                region="India NSE",
                price=25719.45,
                previous_close=25576.65,
                change=142.8,
                change_percent=0.56,
            )
        ],
    )
    monkeypatch.setattr(
        market_route.market_data_service,
        "get_market_overview",
        lambda: mock_overview,
    )
    resp = client.get("/api/market/overview")
    assert resp.status_code == 200
    assert resp.json()["indices"][0]["symbol"] == "^NSEI"

    def raise_upstream():
        raise UpstreamServiceError("Upstream market feed unavailable")

    monkeypatch.setattr(
        market_route.market_data_service, "get_market_overview", raise_upstream
    )
    err_resp = client.get("/api/market/overview")
    assert err_resp.status_code == 502
    assert err_resp.json()["error"]["code"] == "upstream_service_error"


def test_stocks_search_detail_and_history(client: TestClient, monkeypatch):
    from app.api.routes import stocks as stocks_route

    monkeypatch.setattr(
        stocks_route.market_data_service,
        "search_stocks",
        lambda query, limit=10: StockSearchResponse(
            query=query,
            count=1,
            results=[
                StockSearchResult(
                    symbol="RELIANCE.NS",
                    short_name="Reliance Industries",
                    long_name="Reliance Industries Limited",
                    exchange="NSI",
                    quote_type="EQUITY",
                )
            ],
        ),
    )

    search_ok = client.get("/api/stocks/search", params={"q": "Reliance"})
    assert search_ok.status_code == 200
    assert search_ok.json()["results"][0]["symbol"] == "RELIANCE.NS"

    search_invalid = client.get("/api/stocks/search", params={"q": ""})
    assert search_invalid.status_code == 422

    monkeypatch.setattr(
        stocks_route.market_data_service,
        "get_stock_detail",
        lambda symbol: _sample_quote(symbol.upper()),
    )
    detail_ok = client.get("/api/stocks/RELIANCE.NS")
    assert detail_ok.status_code == 200
    assert detail_ok.json()["symbol"] == "RELIANCE.NS"

    def not_found(_symbol: str):
        raise ResourceNotFoundError("Stock symbol 'INVALID99' was not found.")

    monkeypatch.setattr(stocks_route.market_data_service, "get_stock_detail", not_found)
    detail_missing = client.get("/api/stocks/INVALID99")
    assert detail_missing.status_code == 404
    assert detail_missing.json()["error"]["code"] == "resource_not_found"

    monkeypatch.setattr(
        stocks_route.market_data_service,
        "get_stock_history",
        lambda symbol, period="3mo", interval="1d": StockHistoryResponse(
            symbol=symbol.upper(),
            period=period,
            interval=interval,
            points=[
                PricePoint(
                    date="2026-12-10",
                    open=226.0,
                    high=228.5,
                    low=225.5,
                    close=227.9,
                    volume=41000000,
                )
            ],
        ),
    )
    hist_ok = client.get("/api/stocks/AAPL/history", params={"period": "1mo", "interval": "1d"})
    assert hist_ok.status_code == 200
    assert len(hist_ok.json()["points"]) == 1

    hist_bad = client.get("/api/stocks/AAPL/history", params={"period": "99y"})
    assert hist_bad.status_code == 422


def test_news_endpoints_and_sqlite_persistence(
    client: TestClient, db_session: Session, monkeypatch
):
    from app.services import news_service as news_module
    from app.api.routes import news as news_route

    sample_articles = [
        NewsArticleOut(
            title="Market rallies on strong tech earnings",
            source="Reuters",
            url="https://example.com/news/1",
            published_at="2026-12-11T12:00:00Z",
            description="Tech leaders lift broad market.",
            symbol="MARKET",
        )
    ]

    monkeypatch.setattr(
        news_module.news_service,
        "_fetch_yfinance_news",
        lambda ticker_symbol, default_symbol, limit: [
            NewsArticleOut(
                title=f"Headline for {default_symbol}",
                source="Yahoo Finance",
                url=f"https://example.com/{default_symbol}/1",
                published_at="2026-12-11T12:00:00Z",
                description="Financial news summary.",
                symbol=default_symbol,
            )
        ],
    )
    monkeypatch.setattr(
        news_route.market_data_service,
        "get_stock_detail",
        lambda symbol: _sample_quote(symbol.upper()),
    )

    # Force yfinance branch deterministically in unit test
    settings = get_settings()
    monkeypatch.setattr(settings, "NEWS_API_KEY", "")

    general_resp = client.get("/api/news")
    assert general_resp.status_code == 200
    assert general_resp.json()["count"] == 1

    symbol_resp = client.get("/api/news/RELIANCE.NS")
    assert symbol_resp.status_code == 200
    assert symbol_resp.json()["symbol"] == "RELIANCE.NS"

    stored = db_session.query(NewsArticleRecord).all()
    assert len(stored) == 2


def test_ai_analyze_requires_key_and_returns_structured_output(
    client: TestClient, monkeypatch
):
    from app.api.routes import ai as ai_route

    monkeypatch.setattr(
        ai_route.market_data_service,
        "get_stock_detail",
        lambda symbol: _sample_quote(symbol.upper()),
    )
    monkeypatch.setattr(
        ai_route.market_data_service,
        "compute_quantitative_risk",
        lambda symbol, beta=None: QuantitativeRiskMetrics(
            annualized_volatility_pct=24.5,
            max_drawdown_pct=13.2,
            period_return_pct=28.4,
            beta=beta,
        ),
    )
    monkeypatch.setattr(
        ai_route.news_service,
        "get_symbol_news",
        lambda **_kwargs: type("Feed", (), {"articles": []})(),
    )

    # Without any AI key, must return 503 (never fake AI responses)
    settings = get_settings()
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "")
    unconfigured = client.post(
        "/api/ai/analyze", json={"symbol": "RELIANCE.NS", "analysis_type": "full"}
    )
    assert unconfigured.status_code == 503
    assert unconfigured.json()["error"]["code"] == "service_not_configured"

    # With mocked AI service method, returns required structured JSON keys
    monkeypatch.setattr(
        ai_route.ai_service,
        "analyze_stock",
        lambda quote, quant, articles, analysis_type="full": AIAnalyzeResponse(
            company=quote.company_name,
            symbol=quote.symbol,
            summary="Fact: Apple trades at 229.45 USD. Interpretation: Stable services profile.",
            sentiment="Positive",
            bullish_factors=["High gross margin services"],
            bearish_factors=["Trailing P/E multiple sensitivity"],
            key_risks=["Consumer hardware demand cyclicality"],
            news_insights=[
                NewsInsight(
                    title="Services hit record",
                    sentiment="Positive",
                    summary="Recurring services revenue reached a new high.",
                    rationale="Assigned Positive due to expanding recurring margin mix.",
                    source="Reuters",
                    url="https://example.com/apple-services",
                    published_at="2026-12-11T12:00:00Z",
                )
            ],
            data_limitations=["Quote status is 'last_available', not real-time"],
            disclaimer="Informational research only, not professional financial advice.",
            company_overview="Apple designs consumer hardware and software services.",
            sentiment_rationale="Assigned Positive because services growth outweighed macro caution.",
            key_market_events=["Quarterly services milestone"],
            historical_context="1Y return +28.4% with 24.5% annualized volatility.",
            analysis_type=analysis_type,
            model="gpt-4o-mini",
            quantitative_metrics=quant,
            context_stats=ContextPreparationStats(
                articles_supplied=len(articles),
                context_chars=420,
                estimated_tokens=105,
                missing_fields_count=1,
            ),
        ),
    )

    ok_resp = client.post(
        "/api/ai/analyze", json={"symbol": "RELIANCE.NS", "analysis_type": "full"}
    )
    assert ok_resp.status_code == 200
    data = ok_resp.json()
    for key in [
        "company",
        "symbol",
        "summary",
        "sentiment",
        "bullish_factors",
        "bearish_factors",
        "key_risks",
        "news_insights",
        "data_limitations",
        "disclaimer",
    ]:
        assert key in data
    assert data["sentiment"] == "Positive"


def test_ai_chat_persists_conversation_and_messages(
    client: TestClient, db_session: Session, monkeypatch
):
    from app.api.routes import ai as ai_route

    monkeypatch.setattr(
        ai_route.market_data_service,
        "get_stock_detail",
        lambda symbol: _sample_quote(symbol.upper()),
    )
    monkeypatch.setattr(
        ai_route.news_service,
        "get_symbol_news",
        lambda **_kwargs: type("Feed", (), {"articles": []})(),
    )

    monkeypatch.setattr(
        ai_route.market_data_service,
        "compute_quantitative_risk",
        lambda symbol, beta=None: QuantitativeRiskMetrics(
            annualized_volatility_pct=24.5,
            max_drawdown_pct=13.2,
            period_return_pct=28.4,
            beta=beta,
        ),
    )

    settings = get_settings()
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "")
    missing_key_resp = client.post(
        "/api/ai/chat", json={"symbol": "RELIANCE.NS", "message": "What is the risk?"}
    )
    assert missing_key_resp.status_code == 503

    from app.schemas.ai import ChatLLMOutput

    monkeypatch.setattr(settings, "AI_PROVIDER", "openai")
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "sk-test-chat-key")

    class FakeCompletions:
        @staticmethod
        def parse(**_kwargs):
            parsed = ChatLLMOutput(
                reply="Grounded analysis for RELIANCE.NS: Trailing P/E is 25.4x.",
                cited_urls=[],
                data_gaps_noted=[],
            )
            msg = type("Msg", (), {"parsed": parsed, "refusal": None})()
            choice = type("Choice", (), {"message": msg})()
            return type("Completion", (), {"choices": [choice]})()

    monkeypatch.setattr(
        "app.services.chat_service.OpenAI",
        lambda **_kw: type("Client", (), {"chat": type("Chat", (), {"completions": FakeCompletions()})()})(),
    )

    chat_resp = client.post(
        "/api/ai/chat",
        json={"symbol": "RELIANCE.NS", "message": "How does valuation look?"},
    )
    assert chat_resp.status_code == 200
    payload = chat_resp.json()
    assert payload["symbol"] == "RELIANCE.NS"
    assert len(payload["messages"]) == 2

    convos = db_session.query(ChatConversation).all()
    msgs = db_session.query(ChatMessage).all()
    assert len(convos) == 1
    assert len(msgs) == 2

    list_resp = client.get("/api/ai/conversations", params={"symbol": "RELIANCE.NS"})
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 1


def test_watchlist_and_saved_stocks_crud(client: TestClient):
    create_wl = client.post(
        "/api/watchlists",
        json={"name": "Core Tech", "description": "Mega-cap compounders"},
    )
    assert create_wl.status_code == 201
    wl_id = create_wl.json()["id"]

    add_stock = client.post(
        f"/api/watchlists/{wl_id}/stocks",
        json={"symbol": "TCS.NS", "company_name": "Tata Consultancy Services"},
    )
    assert add_stock.status_code == 201
    assert add_stock.json()["symbol"] == "TCS.NS"

    list_wl = client.get("/api/watchlists")
    assert list_wl.status_code == 200
    assert list_wl.json()[0]["stocks"][0]["symbol"] == "TCS.NS"

    del_stock = client.delete(f"/api/watchlists/{wl_id}/stocks/TCS.NS")
    assert del_stock.status_code == 200
