from fastapi import APIRouter

from app.schemas.common import ErrorResponse
from app.schemas.market import MarketOverviewResponse
from app.services.market_data_service import market_data_service

router = APIRouter(prefix="/market", tags=["Market Overview"])


@router.get(
    "/overview",
    response_model=MarketOverviewResponse,
    responses={429: {"model": ErrorResponse}, 502: {"model": ErrorResponse}},
    summary="Global Market Overview",
    description="Fetch benchmark market index levels (S&P 500, NASDAQ, Dow Jones, NIFTY 50, VIX).",
)
def get_market_overview() -> MarketOverviewResponse:
    return market_data_service.get_market_overview()
