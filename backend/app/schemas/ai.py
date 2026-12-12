import re
from datetime import datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.market import QuantitativeRiskMetrics

SYMBOL_PATTERN = re.compile(r"^[A-Za-z0-9.\-^=]{1,20}$")
SentimentClass = Literal["Positive", "Negative", "Neutral"]


def validate_symbol_value(value: str) -> str:
    cleaned = value.strip().upper()
    if not cleaned or not SYMBOL_PATTERN.match(cleaned):
        raise ValueError("Ticker symbol must be 1-20 alphanumeric/dot/dash characters.")
    return cleaned


class AIAnalyzeRequest(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=20)
    analysis_type: Literal["full", "sentiment", "risk"] = "full"

    @field_validator("symbol")
    @classmethod
    def check_symbol(cls, v: str) -> str:
        return validate_symbol_value(v)


class NewsInsight(BaseModel):
    title: str
    sentiment: SentimentClass
    summary: str
    rationale: str
    source: str
    url: str
    published_at: str = ""


class StockAnalysisLLMOutput(BaseModel):
    """Strict Pydantic schema enforced via OpenAI Structured Outputs."""

    company: str
    symbol: str
    company_overview: str
    summary: str
    sentiment: SentimentClass
    sentiment_rationale: str
    bullish_factors: list[str]
    bearish_factors: list[str]
    key_risks: list[str]
    key_market_events: list[str]
    historical_context: str
    news_insights: list[NewsInsight]
    data_limitations: list[str]
    disclaimer: str


class ContextPreparationStats(BaseModel):
    articles_supplied: int
    context_chars: int
    estimated_tokens: int
    missing_fields_count: int


class AIAnalyzeResponse(BaseModel):
    company: str
    symbol: str
    summary: str
    sentiment: SentimentClass
    bullish_factors: list[str]
    bearish_factors: list[str]
    key_risks: list[str]
    news_insights: list[NewsInsight]
    data_limitations: list[str]
    disclaimer: str

    # Extended research diagnostics
    company_overview: str
    sentiment_rationale: str
    key_market_events: list[str]
    historical_context: str
    analysis_type: Literal["full", "sentiment", "risk"] = "full"
    model: str
    quantitative_metrics: QuantitativeRiskMetrics
    context_stats: ContextPreparationStats


class AIChatRequest(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=20)
    message: str = Field(..., min_length=1, max_length=2000)
    conversation_id: int | None = Field(default=None, ge=1)

    @field_validator("symbol")
    @classmethod
    def check_symbol(cls, v: str) -> str:
        return validate_symbol_value(v)

    @field_validator("message")
    @classmethod
    def check_message(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Message cannot be blank.")
        return cleaned


class ChatSourceReference(BaseModel):
    title: str
    source: str
    url: str = ""
    published_at: str = ""
    kind: Literal["market_data", "news", "ai_analysis"] = "news"


class ChatLLMOutput(BaseModel):
    """Strict structured response validated on every OpenAI chatbot turn."""

    reply: str
    cited_urls: list[str] = []
    data_gaps_noted: list[str] = []


class ChatMessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    conversation_id: int
    role: Literal["user", "assistant"]
    content: str
    sources: list[ChatSourceReference] = []
    created_at: datetime


class ChatConversationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    symbol: str
    title: str
    created_at: datetime
    updated_at: datetime
    messages: list[ChatMessageOut] = []


class AIChatResponse(BaseModel):
    conversation_id: int
    symbol: str
    model: str
    reply: str
    sources: list[ChatSourceReference] = []
    has_prior_analysis: bool = False
    context_stats: ContextPreparationStats | None = None
    messages: list[ChatMessageOut]
