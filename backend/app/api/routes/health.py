from fastapi import APIRouter, status
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.core.database import check_db_health
from app.schemas.common import HealthResponse

router = APIRouter(tags=["Health"])


@router.get(
    "/health",
    response_model=HealthResponse,
    summary="Health Check",
    description="Verify API liveness, SQLite connectivity, and external integration configuration.",
)
def health_check() -> HealthResponse | JSONResponse:
    settings = get_settings()
    db_ok = check_db_health()
    payload = HealthResponse(
        status="ok" if db_ok else "degraded",
        app=settings.APP_NAME,
        version=settings.APP_VERSION,
        environment=settings.ENVIRONMENT,
        database="connected" if db_ok else "disconnected",
        ai_provider=settings.active_ai_provider,
        gemini_configured=settings.has_gemini_key,
        openai_configured=settings.has_openai_key,
        newsapi_configured=settings.has_news_api_key,
    )
    if not db_ok:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content=payload.model_dump(),
        )
    return payload
