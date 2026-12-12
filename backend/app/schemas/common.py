from typing import Any
from pydantic import BaseModel


class ErrorDetail(BaseModel):
    code: str
    message: str
    details: Any = None


class ErrorResponse(BaseModel):
    error: ErrorDetail


class HealthResponse(BaseModel):
    status: str
    app: str
    version: str
    environment: str
    database: str
    ai_provider: str | None = None
    gemini_configured: bool = False
    openai_configured: bool = False
    newsapi_configured: bool = False
