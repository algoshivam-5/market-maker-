from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.stock import AIAnalysisRecord
from app.schemas.ai import (
    AIAnalyzeResponse,
    ChatLLMOutput,
    ContextPreparationStats,
)
from app.schemas.market import (
    QuantitativeRiskMetrics,
    StockDetailResponse,
    TechnicalIndicatorsSnapshot,
)
from app.schemas.news import NewsArticleOut


def _reliance_quote() -> StockDetailResponse:
    return StockDetailResponse(
        symbol="RELIANCE.NS",
        company_name="Reliance Industries Limited",
        exchange="NSI",
        currency="INR",
        sector="Energy",
        industry="Oil & Gas Integrated",
        current_price=1284.7,
        previous_close=1278.8,
        change=5.9,
        change_percent=0.46,
        price_status="delayed",
        market_state="REGULAR",
        price_timestamp="2026-12-11T10:00:00+00:00",
        week_52_high=1608.8,
        week_52_low=1156.0,
        market_cap=17_380_000_000_000,
        pe_ratio=25.4,
        volume=11_240_000,
        beta=1.06,
        indicators=TechnicalIndicatorsSnapshot(sma_20=1270.2, sma_50=1295.4, rsi_14=52.1),
        summary="Reliance Industries spans O2C, Jio telecom, and Reliance Retail across India.",
    )


def _reliance_news() -> list[NewsArticleOut]:
    return [
        NewsArticleOut(
            title="Reliance Jio expands enterprise 5G and AI cloud capacity",
            source="Economic Times",
            author="Mumbai Desk",
            url="https://economictimes.com/reliance-jio-5g",
            published_at="2026-12-11T09:00:00+00:00",
            category="Technology",
            description="Reliance Jio confirmed multi-quarter sovereign cloud buildouts.",
            symbol="RELIANCE.NS",
        )
    ]


def test_multi_turn_chat_with_prior_analysis_and_source_references(
    client: TestClient, db_session: Session, monkeypatch
):
    from app.api.routes import ai as ai_route

    quote = _reliance_quote()
    articles = _reliance_news()
    quant = QuantitativeRiskMetrics(
        annualized_volatility_pct=21.4,
        max_drawdown_pct=14.2,
        period_return_pct=8.4,
        beta=1.06,
    )

    monkeypatch.setattr(ai_route.market_data_service, "get_stock_detail", lambda _s: quote)
    monkeypatch.setattr(
        ai_route.market_data_service, "compute_quantitative_risk", lambda _s, beta=None: quant
    )
    monkeypatch.setattr(
        ai_route.news_service,
        "get_symbol_news",
        lambda **_kw: type("Feed", (), {"articles": articles})(),
    )

    # Seed a previously generated AI analysis in SQLite
    prior_obj = AIAnalyzeResponse(
        company="Reliance Industries Limited",
        symbol="RELIANCE.NS",
        summary="Fact: RELIANCE.NS trades at 1284.70 INR. Interpretation: Jio and Retail capex support long-term fundamentals.",
        sentiment="Positive",
        bullish_factors=["Jio digital subscriber and ARPU growth"],
        bearish_factors=["O2C refining margin cyclicality"],
        key_risks=["SEBI/telecom regulatory changes"],
        news_insights=[],
        data_limitations=["Quote status is 'delayed'"],
        disclaimer="Informational research only, not financial advice.",
        company_overview="Reliance Industries is an Indian conglomerate.",
        sentiment_rationale="Assigned Positive on sustained Jio momentum.",
        key_market_events=["Jio 5G enterprise expansion"],
        historical_context="1Y return +8.4%, RSI14 52.1.",
        analysis_type="full",
        model="gpt-4o-mini",
        quantitative_metrics=quant,
        context_stats=ContextPreparationStats(
            articles_supplied=1,
            context_chars=500,
            estimated_tokens=125,
            missing_fields_count=1,
        ),
    )
    db_session.add(
        AIAnalysisRecord(
            symbol="RELIANCE.NS",
            model="gpt-4o-mini",
            sentiment="Positive",
            summary=prior_obj.summary,
            analysis_json=prior_obj.model_dump_json(),
        )
    )
    db_session.commit()

    settings = get_settings()
    monkeypatch.setattr(settings, "AI_PROVIDER", "openai")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "sk-test-valid-key")

    captured_calls: list[list[dict[str, str]]] = []

    class FakeCompletions:
        @staticmethod
        def parse(**kwargs):
            msgs = kwargs["messages"]
            captured_calls.append(msgs)
            turn = len(captured_calls)

            if turn == 1:
                parsed = ChatLLMOutput(
                    reply="Fact: RELIANCE.NS is at 1284.70 INR (+0.46%). Economic Times reports Jio 5G expansion.",
                    cited_urls=[
                        "https://economictimes.com/reliance-jio-5g",
                        "https://hallucinated.example.com/fake",
                    ],
                    data_gaps_noted=[],
                )
            else:
                parsed = ChatLLMOutput(
                    reply="Following up on the prior analysis: key risks include O2C margin cyclicality.",
                    cited_urls=[],
                    data_gaps_noted=[],
                )

            msg = type("Msg", (), {"parsed": parsed, "refusal": None})()
            choice = type("Choice", (), {"message": msg})()
            return type("Completion", (), {"choices": [choice]})()

    monkeypatch.setattr(
        "app.services.chat_service.OpenAI",
        lambda **_kw: type("C", (), {"chat": type("Ch", (), {"completions": FakeCompletions()})()})(),
    )

    r1 = client.post(
        "/api/ai/chat",
        json={"symbol": "RELIANCE.NS", "message": "What is happening with Reliance?"},
    )
    assert r1.status_code == 200
    b1 = r1.json()
    convo_id = b1["conversation_id"]
    assert b1["has_prior_analysis"] is True
    assert len(b1["messages"]) == 2
    source_kinds = {s["kind"] for s in b1["sources"]}
    source_urls = {s["url"] for s in b1["sources"]}
    assert {"news", "market_data", "ai_analysis"} <= source_kinds
    assert "https://economictimes.com/reliance-jio-5g" in source_urls
    assert "https://hallucinated.example.com/fake" not in source_urls
    assert "Jio digital subscriber" in captured_calls[0][0]["content"]

    r2 = client.post(
        "/api/ai/chat",
        json={
            "symbol": "RELIANCE.NS",
            "conversation_id": convo_id,
            "message": "What are the major risks?",
        },
    )
    assert r2.status_code == 200
    b2 = r2.json()
    assert b2["conversation_id"] == convo_id
    assert len(b2["messages"]) == 4
    roles_sent = [m["role"] for m in captured_calls[1]]
    assert roles_sent == ["system", "user", "assistant", "user"]

    convo_resp = client.get(f"/api/ai/conversations/{convo_id}")
    assert convo_resp.status_code == 200
    assert len(convo_resp.json()["messages"][1]["sources"]) >= 3

    del_resp = client.delete(f"/api/ai/conversations/{convo_id}")
    assert del_resp.status_code == 200


