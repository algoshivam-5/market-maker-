from datetime import datetime
from typing import Literal
from pydantic import BaseModel

PriceStatus = Literal["real_time", "delayed", "last_available"]


class MarketIndexQuote(BaseModel):
    symbol: str
    name: str
    region: str
    price: float
    previous_close: float
    change: float
    change_percent: float
    price_status: PriceStatus = "last_available"
    price_timestamp: str | None = None


class MarketOverviewResponse(BaseModel):
    as_of: datetime
    cached: bool = False
    indices: list[MarketIndexQuote]


class StockSearchResult(BaseModel):
    symbol: str
    short_name: str
    long_name: str = ""
    exchange: str = ""
    quote_type: str = ""


class StockSearchResponse(BaseModel):
    query: str
    count: int
    cached: bool = False
    results: list[StockSearchResult]


class TechnicalIndicatorsSnapshot(BaseModel):
    sma_20: float | None = None
    sma_50: float | None = None
    rsi_14: float | None = None


class StockDetailResponse(BaseModel):
    symbol: str
    company_name: str
    exchange: str = "N/A"
    currency: str = "USD"
    sector: str = "N/A"
    industry: str = "N/A"
    current_price: float
    previous_close: float
    change: float
    change_percent: float
    price_status: PriceStatus = "last_available"
    market_state: str = "UNKNOWN"
    exchange_delay_minutes: int | None = None
    price_timestamp: str | None = None
    day_high: float | None = None
    day_low: float | None = None
    week_52_high: float | None = None
    week_52_low: float | None = None
    market_cap: float | None = None
    pe_ratio: float | None = None
    forward_pe: float | None = None
    eps: float | None = None
    dividend_yield: float | None = None
    volume: int | None = None
    avg_volume: int | None = None
    beta: float | None = None
    indicators: TechnicalIndicatorsSnapshot = TechnicalIndicatorsSnapshot()
    cached: bool = False
    summary: str = ""


class PricePoint(BaseModel):
    date: str
    open: float
    high: float
    low: float
    close: float
    volume: int
    sma_20: float | None = None
    sma_50: float | None = None
    rsi_14: float | None = None


class StockHistoryResponse(BaseModel):
    symbol: str
    period: str
    interval: str
    price_status: PriceStatus = "last_available"
    cached: bool = False
    points: list[PricePoint]


class QuantitativeRiskMetrics(BaseModel):
    annualized_volatility_pct: float
    max_drawdown_pct: float
    period_return_pct: float
    beta: float | None = None


class ComparedStockItem(BaseModel):
    quote: StockDetailResponse
    quantitative_metrics: QuantitativeRiskMetrics


class ComparisonSeriesPoint(BaseModel):
    date: str
    normalized: dict[str, float]
    prices: dict[str, float]


class StockCompareResponse(BaseModel):
    symbols: list[str]
    period: str
    items: list[ComparedStockItem]
    series: list[ComparisonSeriesPoint]
