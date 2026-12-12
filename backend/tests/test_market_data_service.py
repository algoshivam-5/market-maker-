from fastapi.testclient import TestClient
import pandas as pd
import pytest

from app.core.exceptions import (
    RateLimitError,
    ResourceNotFoundError,
    ValidationDomainError,
)
from app.services.market_data_service import MarketDataService


def _make_sample_history(days: int = 70, start_price: float = 1200.0) -> pd.DataFrame:
    dates = pd.date_range(end="2026-12-11", periods=days, freq="B", tz="UTC")
    closes = [start_price + i * 2.5 for i in range(days)]
    return pd.DataFrame(
        {
            "Open": [c - 4.0 for c in closes],
            "High": [c + 6.0 for c in closes],
            "Low": [c - 6.0 for c in closes],
            "Close": closes,
            "Volume": [8_000_000 + i * 1000 for i in range(days)],
        },
        index=dates,
    )


def test_symbol_validation_enforces_indian_market_symbols():
    service = MarketDataService()
    assert service.validate_symbol(" reliance ") == "RELIANCE.NS"
    assert service.validate_symbol("TCS.NS") == "TCS.NS"
    assert service.validate_symbol("INFY.BO") == "INFY.BO"
    assert service.validate_symbol("^NSEI") == "^NSEI"

    with pytest.raises(ValidationDomainError):
        service.validate_symbol("")
    with pytest.raises(ValidationDomainError):
        service.validate_symbol("TCS!@#")
    with pytest.raises(ValidationDomainError):
        service.validate_symbol("VOD.L")
    with pytest.raises(ValidationDomainError):
        service.validate_symbol("^GSPC")


def test_technical_indicators_sma20_sma50_and_rsi14():
    hist = _make_sample_history(days=70, start_price=1200.0)
    sma20, sma50, rsi14 = MarketDataService.compute_technical_series(hist["Close"])

    assert pd.isna(sma20.iloc[18])
    assert pd.notna(sma20.iloc[19])
    assert pd.isna(sma50.iloc[48])
    assert pd.notna(sma50.iloc[49])
    assert round(float(rsi14.iloc[-1]), 2) == 100.0


def test_price_status_classification():
    assert MarketDataService._classify_price_status(
        {"marketState": "REGULAR", "exchangeDataDelayedBy": 0}, used_hist_fallback=False
    ) == ("real_time", "REGULAR", 0)
    assert MarketDataService._classify_price_status(
        {"marketState": "REGULAR", "exchangeDataDelayedBy": 15}, used_hist_fallback=False
    ) == ("delayed", "REGULAR", 15)
    assert MarketDataService._classify_price_status(
        {"marketState": "CLOSED", "exchangeDataDelayedBy": 0}, used_hist_fallback=False
    ) == ("last_available", "CLOSED", 0)
    assert MarketDataService._classify_price_status(
        {"marketState": "REGULAR", "exchangeDataDelayedBy": 0}, used_hist_fallback=True
    ) == ("last_available", "REGULAR", 0)


def test_quote_caching_and_rate_limit_handling(monkeypatch):
    service = MarketDataService()
    call_count = {"n": 0}
    sample_hist = _make_sample_history(days=60, start_price=1200.0)

    class FakeTicker:
        def __init__(self, symbol: str):
            self.symbol = symbol
            self.info = {
                "longName": "Reliance Industries Limited",
                "exchange": "NSI",
                "currency": "INR",
                "sector": "Energy",
                "industry": "Oil & Gas Integrated",
                "currentPrice": 1284.7,
                "previousClose": 1278.8,
                "marketState": "REGULAR",
                "exchangeDataDelayedBy": 0,
                "volume": 11_240_000,
                "marketCap": 17_380_000_000_000,
                "trailingPE": 25.4,
                "beta": 1.06,
            }

        def history(self, **_kwargs):
            call_count["n"] += 1
            return sample_hist

    monkeypatch.setattr("app.services.market_data_service.yf.Ticker", FakeTicker)

    first = service.get_stock_detail("RELIANCE.NS")
    second = service.get_stock_detail("RELIANCE.NS")
    assert call_count["n"] == 1
    assert first.cached is False
    assert second.cached is True
    assert first.currency == "INR"
    assert first.price_status == "real_time"
    assert first.indicators.sma_20 is not None
    assert first.indicators.sma_50 is not None
    assert first.indicators.rsi_14 is not None

    service.clear_cache()

    class RateLimitedTicker:
        def __init__(self, _symbol: str):
            pass

        @property
        def info(self):
            raise RuntimeError("HTTP 429 Too Many Requests")

    monkeypatch.setattr("app.services.market_data_service.yf.Ticker", RateLimitedTicker)
    with pytest.raises(RateLimitError):
        service.get_stock_detail("TCS.NS")


