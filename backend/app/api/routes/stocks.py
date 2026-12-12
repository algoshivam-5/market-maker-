from fastapi import APIRouter, Query

from app.schemas.common import ErrorResponse
from app.schemas.market import (
    StockCompareResponse,
    StockDetailResponse,
    StockHistoryResponse,
    StockSearchResponse,
)
from app.services.market_data_service import market_data_service

router = APIRouter(prefix="/stocks", tags=["Stocks"])


@router.get(
    "/search",
    response_model=StockSearchResponse,
    responses={
        400: {"model": ErrorResponse},
        429: {"model": ErrorResponse},
        502: {"model": ErrorResponse},
    },
    summary="Search Stocks",
    description="Search equities and tickers by company name or symbol.",
)
def search_stocks(
    q: str = Query(..., min_length=1, max_length=60, description="Search query (name or ticker)"),
    limit: int = Query(default=10, ge=1, le=25),
) -> StockSearchResponse:
    return market_data_service.search_stocks(query=q, limit=limit)


@router.get(
    "/compare",
    response_model=StockCompareResponse,
    responses={
        400: {"model": ErrorResponse},
        404: {"model": ErrorResponse},
        429: {"model": ErrorResponse},
        502: {"model": ErrorResponse},
    },
    summary="Compare Indian Stocks",
    description="Compare 2 to 4 Indian NSE/BSE stocks with Base-100 normalized performance and financial metrics.",
)
def compare_stocks(
    symbols: str = Query(
        ...,
        min_length=3,
        description="Comma-separated Indian symbols (e.g., RELIANCE.NS,TCS.NS,HDFCBANK.NS)",
    ),
    period: str = Query(default="3mo", pattern="^(1mo|3mo|6mo|1y)$"),
) -> StockCompareResponse:
    parsed = [s.strip() for s in symbols.split(",") if s.strip()]
    return market_data_service.compare_stocks(raw_symbols=parsed, period=period)


@router.get(
    "/{symbol}",
    response_model=StockDetailResponse,
    responses={
        400: {"model": ErrorResponse},
        404: {"model": ErrorResponse},
        429: {"model": ErrorResponse},
        502: {"model": ErrorResponse},
    },
    summary="Get Stock Details",
    description="Fetch quote, price freshness status, SMA-20/50, RSI-14, valuation ratios, and company profile.",
)
def get_stock_detail(symbol: str) -> StockDetailResponse:
    return market_data_service.get_stock_detail(symbol)


@router.get(
    "/{symbol}/history",
    response_model=StockHistoryResponse,
    responses={
        400: {"model": ErrorResponse},
        404: {"model": ErrorResponse},
        429: {"model": ErrorResponse},
        502: {"model": ErrorResponse},
    },
    summary="Get Stock Price History",
    description="Fetch historical OHLCV bars with 20-day SMA, 50-day SMA, and 14-day RSI.",
)
def get_stock_history(
    symbol: str,
    period: str = Query(
        default="3mo",
        pattern="^(1d|5d|1mo|3mo|6mo|1y|2y|5y)$",
        description="Lookback horizon",
    ),
    interval: str = Query(
        default="1d",
        pattern="^(15m|30m|1h|1d|1wk|1mo)$",
        description="Candle interval",
    ),
) -> StockHistoryResponse:
    return market_data_service.get_stock_history(
        symbol=symbol, period=period, interval=interval
    )
