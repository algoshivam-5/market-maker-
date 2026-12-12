from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.core.logging import redact_sensitive
from app.core.rate_limiter import rate_limiter


def test_sensitive_data_redaction_strips_keys_and_tokens():
    raw = (
        "401 Unauthorized for https://newsapi.org/v2/everything?q=AAPL&apiKey=secret12345 "
        "using Bearer my.jwt.token and key sk-proj-abcdef1234567890 and AQ.Ab8RN6secretGeminiKey123"
    )
    sanitized = redact_sensitive(raw)
    assert "secret12345" not in sanitized
    assert "my.jwt.token" not in sanitized
    assert "abcdef1234567890" not in sanitized
    assert "Ab8RN6secretGeminiKey123" not in sanitized
    assert "apiKey=[REDACTED]" in sanitized
    assert "Bearer [REDACTED]" in sanitized
    assert "sk-[REDACTED]" in sanitized
    assert "AQ.[REDACTED]" in sanitized


def test_rate_limiter_enforces_limit_and_exempts_health(client: TestClient, monkeypatch):
    rate_limiter.clear()
    settings = get_settings()
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    monkeypatch.setattr(settings, "RATE_LIMIT_PER_MINUTE", 2)
    monkeypatch.setattr(settings, "AI_RATE_LIMIT_PER_MINUTE", 1)

    # Health check is exempt from rate limiting
    for _ in range(4):
        assert client.get("/api/health").status_code == 200

    # Watchlists endpoint allows 2 requests, blocks 3rd with 429
    assert client.get("/api/watchlists").status_code == 200
    assert client.get("/api/watchlists").status_code == 200
    blocked = client.get("/api/watchlists")
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "rate_limit_exceeded"
    assert "Retry-After" in blocked.headers

    rate_limiter.clear()
