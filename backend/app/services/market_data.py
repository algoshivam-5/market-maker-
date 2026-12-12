"""Backward-compatible alias re-exporting MarketDataService."""

from app.services.market_data_service import MarketDataService, market_data_service

__all__ = ["MarketDataService", "market_data_service"]