def test_search_filters_to_indian_exchanges_only(monkeypatch):
    service = MarketDataService()

    class FakeSearch:
        def __init__(self, _q, max_results=20):
            self.quotes = [
                {"symbol": "TCS", "shortname": "The Container Store", "exchange": "NYQ"},
                {"symbol": "TCS.NS", "shortname": "Tata Consultancy Services", "exchange": "NSI"},
                {"symbol": "TCS.BO", "shortname": "Tata Consultancy Services", "exchange": "BOM"},
            ]

    monkeypatch.setattr("app.services.market_data_service.yf.Search", FakeSearch)
    res = service.search_stocks("TCS")
    assert [r.symbol for r in res.results] == ["TCS.NS", "TCS.BO"]


def test_empty_ticker_raises_not_found_and_endpoint_returns_400_429(
    client: TestClient, monkeypatch
):
    service = MarketDataService()

    class EmptyTicker:
        info = {}

        def history(self, **_kwargs):
            return pd.DataFrame()

    monkeypatch.setattr("app.services.market_data_service.yf.Ticker", lambda _s: EmptyTicker())
    with pytest.raises(ResourceNotFoundError):
        service.get_stock_detail("ZZZZZZ.NS")

    bad_resp = client.get("/api/stocks/BAD!SYM")
    assert bad_resp.status_code == 400
    assert bad_resp.json()["error"]["code"] == "invalid_input"

    from app.api.routes import stocks as stocks_route

    def raise_rl(_symbol: str):
        raise RateLimitError("Rate limit exceeded")

    monkeypatch.setattr(stocks_route.market_data_service, "get_stock_detail", raise_rl)
    rl_resp = client.get("/api/stocks/INFY.NS")
    assert rl_resp.status_code == 429
    assert rl_resp.json()["error"]["code"] == "provider_rate_limited"


def test_compare_stocks_normalized_series_and_validation(client: TestClient, monkeypatch):
    from app.api.routes import stocks as stocks_route
    from app.schemas.market import (
        QuantitativeRiskMetrics,
        StockDetailResponse,
        StockHistoryResponse,
        PricePoint,
        TechnicalIndicatorsSnapshot,
    )

    # Fewer than 2 distinct symbols -> 400
    too_few = client.get("/api/stocks/compare", params={"symbols": "RELIANCE.NS"})
    assert too_few.status_code == 400

    # More than 4 distinct symbols -> 400
    too_many = client.get(
        "/api/stocks/compare",
        params={"symbols": "RELIANCE.NS,TCS.NS,INFY.NS,HDFCBANK.NS,SBIN.NS"},
    )
    assert too_many.status_code == 400

    def fake_detail(sym: str) -> StockDetailResponse:
        price = 1280.0 if sym == "RELIANCE.NS" else 2640.0
        return StockDetailResponse(
            symbol=sym,
            company_name=sym,
            exchange="NSI",
            currency="INR",
            current_price=price,
            previous_close=price - 10,
            change=10.0,
            change_percent=0.8,
            indicators=TechnicalIndicatorsSnapshot(sma_20=price, sma_50=price, rsi_14=55.0),
        )

    def fake_quant(_sym: str, beta=None) -> QuantitativeRiskMetrics:
        return QuantitativeRiskMetrics(
            annualized_volatility_pct=20.0,
            max_drawdown_pct=10.0,
            period_return_pct=15.0,
            beta=beta,
        )

    def fake_hist(sym: str, period: str = "3mo", interval: str = "1d") -> StockHistoryResponse:
        closes = [1000.0, 1100.0] if sym == "RELIANCE.NS" else [2000.0, 2100.0]
        return StockHistoryResponse(
            symbol=sym,
            period=period,
            interval=interval,
            points=[
                PricePoint(date="2026-12-10", open=closes[0], high=closes[0], low=closes[0], close=closes[0], volume=100),
                PricePoint(date="2026-12-11", open=closes[1], high=closes[1], low=closes[1], close=closes[1], volume=100),
            ],
        )

    monkeypatch.setattr(stocks_route.market_data_service, "get_stock_detail", fake_detail)
    monkeypatch.setattr(stocks_route.market_data_service, "compute_quantitative_risk", fake_quant)
    monkeypatch.setattr(stocks_route.market_data_service, "get_stock_history", fake_hist)

    resp = client.get(
        "/api/stocks/compare",
        params={"symbols": "RELIANCE,TCS.NS", "period": "3mo"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["symbols"] == ["RELIANCE.NS", "TCS.NS"]
    assert len(body["items"]) == 2
    assert body["series"][0]["normalized"] == {"RELIANCE.NS": 100.0, "TCS.NS": 100.0}
    assert body["series"][1]["normalized"] == {"RELIANCE.NS": 110.0, "TCS.NS": 105.0}
