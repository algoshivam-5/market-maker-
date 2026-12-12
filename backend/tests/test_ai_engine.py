from fastapi.testclient import TestClient
import httpx
import openai
import pytest

from app.core.config import get_settings
from app.core.exceptions import ConfigurationError, RateLimitError, UpstreamServiceError
from app.prompts import load_prompt
from app.schemas.ai import NewsInsight, StockAnalysisLLMOutput
from app.schemas.market import (
    QuantitativeRiskMetrics,
    StockDetailResponse,
    TechnicalIndicatorsSnapshot,
)
from app.schemas.news import NewsArticleOut
from app.services.ai_service import AIService
from app.services.context_builder import ContextBuilder


def _sample_market_and_news():
    quote = StockDetailResponse(
        symbol="TCS.NS",
        company_name="Tata Consultancy Services Limited",
        exchange="NSI",
        currency="INR",
        sector="Information Technology",
        industry="IT Services",
        current_price=2646.60,
        previous_close=2670.10,
        change=-23.50,
        change_percent=-0.88,
        price_status="delayed",
        market_state="REGULAR",
        price_timestamp="2026-12-11T10:00:00+00:00",
        week_52_high=3592.0,
        week_52_low=2512.0,
        market_cap=9_570_000_000_000,
        pe_ratio=None,  # Intentionally missing to verify data_limitations tracking
        eps=121.4,
        volume=2_840_000,
        beta=0.78,
        indicators=TechnicalIndicatorsSnapshot(sma_20=2710.5, sma_50=2840.2, rsi_14=32.5),
        summary="TCS is India's largest IT consulting and enterprise software services provider. " + ("X" * 400),
    )
    quant = QuantitativeRiskMetrics(
        annualized_volatility_pct=44.2,
        max_drawdown_pct=27.8,
        period_return_pct=41.5,
        beta=1.68,
    )
    articles = [
        NewsArticleOut(
            title="TCS wins European cloud modernization mandate",
            source="Economic Times",
            author="Alex Smith",
            url="https://economictimes.com/tcs-cloud-deal",
            published_at="2026-12-11T09:00:00+00:00",
            category="Technology",
            description="Enterprise clients expanded multi-year cloud migration commitments.",
            symbol="TCS.NS",
        ),
        NewsArticleOut(
            title="SEBI reviews IT disclosure norms",
            source="Mint",
            url="https://livemint.com/tcs-sebi-norms",
            published_at="2026-12-10T11:00:00+00:00",
            category="Regulations",
            description="Updated compliance disclosures remain under industry assessment.",
            symbol="TCS.NS",
        ),
    ]
    return quote, quant, articles


def test_prompts_loaded_from_separate_files():
    sys_prompt = load_prompt("stock_analysis_system.txt")
    user_prompt = load_prompt("stock_analysis_user.txt")
    chat_prompt = load_prompt("research_chat_system.txt")

    assert "NEVER invent financial figures" in sys_prompt
    assert "{market_context}" in user_prompt
    assert "{news_context}" in chat_prompt


def test_token_efficient_context_builder_tracks_missing_fields_and_caps_size():
    quote, quant, articles = _sample_market_and_news()
    prepared = ContextBuilder.prepare_analysis_context(quote, quant, articles)

    assert "Trailing P/E ratio unavailable" in prepared.missing_fields
    assert "Quote status is 'delayed'" in prepared.missing_fields_text
    assert prepared.articles_included == 2
    assert prepared.estimated_tokens < 600
    assert "https://economictimes.com/tcs-cloud-deal" in prepared.supplied_urls


