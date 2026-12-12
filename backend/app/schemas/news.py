from typing import Literal
from pydantic import BaseModel

NewsCategory = Literal[
    "Earnings",
    "Company announcements",
    "Market trends",
    "Technology",
    "Regulations",
    "Economic events",
]


class NewsArticleOut(BaseModel):
    title: str
    source: str
    author: str | None = None
    url: str
    published_at: str
    category: NewsCategory = "Market trends"
    description: str = ""
    symbol: str = "MARKET"


class NewsFeedResponse(BaseModel):
    symbol: str
    provider: Literal["newsapi", "yfinance"]
    page: int
    page_size: int
    total_count: int
    total_pages: int
    has_next: bool
    has_prev: bool
    cached: bool = False
    count: int
    articles: list[NewsArticleOut]
