from datetime import date
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.common import ErrorResponse
from app.schemas.news import NewsCategory, NewsFeedResponse
from app.services.market_data_service import market_data_service
from app.services.news_service import news_service

router = APIRouter(prefix="/news", tags=["Financial News"])


@router.get(
    "",
    response_model=NewsFeedResponse,
    responses={
        400: {"model": ErrorResponse},
        429: {"model": ErrorResponse},
        502: {"model": ErrorResponse},
    },
    summary="Get Latest Financial News",
    description="Fetch deduplicated, categorized market news with pagination and date filters.",
)
def get_general_news(
    page: int = Query(default=1, ge=1, description="Page number (1-indexed)"),
    page_size: int = Query(default=10, ge=1, le=50, description="Articles per page"),
    category: NewsCategory | None = Query(default=None, description="Filter by news category"),
    from_date: date | None = Query(default=None, description="Start date (YYYY-MM-DD)"),
    to_date: date | None = Query(default=None, description="End date (YYYY-MM-DD)"),
    db: Session = Depends(get_db),
) -> NewsFeedResponse:
    return news_service.get_general_news(
        db=db,
        page=page,
        page_size=page_size,
        category=category,
        from_date=from_date,
        to_date=to_date,
    )


@router.get(
    "/{symbol}",
    response_model=NewsFeedResponse,
    responses={
        400: {"model": ErrorResponse},
        404: {"model": ErrorResponse},
        429: {"model": ErrorResponse},
        502: {"model": ErrorResponse},
    },
    summary="Get Company & Ticker Financial News",
    description="Fetch deduplicated, categorized financial news by company name and ticker with pagination and date filters.",
)
def get_symbol_news(
    symbol: str,
    page: int = Query(default=1, ge=1, description="Page number (1-indexed)"),
    page_size: int = Query(default=10, ge=1, le=50, description="Articles per page"),
    category: NewsCategory | None = Query(default=None, description="Filter by news category"),
    from_date: date | None = Query(default=None, description="Start date (YYYY-MM-DD)"),
    to_date: date | None = Query(default=None, description="End date (YYYY-MM-DD)"),
    db: Session = Depends(get_db),
) -> NewsFeedResponse:
    quote = market_data_service.get_stock_detail(symbol)
    return news_service.get_symbol_news(
        db=db,
        symbol=quote.symbol,
        company_name=quote.company_name,
        page=page,
        page_size=page_size,
        category=category,
        from_date=from_date,
        to_date=to_date,
    )