def test_ai_engine_structured_output_and_url_citation_guardrail(
    client: TestClient, monkeypatch
):
    from app.api.routes import ai as ai_route

    quote, quant, articles = _sample_market_and_news()
    settings = get_settings()
    monkeypatch.setattr(settings, "AI_PROVIDER", "openai")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "sk-test-valid-mocked-key")

    monkeypatch.setattr(
        ai_route.market_data_service,
        "get_stock_detail",
        lambda _s: quote,
    )
    monkeypatch.setattr(
        ai_route.market_data_service,
        "compute_quantitative_risk",
        lambda _s, beta=None: quant,
    )
    monkeypatch.setattr(
        ai_route.news_service,
        "get_symbol_news",
        lambda **_kw: type("Feed", (), {"articles": articles})(),
    )

    # Mock OpenAI chat.completions.parse returning 1 valid cited URL + 1 hallucinated URL
    llm_payload = StockAnalysisLLMOutput(
        company="Wrong Name",  # Guardrail enforces supplied quote.company_name
        symbol="TCS.NS",
        company_overview="Fact: TCS provides IT consulting. Interpretation: Strong ROE profile.",
        summary="Fact: Trading at 2646.60 INR (-0.88%). Interpretation: Mixed near-term momentum.",
        sentiment="Neutral",
        sentiment_rationale="Assigned Neutral because cloud deal wins are offset by soft near-term US BFSI spend.",
        bullish_factors=["European cloud deal wins per Economic Times"],
        bearish_factors=["Trading below 20-day and 50-day SMAs"],
        key_risks=["44.2% annualized volatility and currency exposure"],
        key_market_events=["European cloud modernization deal", "SEBI disclosure review"],
        historical_context="1Y return +41.5% with RSI14 at 32.5.",
        news_insights=[
            NewsInsight(
                title="TCS wins European cloud modernization mandate",
                sentiment="Positive",
                summary="Enterprise clients expanded multi-year cloud migration commitments.",
                rationale="Assigned Positive due to multi-year TCV visibility.",
                source="Economic Times",
                url="https://economictimes.com/tcs-cloud-deal",
                published_at="2026-12-11T09:00:00+00:00",
            ),
            NewsInsight(
                title="Fabricated article",
                sentiment="Negative",
                summary="Hallucinated claim.",
                rationale="Should be filtered.",
                source="FakeNews",
                url="https://hallucinated-url.example.com/fake",
                published_at="2026-12-11T12:00:00+00:00",
            ),
        ],
        data_limitations=[],
        disclaimer="Great stock!",  # Guardrail replaces non-compliant disclaimer
    )

    class FakeCompletions:
        @staticmethod
        def parse(**_kwargs):
            msg = type("Msg", (), {"parsed": llm_payload, "refusal": None})()
            choice = type("Choice", (), {"message": msg})()
            return type("Completion", (), {"choices": [choice]})()

    class FakeOpenAI:
        def __init__(self, **_kw):
            self.chat = type("Chat", (), {"completions": FakeCompletions()})()

    monkeypatch.setattr("app.services.ai_service.OpenAI", FakeOpenAI)

    resp = client.post(
        "/api/ai/analyze",
        json={"symbol": "TCS.NS", "analysis_type": "full"},
    )
    assert resp.status_code == 200
    body = resp.json()

    assert body["company"] == "Tata Consultancy Services Limited"
    assert body["symbol"] == "TCS.NS"
    assert body["sentiment"] == "Neutral"
    # Hallucinated URL filtered out; grounded URL preserved
    assert len(body["news_insights"]) == 1
    assert body["news_insights"][0]["url"] == "https://economictimes.com/tcs-cloud-deal"
    # Missing P/E automatically merged into data_limitations
    assert any("Trailing P/E" in item for item in body["data_limitations"])
    # Compliant disclaimer enforced
    assert "not" in body["disclaimer"].lower() and "advice" in body["disclaimer"].lower()
    assert body["context_stats"]["articles_supplied"] == 2


def test_ai_service_handles_missing_key_rate_limit_and_auth_error(monkeypatch):
    quote, quant, articles = _sample_market_and_news()
    service = AIService()
    settings = get_settings()

    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "")
    with pytest.raises(ConfigurationError):
        service.analyze_stock(quote, quant, articles)

    monkeypatch.setattr(settings, "AI_PROVIDER", "openai")
    monkeypatch.setattr(settings, "OPENAI_API_KEY", "sk-test-key")
    req = httpx.Request("POST", "https://api.openai.com/v1/chat/completions")

    class RateLimitedOpenAI:
        def __init__(self, **_kw):
            def raise_rl(**_k):
                resp = httpx.Response(429, request=req)
                raise openai.RateLimitError("Rate limit", response=resp, body=None)

            self.chat = type(
                "Chat", (), {"completions": type("C", (), {"parse": staticmethod(raise_rl)})()}
            )()

    monkeypatch.setattr("app.services.ai_service.OpenAI", RateLimitedOpenAI)
    with pytest.raises(RateLimitError):
        service.analyze_stock(quote, quant, articles)

    class AuthErrorOpenAI:
        def __init__(self, **_kw):
            def raise_auth(**_k):
                resp = httpx.Response(401, request=req)
                raise openai.AuthenticationError("Invalid key", response=resp, body=None)

            self.chat = type(
                "Chat", (), {"completions": type("C", (), {"parse": staticmethod(raise_auth)})()}
            )()

    monkeypatch.setattr("app.services.ai_service.OpenAI", AuthErrorOpenAI)
    with pytest.raises(UpstreamServiceError):
        service.analyze_stock(quote, quant, articles)


def test_ai_service_supports_gemini_provider(monkeypatch):
    quote, quant, articles = _sample_market_and_news()
    service = AIService()
    settings = get_settings()

    monkeypatch.setattr(settings, "AI_PROVIDER", "gemini")
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "AQ.mock-gemini-key")
    monkeypatch.setattr(settings, "GEMINI_MODEL", "gemini-3-flash-preview")

    expected = StockAnalysisLLMOutput(
        company=quote.company_name,
        symbol=quote.symbol,
        company_overview="Fact: TCS is an Indian IT services leader.",
        summary="Fact: Trading at 2646.60 INR. Interpretation: Balanced cloud demand.",
        sentiment="Neutral",
        sentiment_rationale="Assigned Neutral as cloud deals offset cautious near-term spend.",
        bullish_factors=["Cloud deal pipeline"],
        bearish_factors=["Below 20D/50D SMA"],
        key_risks=["Currency fluctuation"],
        key_market_events=["European cloud deal"],
        historical_context="RSI14 at 32.5.",
        news_insights=[],
        data_limitations=[],
        disclaimer="Informational research only, not financial advice.",
    )

    monkeypatch.setattr(
        "app.services.ai_service.GeminiClient.generate_structured",
        staticmethod(lambda **_kw: expected),
    )

    res = service.analyze_stock(quote, quant, articles)
    assert res.model == "gemini-3-flash-preview"
    assert res.symbol == "TCS.NS"
    assert res.sentiment == "Neutral"
