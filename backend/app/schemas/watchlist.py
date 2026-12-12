from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.ai import validate_symbol_value


class WatchlistCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    description: str = Field(default="", max_length=240)

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Watchlist name cannot be blank.")
        return cleaned


class SavedStockCreate(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=20)
    company_name: str = Field(default="", max_length=160)
    notes: str = Field(default="", max_length=1000)

    @field_validator("symbol")
    @classmethod
    def check_symbol(cls, v: str) -> str:
        return validate_symbol_value(v)


class SavedStockOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    watchlist_id: int
    symbol: str
    company_name: str
    notes: str
    added_at: datetime


class WatchlistOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str
    created_at: datetime
    stocks: list[SavedStockOut] = []
