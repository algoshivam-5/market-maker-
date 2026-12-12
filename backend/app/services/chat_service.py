import json
import re
import openai
from openai import OpenAI
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import (
    ConfigurationError,
    RateLimitError,
    ResourceNotFoundError,
    UpstreamServiceError,
)
from app.core.logging import get_logger, redact_sensitive
from app.models.stock import AIAnalysisRecord, ChatConversation, ChatMessage
from app.prompts import load_prompt
from app.schemas.ai import (
    AIAnalyzeResponse,
    AIChatResponse,
    ChatLLMOutput,
    ChatMessageOut,
    ChatSourceReference,
    ContextPreparationStats,
)
from app.schemas.market import QuantitativeRiskMetrics, StockDetailResponse
from app.schemas.news import NewsArticleOut
from app.services.context_builder import ContextBuilder, PreparedChatContext
from app.services.gemini_client import GeminiClient

logger = get_logger(__name__)

PROHIBITED_TRADE_PATTERNS = [
    re.compile(
        r"\bi\s+(have\s+)?(executed|placed|bought|sold|submitted)\s+(your\s+|the\s+|a\s+)?(buy\s+|sell\s+|market\s+|limit\s+)?(trade|order|shares|position)\b",
        re.IGNORECASE,
    ),
    re.compile(r"\b(trade|order)\s+(has\s+been\s+)?executed\b", re.IGNORECASE),
]

PROHIBITED_GUARANTEE_PATTERNS = [
    re.compile(r"\bguaranteed\s+to\s+(rise|fall|gain|profit|double|reach)\b", re.IGNORECASE),
    re.compile(r"\b100%\s+(certain|sure|guaranteed)\b", re.IGNORECASE),
]


