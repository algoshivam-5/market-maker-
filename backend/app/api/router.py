from fastapi import APIRouter

from app.api.routes import ai, health, market, news, stocks, watchlist

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(market.router)
api_router.include_router(stocks.router)
api_router.include_router(news.router)
api_router.include_router(ai.router)
api_router.include_router(watchlist.router)