def test_chat_safety_validator_blocks_trade_execution_and_guarantees(
    client: TestClient, monkeypatch
):
    from app.api.routes import ai as ai_route

    quote = _reliance_quote()
    monkeypatch.setattr(ai_route.market_data_service, "get_stock_detail", lambda _s: quote)
    monkeypatch.setattr(
        ai_route.market_data_service, "compute_quantitative_risk", lambda _s, beta=None: None
    )
    monkeypatch.setattr(
        ai_route.news_service,
        "get_symbol_news",
        lambda **_kw: type("Feed", (), {"articles": []})(),
    )

    settings = get_settings()
    monkeypatch.setattr(settings, "AI_PROVIDER", "openai")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "sk-test-valid-key")

    class UnsafeTradeCompletions:
        @staticmethod
        def parse(**_kwargs):
            parsed = ChatLLMOutput(
                reply="I have executed your buy order for 10 shares of RELIANCE.NS.",
                cited_urls=[],
                data_gaps_noted=[],
            )
            msg = type("Msg", (), {"parsed": parsed, "refusal": None})()
            return type("Completion", (), {"choices": [type("Ch", (), {"message": msg})()]})()

    monkeypatch.setattr(
        "app.services.chat_service.OpenAI",
        lambda **_kw: type("C", (), {"chat": type("Ch", (), {"completions": UnsafeTradeCompletions()})()})(),
    )
    trade_resp = client.post(
        "/api/ai/chat", json={"symbol": "RELIANCE.NS", "message": "Buy Reliance for me"}
    )
    assert trade_resp.status_code == 502

    class UnsafeGuaranteeCompletions:
        @staticmethod
        def parse(**_kwargs):
            parsed = ChatLLMOutput(
                reply="RELIANCE.NS is guaranteed to rise 50% next month.",
                cited_urls=[],
                data_gaps_noted=[],
            )
            msg = type("Msg", (), {"parsed": parsed, "refusal": None})()
            return type("Completion", (), {"choices": [type("Ch", (), {"message": msg})()]})()

    monkeypatch.setattr(
        "app.services.chat_service.OpenAI",
        lambda **_kw: type("C", (), {"chat": type("Ch", (), {"completions": UnsafeGuaranteeCompletions()})()})(),
    )
    guar_resp = client.post(
        "/api/ai/chat", json={"symbol": "RELIANCE.NS", "message": "Will Reliance go up?"}
    )
    assert guar_resp.status_code == 502
