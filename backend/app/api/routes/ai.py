from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.exceptions import ResourceNotFoundError, UpstreamServiceError
from app.models.stock import AIAnalysisRecord, ChatConversation
from app.schemas.ai import (
    AIAnalyzeRequest,
    AIAnalyzeResponse,
    AIChatRequest,
    AIChatResponse,
    ChatConversationOut,
)
from app.schemas.common import ErrorResponse
from app.schemas.news import NewsArticleOut
from app.services.ai_service import ai_service
from app.services.chat_service import chat_service
from app.services.market_data_service import market_data_service
from app.services.news_service import news_service

router = APIRouter(prefix="/ai", tags=["AI Research"])


@router.post(
    "/analyze",
    response_model=AIAnalyzeResponse,
    responses={
        400: {"model": ErrorResponse},
        404: {"model": ErrorResponse},
        429: {"model": ErrorResponse},
        502: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
    },
    summary="AI Stock Research Analysis",
    description=(
        "Generate structured OpenAI equity research grounded in live market & news services "
        "and persist the result for follow-up research chatbot context."
    ),
)
def analyze_stock(
    payload: AIAnalyzeRequest,
    db: Session = Depends(get_db),
) -> AIAnalyzeResponse:
    quote = market_data_service.get_stock_detail(payload.symbol)
    quant = market_data_service.compute_quantitative_risk(quote.symbol, beta=quote.beta)

    articles: list[NewsArticleOut] = []
    try:
        feed = news_service.get_symbol_news(
            db=db,
            symbol=quote.symbol,
            company_name=quote.company_name,
            page=1,
            page_size=8,
        )
        articles = feed.articles
    except UpstreamServiceError:
        articles = []

    result = ai_service.analyze_stock(
        quote=quote,
        quant=quant,
        articles=articles,
        analysis_type=payload.analysis_type,
    )

    record = AIAnalysisRecord(
        symbol=result.symbol,
        model=result.model,
        sentiment=result.sentiment,
        summary=result.summary,
        analysis_json=result.model_dump_json(),
    )
    db.add(record)
    db.commit()

    return result


@router.post(
    "/chat",
    response_model=AIChatResponse,
    responses={
        400: {"model": ErrorResponse},
        404: {"model": ErrorResponse},
        429: {"model": ErrorResponse},
        502: {"model": ErrorResponse},
        503: {"model": ErrorResponse},
    },
    summary="Context-Aware AI Research Chat",
    description=(
        "Answer multi-turn stock research questions using live market data, retrieved news, "
        "previously generated AI analysis, and SQLite conversation history with source references."
    ),
)
def chat_with_assistant(
    payload: AIChatRequest,
    db: Session = Depends(get_db),
) -> AIChatResponse:
    quote = market_data_service.get_stock_detail(payload.symbol)

    quant = None
    try:
        quant = market_data_service.compute_quantitative_risk(quote.symbol, beta=quote.beta)
    except UpstreamServiceError:
        quant = None

    articles: list[NewsArticleOut] = []
    try:
        feed = news_service.get_symbol_news(
            db=db,
            symbol=quote.symbol,
            company_name=quote.company_name,
            page=1,
            page_size=5,
        )
        articles = feed.articles
    except UpstreamServiceError:
        articles = []

    return chat_service.handle_chat(
        db=db,
        quote=quote,
        quant=quant,
        articles=articles,
        user_message=payload.message,
        conversation_id=payload.conversation_id,
    )


@router.get(
    "/conversations",
    response_model=list[ChatConversationOut],
    summary="List Chat Conversations",
)
def list_conversations(
    symbol: str | None = None,
    db: Session = Depends(get_db),
) -> list[ChatConversationOut]:
    query = db.query(ChatConversation)
    if symbol:
        query = query.filter(ChatConversation.symbol == symbol.strip().upper())
    rows = query.order_by(ChatConversation.updated_at.desc()).all()
    return [
        ChatConversationOut(
            id=r.id,
            symbol=r.symbol,
            title=r.title,
            created_at=r.created_at,
            updated_at=r.updated_at,
            messages=[chat_service.serialize_message(m) for m in r.messages],
        )
        for r in rows
    ]


@router.get(
    "/conversations/{conversation_id}",
    response_model=ChatConversationOut,
    responses={404: {"model": ErrorResponse}},
    summary="Get Chat Conversation",
)
def get_conversation(
    conversation_id: int,
    db: Session = Depends(get_db),
) -> ChatConversationOut:
    row = (
        db.query(ChatConversation)
        .filter(ChatConversation.id == conversation_id)
        .first()
    )
    if not row:
        raise ResourceNotFoundError(f"Conversation id {conversation_id} was not found.")
    return ChatConversationOut(
        id=row.id,
        symbol=row.symbol,
        title=row.title,
        created_at=row.created_at,
        updated_at=row.updated_at,
        messages=[chat_service.serialize_message(m) for m in row.messages],
    )


@router.delete(
    "/conversations/{conversation_id}",
    responses={404: {"model": ErrorResponse}},
    summary="Delete Chat Conversation",
)
def delete_conversation(
    conversation_id: int,
    db: Session = Depends(get_db),
) -> dict[str, str]:
    row = (
        db.query(ChatConversation)
        .filter(ChatConversation.id == conversation_id)
        .first()
    )
    if not row:
        raise ResourceNotFoundError(f"Conversation id {conversation_id} was not found.")
    db.delete(row)
    db.commit()
    return {"status": "deleted", "conversation_id": str(conversation_id)}
