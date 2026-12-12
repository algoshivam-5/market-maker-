from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.stock import NewsArticleRecord
from app.schemas.market import StockDetailResponse
from app.schemas.news import NewsArticleOut
from app.services.news_service import NewsService


def _sample_reliance_quote() -> StockDetailResponse:
    return StockDetailResponse(
        symbol="RELIANCE.NS",
        company_name="Reliance Industries Limited",
        exchange="NSI",
        currency="INR",
        sector="Energy",
        industry="Oil & Gas",
        current_price=1284.7,
        previous_close=1278.8,
        change=5.9,
        change_percent=0.46,
    )


def test_categorization_covers_all_six_categories():
    assert NewsService.categorize_article("TCS Q4 earnings beat EPS estimates") == "Earnings"
    assert NewsService.categorize_article("Infosys announces new AI acquisition") == "Company announcements"
    assert NewsService.categorize_article("Reliance Jio unveils next-gen GPU cloud infrastructure") == "Technology"
    assert NewsService.categorize_article("SEBI issues new regulatory compliance policy") == "Regulations"
    assert NewsService.categorize_article("RBI holds repo rate amid CPI inflation data") == "Economic events"
    assert NewsService.categorize_article("Nifty 50 equities advance in afternoon session") == "Market trends"


def test_dedup_expiry_and_copyright_safe_snippet():
    now = datetime.now(timezone.utc)
    fresh_ts = (now - timedelta(hours=2)).isoformat()
    older_ts = (now - timedelta(hours=5)).isoformat()
    expired_ts = (now - timedelta(days=45)).isoformat()

    raw = [
        NewsArticleOut(
            title="NVDA AI Data Center Revenue Jumps",
            source="Reuters",
            author="Jane Doe",
            url="https://example.com/nvda-1?utm_source=feed",
            published_at=fresh_ts,
            category="Earnings",
            description="Strong demand",
        ),
        # Duplicate by normalized URL (different tracking query param)
        NewsArticleOut(
            title="NVDA AI Data Center Revenue Jumps (Syndicated)",
            source="Yahoo",
            url="https://example.com/nvda-1?ref=partner",
            published_at=older_ts,
            category="Earnings",
            description="Duplicate URL",
        ),
        # Duplicate by normalized title
        NewsArticleOut(
            title="NVDA AI Data Center Revenue Jumps!",
            source="CNBC",
            url="https://example.com/nvda-copy",
            published_at=older_ts,
            category="Earnings",
            description="Duplicate title",
        ),
        # Removed placeholder must be excluded
        NewsArticleOut(
            title="[Removed]",
            source="Unknown",
            url="https://example.com/removed",
            published_at=fresh_ts,
            category="Market trends",
        ),
        # Expired (>30 days old) must not appear as fresh news
        NewsArticleOut(
            title="Old Quarterly Report",
            source="Archive",
            url="https://example.com/expired",
            published_at=expired_ts,
            category="Earnings",
        ),
    ]

    result = NewsService.deduplicate_and_filter(raw, now_utc=now)
    assert len(result) == 1
    assert result[0].title == "NVDA AI Data Center Revenue Jumps"
    assert result[0].author == "Jane Doe"

    long_body = "A" * 350 + " [+4200 chars]"
    snippet = NewsService.sanitize_snippet(long_body)
    assert "[+4200 chars]" not in snippet
    assert len(snippet) <= NewsService.MAX_SNIPPET_LENGTH