class ChatService:
    """Grounded multi-turn financial research chatbot service backed by OpenAI and SQLite."""

    MAX_HISTORY_TURNS = 10

    @staticmethod
    def _require_provider() -> tuple[str, str]:
        settings = get_settings()
        provider = settings.active_ai_provider
        if provider is None:
            raise ConfigurationError(
                "No AI provider API key is configured. Set GEMINI_API_KEY or OPENAI_API_KEY in backend/.env to use the AI chatbot."
            )
        return provider, settings.active_ai_model

    @staticmethod
    def _map_openai_error(context: str, exc: Exception) -> None:
        if isinstance(exc, openai.RateLimitError):
            raise RateLimitError(
                "AI provider rate limit exceeded. Please retry shortly."
            ) from exc
        if isinstance(exc, openai.AuthenticationError):
            raise UpstreamServiceError(
                "AI provider authentication failed. Check OPENAI_API_KEY."
            ) from exc
        if isinstance(exc, (openai.APIConnectionError, openai.APITimeoutError)):
            raise UpstreamServiceError(
                "Unable to reach OpenAI API. Please try again."
            ) from exc
        if isinstance(exc, openai.APIStatusError):
            raise UpstreamServiceError(
                f"OpenAI API returned an error ({exc.status_code})."
            ) from exc
        if isinstance(exc, ValidationError):
            raise UpstreamServiceError(
                "AI chatbot response failed structured schema validation."
            ) from exc
        safe_err = redact_sensitive(str(exc))
        logger.error("Unexpected OpenAI chat error (%s): %s", context, safe_err)
        raise UpstreamServiceError(f"AI chatbot failed during {context}: {safe_err}") from exc

    @staticmethod
    def load_latest_prior_analysis(
        db: Session, symbol: str
    ) -> tuple[AIAnalyzeResponse | None, str | None]:
        row = (
            db.query(AIAnalysisRecord)
            .filter(AIAnalysisRecord.symbol == symbol.upper())
            .order_by(AIAnalysisRecord.created_at.desc(), AIAnalysisRecord.id.desc())
            .first()
        )
        if not row:
            return None, None
        try:
            parsed = AIAnalyzeResponse.model_validate(json.loads(row.analysis_json))
            return parsed, row.created_at.isoformat()
        except Exception as exc:
            logger.warning("Failed to parse saved AI analysis for %s: %s", symbol, exc)
            return None, None

    @staticmethod
    def get_or_create_conversation(
        db: Session,
        symbol: str,
        conversation_id: int | None = None,
    ) -> ChatConversation:
        clean = symbol.strip().upper()
        if conversation_id is not None:
            convo = (
                db.query(ChatConversation)
                .filter(ChatConversation.id == conversation_id)
                .first()
            )
            if not convo:
                raise ResourceNotFoundError(
                    f"Conversation id {conversation_id} was not found."
                )
            return convo

        existing = (
            db.query(ChatConversation)
            .filter(ChatConversation.symbol == clean)
            .order_by(ChatConversation.updated_at.desc(), ChatConversation.id.desc())
            .first()
        )
        if existing:
            return existing

        convo = ChatConversation(symbol=clean, title=f"{clean} Research Session")
        db.add(convo)
        db.commit()
        db.refresh(convo)
        return convo

    @staticmethod
    def serialize_message(row: ChatMessage) -> ChatMessageOut:
        sources: list[ChatSourceReference] = []
        try:
            raw = json.loads(row.sources_json or "[]")
            if isinstance(raw, list):
                sources = [ChatSourceReference.model_validate(item) for item in raw]
        except Exception:
            sources = []
        return ChatMessageOut(
            id=row.id,
            conversation_id=row.conversation_id,
            role=row.role,  # type: ignore[arg-type]
            content=row.content,
            sources=sources,
            created_at=row.created_at,
        )

    @classmethod
    def _validate_and_build_sources(
        cls,
        parsed: ChatLLMOutput,
        quote: StockDetailResponse,
        prepared: PreparedChatContext,
    ) -> tuple[str, list[ChatSourceReference]]:
        reply = parsed.reply.strip()
        if not reply:
            raise UpstreamServiceError("AI chatbot returned an empty response.")

        for pat in PROHIBITED_TRADE_PATTERNS:
            if pat.search(reply):
                raise UpstreamServiceError(
                    "AI chatbot response rejected by safety validator (trade execution claim)."
                )

        for pat in PROHIBITED_GUARANTEE_PATTERNS:
            if pat.search(reply):
                raise UpstreamServiceError(
                    "AI chatbot response rejected by safety validator (guaranteed prediction claim)."
                )

        # Build verified source references from cited URLs + market/prior-analysis grounding
        sources: list[ChatSourceReference] = []
        seen_urls: set[str] = set()

        for url in parsed.cited_urls:
            if url in prepared.articles_by_url and url not in seen_urls:
                art = prepared.articles_by_url[url]
                seen_urls.add(url)
                sources.append(
                    ChatSourceReference(
                        title=art.title,
                        source=art.source,
                        url=art.url,
                        published_at=art.published_at,
                        kind="news",
                    )
                )

        # Also extract any supplied URLs mentioned inline in reply text
        for url, art in prepared.articles_by_url.items():
            if url in reply and url not in seen_urls:
                seen_urls.add(url)
                sources.append(
                    ChatSourceReference(
                        title=art.title,
                        source=art.source,
                        url=art.url,
                        published_at=art.published_at,
                        kind="news",
                    )
                )

        # Always cite the market data feed status used to ground numeric context
        sources.append(
            ChatSourceReference(
                title=f"{quote.symbol} Market Data ({quote.price_status.replace('_', ' ')})",
                source=f"yfinance ({quote.exchange})",
                url=f"https://finance.yahoo.com/quote/{quote.symbol}",
                published_at=quote.price_timestamp or "",
                kind="market_data",
            )
        )

        if prepared.has_prior_analysis:
            sources.append(
                ChatSourceReference(
                    title=f"{quote.symbol} Stored AI Research Analysis",
                    source="MarketMind AI Engine",
                    url="",
                    published_at=prepared.prior_analysis_timestamp or "",
                    kind="ai_analysis",
                )
            )

        return reply, sources

    def handle_chat(
        self,
        db: Session,
        quote: StockDetailResponse,
        quant: QuantitativeRiskMetrics | None,
        articles: list[NewsArticleOut],
        user_message: str,
        conversation_id: int | None = None,
    ) -> AIChatResponse:
        provider, model = self._require_provider()
        settings = get_settings()
        conversation = self.get_or_create_conversation(
            db=db, symbol=quote.symbol, conversation_id=conversation_id
        )

        prior_analysis, prior_ts = self.load_latest_prior_analysis(db, quote.symbol)
        prepared = ContextBuilder.prepare_chat_context(
            quote=quote,
            quant=quant,
            articles=articles,
            prior_analysis=prior_analysis,
            prior_analysis_timestamp=prior_ts,
        )

        prior_rows = (
            db.query(ChatMessage)
            .filter(ChatMessage.conversation_id == conversation.id)
            .order_by(ChatMessage.created_at.asc(), ChatMessage.id.asc())
            .all()
        )

        system_template = load_prompt("research_chat_system.txt")
        system_prompt = system_template.format(
            company=quote.company_name,
            symbol=quote.symbol,
            market_context=prepared.market_context,
            quant_context=prepared.quant_context,
            news_context=prepared.news_context,
            prior_analysis_context=prepared.prior_analysis_context,
            missing_fields=prepared.missing_fields_text,
        )

        if provider == "gemini":
            contents = [
                {
                    "role": "model" if row.role == "assistant" else "user",
                    "parts": [{"text": row.content}],
                }
                for row in prior_rows[-self.MAX_HISTORY_TURNS :]
            ]
            contents.append({"role": "user", "parts": [{"text": user_message}]})
            validated = GeminiClient.generate_structured(
                api_key=settings.GEMINI_API_KEY,
                model=model,
                system_prompt=system_prompt,
                contents=contents,
                schema_cls=ChatLLMOutput,
                temperature=0.25,
            )
        else:
            client = OpenAI(api_key=settings.OPENAI_API_KEY)
            messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]
            for row in prior_rows[-self.MAX_HISTORY_TURNS :]:
                messages.append({"role": row.role, "content": row.content})
            messages.append({"role": "user", "content": user_message})

            try:
                completion = client.chat.completions.parse(
                    model=model,
                    temperature=0.25,
                    response_format=ChatLLMOutput,
                    messages=messages,  # type: ignore[arg-type]
                )
                msg_obj = completion.choices[0].message
                if getattr(msg_obj, "refusal", None):
                    raise UpstreamServiceError(
                        f"AI chatbot refused request: {msg_obj.refusal}"
                    )
                parsed = msg_obj.parsed
                if parsed is None:
                    raise UpstreamServiceError("AI chatbot returned no structured payload.")
                validated = ChatLLMOutput.model_validate(parsed)
            except (UpstreamServiceError, RateLimitError, ConfigurationError):
                raise
            except Exception as exc:
                self._map_openai_error(f"chat ({quote.symbol})", exc)
                raise

        reply, sources = self._validate_and_build_sources(
            parsed=validated, quote=quote, prepared=prepared
        )

        user_record = ChatMessage(
            conversation_id=conversation.id,
            role="user",
            content=user_message,
            sources_json="[]",
        )
        assistant_record = ChatMessage(
            conversation_id=conversation.id,
            role="assistant",
            content=reply,
            sources_json=json.dumps([s.model_dump() for s in sources]),
        )
        db.add_all([user_record, assistant_record])
        db.commit()

        updated_rows = (
            db.query(ChatMessage)
            .filter(ChatMessage.conversation_id == conversation.id)
            .order_by(ChatMessage.created_at.asc(), ChatMessage.id.asc())
            .all()
        )
        serialized_messages = [self.serialize_message(r) for r in updated_rows]

        return AIChatResponse(
            conversation_id=conversation.id,
            symbol=quote.symbol,
            model=model,
            reply=reply,
            sources=sources,
            has_prior_analysis=prepared.has_prior_analysis,
            context_stats=ContextPreparationStats(
                articles_supplied=prepared.articles_included,
                context_chars=prepared.context_chars,
                estimated_tokens=prepared.estimated_tokens,
                missing_fields_count=len(prepared.missing_fields),
            ),
            messages=serialized_messages,
        )


chat_service = ChatService()
