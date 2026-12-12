import openai
from openai import OpenAI
from pydantic import ValidationError

from app.core.config import get_settings
from app.core.exceptions import (
    ConfigurationError,
    RateLimitError,
    UpstreamServiceError,
)
from app.core.logging import get_logger, redact_sensitive
from app.prompts import load_prompt
from app.schemas.ai import (
    AIAnalyzeResponse,
    ContextPreparationStats,
    NewsInsight,
    StockAnalysisLLMOutput,
)
from app.schemas.market import QuantitativeRiskMetrics, StockDetailResponse
from app.schemas.news import NewsArticleOut
from app.services.context_builder import ContextBuilder, PreparedAnalysisContext
from app.services.gemini_client import GeminiClient

logger = get_logger(__name__)

DEFAULT_DISCLAIMER = (
    "Informational research only. This AI-generated synthesis is based strictly on supplied "
    "market and news context, does not guarantee future performance, and does not constitute "
    "personalized investment or financial advice."
)


class AIService:
    """Gemini & OpenAI-powered financial analysis engine with strict grounding."""

    @staticmethod
    def _require_provider() -> tuple[str, str]:
        settings = get_settings()
        provider = settings.active_ai_provider
        if provider is None:
            raise ConfigurationError(
                "No AI provider API key is configured. Set GEMINI_API_KEY or OPENAI_API_KEY in backend/.env."
            )
        return provider, settings.active_ai_model

    @staticmethod
    def _map_openai_error(context: str, exc: Exception) -> None:
        if isinstance(exc, openai.RateLimitError):
            logger.warning("OpenAI rate limit during %s: %s", context, exc)
            raise RateLimitError(
                "AI provider rate limit exceeded. Please retry shortly."
            ) from exc
        if isinstance(exc, openai.AuthenticationError):
            logger.error("OpenAI authentication failed during %s: %s", context, exc)
            raise UpstreamServiceError(
                "AI provider authentication failed. Check OPENAI_API_KEY."
            ) from exc
        if isinstance(exc, (openai.APIConnectionError, openai.APITimeoutError)):
            logger.error("OpenAI connection error during %s: %s", context, exc)
            raise UpstreamServiceError(
                "Unable to reach OpenAI API. Please try again."
            ) from exc
        if isinstance(exc, openai.APIStatusError):
            logger.error("OpenAI API status %s during %s: %s", exc.status_code, context, exc)
            raise UpstreamServiceError(
                f"OpenAI API returned an error ({exc.status_code})."
            ) from exc
        if isinstance(exc, ValidationError):
            logger.error("OpenAI structured output validation failed (%s): %s", context, exc)
            raise UpstreamServiceError(
                "AI provider response failed structured schema validation."
            ) from exc
        logger.error(
            "Unexpected OpenAI error during %s: %s", context, redact_sensitive(str(exc))
        )
        raise UpstreamServiceError(
            f"AI analysis failed during {context}: {redact_sensitive(str(exc))}"
        ) from exc

    @staticmethod
    def _apply_compliance_guardrails(
        parsed: StockAnalysisLLMOutput,
        quote: StockDetailResponse,
        prepared: PreparedAnalysisContext,
    ) -> StockAnalysisLLMOutput:
        """Enforce factual grounding, valid source URL citations, and mandatory disclaimer."""
        grounded_insights: list[NewsInsight] = []
        for insight in parsed.news_insights:
            if insight.url in prepared.supplied_urls:
                grounded_insights.append(insight)
            else:
                logger.warning(
                    "Filtered ungrounded news insight URL '%s' for %s",
                    insight.url,
                    quote.symbol,
                )

        merged_limitations = list(parsed.data_limitations)
        existing_lower = {item.lower() for item in merged_limitations}
        for gap in prepared.missing_fields:
            if gap.lower() not in existing_lower:
                merged_limitations.append(gap)

        disclaimer = parsed.disclaimer.strip()
        if "not" not in disclaimer.lower() or "advice" not in disclaimer.lower():
            disclaimer = DEFAULT_DISCLAIMER

        return parsed.model_copy(
            update={
                "company": quote.company_name,
                "symbol": quote.symbol,
                "news_insights": grounded_insights,
                "data_limitations": merged_limitations,
                "disclaimer": disclaimer,
            }
        )

    def analyze_stock(
        self,
        quote: StockDetailResponse,
        quant: QuantitativeRiskMetrics,
        articles: list[NewsArticleOut],
        analysis_type: str = "full",
    ) -> AIAnalyzeResponse:
        provider, model = self._require_provider()
        settings = get_settings()
        prepared = ContextBuilder.prepare_analysis_context(
            quote=quote,
            quant=quant,
            articles=articles,
        )

        system_prompt = load_prompt("stock_analysis_system.txt")
        user_template = load_prompt("stock_analysis_user.txt")
        user_prompt = user_template.format(
            company=quote.company_name,
            symbol=quote.symbol,
            market_context=prepared.market_context,
            quant_context=prepared.quant_context,
            news_context=prepared.news_context,
            missing_fields=prepared.missing_fields_text,
            price_status=quote.price_status,
        )

        if provider == "gemini":
            validated = GeminiClient.generate_structured(
                api_key=settings.GEMINI_API_KEY,
                model=model,
                system_prompt=system_prompt,
                contents=[{"role": "user", "parts": [{"text": user_prompt}]}],
                schema_cls=StockAnalysisLLMOutput,
                temperature=0.2,
            )
        else:
            client = OpenAI(api_key=settings.OPENAI_API_KEY)
            try:
                completion = client.chat.completions.parse(
                    model=model,
                    temperature=0.2,
                    response_format=StockAnalysisLLMOutput,
                    messages=[
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                )
                message = completion.choices[0].message
                if getattr(message, "refusal", None):
                    raise UpstreamServiceError(
                        f"AI provider refused structured analysis: {message.refusal}"
                    )
                parsed = message.parsed
                if parsed is None:
                    raise UpstreamServiceError(
                        "AI provider did not return a parsed structured analysis."
                    )
                validated = StockAnalysisLLMOutput.model_validate(parsed)
            except (UpstreamServiceError, RateLimitError, ConfigurationError):
                raise
            except Exception as exc:
                self._map_openai_error(f"stock analysis ({quote.symbol})", exc)
                raise

        clean_output = self._apply_compliance_guardrails(
            parsed=validated, quote=quote, prepared=prepared
        )

        return AIAnalyzeResponse(
            company=clean_output.company,
            symbol=clean_output.symbol,
            summary=clean_output.summary,
            sentiment=clean_output.sentiment,
            bullish_factors=clean_output.bullish_factors,
            bearish_factors=clean_output.bearish_factors,
            key_risks=clean_output.key_risks,
            news_insights=clean_output.news_insights,
            data_limitations=clean_output.data_limitations,
            disclaimer=clean_output.disclaimer,
            company_overview=clean_output.company_overview,
            sentiment_rationale=clean_output.sentiment_rationale,
            key_market_events=clean_output.key_market_events,
            historical_context=clean_output.historical_context,
            analysis_type=analysis_type,  # type: ignore[arg-type]
            model=model,
            quantitative_metrics=quant,
            context_stats=ContextPreparationStats(
                articles_supplied=prepared.articles_included,
                context_chars=prepared.context_chars,
                estimated_tokens=prepared.estimated_tokens,
                missing_fields_count=len(prepared.missing_fields),
            ),
        )

    def chat_with_context(
        self,
        quote: StockDetailResponse,
        articles: list[NewsArticleOut],
        history: list[dict[str, str]],
        user_message: str,
    ) -> tuple[str, str]:
        provider, model = self._require_provider()
        settings = get_settings()
        prepared = ContextBuilder.prepare_analysis_context(
            quote=quote,
            quant=None,
            articles=articles,
        )

        system_template = load_prompt("research_chat_system.txt")
        system_prompt = system_template.format(
            company=quote.company_name,
            symbol=quote.symbol,
            market_context=prepared.market_context,
            news_context=prepared.news_context,
            missing_fields=prepared.missing_fields_text,
        )

        if provider == "gemini":
            from app.schemas.ai import ChatLLMOutput

            contents = [
                {
                    "role": "model" if item["role"] == "assistant" else "user",
                    "parts": [{"text": item["content"]}],
                }
                for item in history[-10:]
            ]
            contents.append({"role": "user", "parts": [{"text": user_message}]})
            res = GeminiClient.generate_structured(
                api_key=settings.GEMINI_API_KEY,
                model=model,
                system_prompt=system_prompt,
                contents=contents,
                schema_cls=ChatLLMOutput,
                temperature=0.3,
            )
            return res.reply, model

        client = OpenAI(api_key=settings.OPENAI_API_KEY)
        messages = [{"role": "system", "content": system_prompt}]
        for item in history[-10:]:
            messages.append({"role": item["role"], "content": item["content"]})
        messages.append({"role": "user", "content": user_message})

        try:
            completion = client.chat.completions.create(
                model=model,
                temperature=0.3,
                messages=messages,
            )
            reply = (completion.choices[0].message.content or "").strip()
            if not reply:
                raise UpstreamServiceError("AI provider returned an empty chat response.")
            return reply, model
        except (UpstreamServiceError, RateLimitError, ConfigurationError):
            raise
        except Exception as exc:
            self._map_openai_error(f"chat ({quote.symbol})", exc)
            raise


ai_service = AIService()