def test_newsapi_company_and_ticker_pagination_date_filters_and_cache(
    client: TestClient, db_session: Session, monkeypatch
):
    from app.api.routes import news as news_route

    now = datetime.now(timezone.utc)
    today_iso = now.strftime("%Y-%m-%d")
    yesterday_iso = (now - timedelta(days=1)).strftime("%Y-%m-%d")

    monkeypatch.setattr(
        news_route.market_data_service,
        "get_stock_detail",
        lambda _symbol: _sample_reliance_quote(),
    )

    settings = get_settings()
    monkeypatch.setattr(settings, "NEWS_API_KEY", "test_newsapi_key_value")

    api_calls = {"count": 0, "last_q": ""}

    class FakeResponse:
        status_code = 200

        def raise_for_status(self):
            return None

        def json(self):
            return {
                "status": "ok",
                "articles": [
                    {
                        "source": {"name": "Bloomberg"},
                        "author": "Mark Gurman",
                        "title": "Reliance Jio unveils sovereign AI cloud silicon",
                        "description": "Reliance announces chip roadmap [+1500 chars]",
                        "url": "https://bloomberg.com/reliance-jio-ai",
                        "publishedAt": f"{today_iso}T14:00:00Z",
                    },
                    {
                        "source": {"name": "Economic Times"},
                        "author": "Tim Higgins",
                        "title": "Reliance quarterly earnings beat revenue forecasts",
                        "description": "Jio & Retail revenue climbed sharply.",
                        "url": "https://economictimes.com/reliance-earnings",
                        "publishedAt": f"{today_iso}T11:00:00Z",
                    },
                    {
                        "source": {"name": "Mint"},
                        "author": "Reporter",
                        "title": "SEBI regulators review telecom compliance",
                        "description": "Regulatory policy update.",
                        "url": "https://livemint.com/reliance-sebi",
                        "publishedAt": f"{yesterday_iso}T09:00:00Z",
                    },
                ],
            }

    def fake_get(url, params=None, timeout=8):
        api_calls["count"] += 1
        api_calls["last_q"] = (params or {}).get("q", "")
        return FakeResponse()

    monkeypatch.setattr("app.services.news_service.requests.get", fake_get)

    # Page 1 (size 2) -> queries company name + ticker and caches
    resp_p1 = client.get(
        "/api/news/RELIANCE.NS",
        params={"page": 1, "page_size": 2, "from_date": yesterday_iso, "to_date": today_iso},
    )
    assert resp_p1.status_code == 200
    body1 = resp_p1.json()
    assert body1["provider"] == "newsapi"
    assert body1["total_count"] == 3
    assert body1["total_pages"] == 2
    assert body1["has_next"] is True
    assert body1["has_prev"] is False
    assert body1["cached"] is False
    assert len(body1["articles"]) == 2
    assert "Reliance" in api_calls["last_q"] and "RELIANCE" in api_calls["last_q"]

    # Page 2 hits TTL cache (no extra NewsAPI HTTP call)
    resp_p2 = client.get(
        "/api/news/RELIANCE.NS",
        params={"page": 2, "page_size": 2, "from_date": yesterday_iso, "to_date": today_iso},
    )
    assert resp_p2.status_code == 200
    body2 = resp_p2.json()
    assert body2["cached"] is True
    assert body2["has_next"] is False
    assert body2["has_prev"] is True
    assert len(body2["articles"]) == 1
    assert api_calls["count"] == 1

    # Category filter
    resp_cat = client.get(
        "/api/news/RELIANCE.NS",
        params={"category": "Earnings", "from_date": yesterday_iso, "to_date": today_iso},
    )
    assert resp_cat.status_code == 200
    assert resp_cat.json()["total_count"] == 1
    assert resp_cat.json()["articles"][0]["category"] == "Earnings"

    # Invalid date range -> 400
    bad_dates = client.get(
        "/api/news/RELIANCE.NS",
        params={"from_date": today_iso, "to_date": yesterday_iso},
    )
    assert bad_dates.status_code == 400

    # Verify DB persistence with author & category
    rows = db_session.query(NewsArticleRecord).all()
    assert len(rows) == 3
    assert any(r.author == "Mark Gurman" for r in rows)


def test_newsapi_failure_falls_back_gracefully_and_502_when_all_fail(
    client: TestClient, monkeypatch
):
    from app.services import news_service as news_module

    settings = get_settings()
    monkeypatch.setattr(settings, "NEWS_API_KEY", "test_key")

    class ErrorResponse:
        status_code = 500

        def raise_for_status(self):
            raise RuntimeError("NewsAPI 500")

    monkeypatch.setattr(
        "app.services.news_service.requests.get", lambda *a, **kw: ErrorResponse()
    )
    monkeypatch.setattr(
        news_module.news_service,
        "_fetch_yfinance_news",
        lambda *_args, **_kwargs: [],
    )

    resp = client.get("/api/news")
    assert resp.status_code == 502
    assert resp.json()["error"]["code"] == "upstream_service_error"
