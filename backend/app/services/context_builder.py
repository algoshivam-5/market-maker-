from dataclasses import dataclass

from app.schemas.ai import AIAnalyzeResponse
from app.schemas.market import QuantitativeRiskMetrics, StockDetailResponse
from app.schemas.news import NewsArticleOut


@dataclass
class PreparedAnalysisContext:
    """Token-efficient, grounded context snapshot for OpenAI prompts."""

    market_context: str
    quant_context: str
    news_context: str
    missing_fields_text: str
    missing_fields: list[str]
    supplied_urls: set[str]
    articles_included: int
    context_chars: int
    estimated_tokens: int


@dataclass
class PreparedChatContext:
    """Token-budgeted context package tailored for multi-turn research chat."""

    market_context: str
    quant_context: str
    news_context: str
    prior_analysis_context: str
    missing_fields_text: str
    missing_fields: list[str]
    articles_by_url: dict[str, NewsArticleOut]
    has_prior_analysis: bool
    prior_analysis_timestamp: str | None
    articles_included: int
    context_chars: int
    estimated_tokens: int


class ContextBuilder:
    """Builds compact, token-budgeted market, news, and prior-analysis context."""

    MAX_SUMMARY_CHARS = 280
    MAX_NEWS_ITEMS = 6
    MAX_CHAT_NEWS_ITEMS = 5
    MAX_SNIPPET_CHARS = 140

    @classmethod
    def _compact_number(cls, val: float | None) -> str:
        if val is None:
            return "N/A"
        abs_val = abs(val)
        if abs_val >= 1e12:
            return f"{val / 1e12:.2f}T"
        if abs_val >= 1e9:
            return f"{val / 1e9:.2f}B"
        if abs_val >= 1e6:
            return f"{val / 1e6:.2f}M"
        return f"{val:,.2f}"

    @classmethod
    def prepare_analysis_context(
        cls,
        quote: StockDetailResponse,
        quant: QuantitativeRiskMetrics | None,
        articles: list[NewsArticleOut],
        max_news_items: int | None = None,
    ) -> PreparedAnalysisContext:
        missing_fields: list[str] = []

        if quote.pe_ratio is None:
            missing_fields.append("Trailing P/E ratio unavailable")
        if quote.beta is None:
            missing_fields.append("5Y Beta unavailable")
        if quote.market_cap is None:
            missing_fields.append("Market capitalization unavailable")
        if quote.volume is None:
            missing_fields.append("Trading volume unavailable")
        if quote.indicators.sma_20 is None:
            missing_fields.append("20-day SMA unavailable (insufficient bars)")
        if quote.indicators.sma_50 is None:
            missing_fields.append("50-day SMA unavailable (insufficient bars)")
        if quote.indicators.rsi_14 is None:
            missing_fields.append("14-day RSI unavailable (insufficient bars)")
        if not quote.summary.strip():
            missing_fields.append("Company business description unavailable")

        if quote.price_status != "real_time":
            missing_fields.append(
                f"Quote status is '{quote.price_status}' (market_state={quote.market_state}), not real-time"
            )

        biz_summary = quote.summary.strip()
        if len(biz_summary) > cls.MAX_SUMMARY_CHARS:
            biz_summary = biz_summary[: cls.MAX_SUMMARY_CHARS - 3].rstrip() + "..."

        market_lines = [
            f"Company: {quote.company_name} ({quote.symbol}) | Exchange: {quote.exchange} | Sector: {quote.sector} | Industry: {quote.industry}",
            (
                f"Price: {quote.current_price} {quote.currency} | PrevClose: {quote.previous_close} | "
                f"DayChg: {quote.change_percent:+}% | Status: {quote.price_status} ({quote.market_state})"
                + (f" | AsOf: {quote.price_timestamp}" if quote.price_timestamp else "")
            ),
            (
                f"52W: {quote.week_52_low or 'N/A'}-{quote.week_52_high or 'N/A'} | "
                f"MCap: {cls._compact_number(quote.market_cap)} | P/E: {quote.pe_ratio or 'N/A'} | "
                f"EPS: {quote.eps or 'N/A'} | Beta: {quote.beta or 'N/A'} | Vol: {cls._compact_number(float(quote.volume) if quote.volume else None)}"
            ),
            (
                f"Technicals: SMA20={quote.indicators.sma_20 or 'N/A'} | "
                f"SMA50={quote.indicators.sma_50 or 'N/A'} | RSI14={quote.indicators.rsi_14 or 'N/A'}"
            ),
        ]
        if biz_summary:
            market_lines.append(f"Profile: {biz_summary}")

        market_context = "\n".join(market_lines)

        if quant is not None:
            quant_context = (
                f"1Y Return: {quant.period_return_pct:+}% | "
                f"1Y Annualized Volatility: {quant.annualized_volatility_pct}% | "
                f"1Y Max Drawdown: -{quant.max_drawdown_pct}% | Beta: {quant.beta or 'N/A'}"
            )
        else:
            missing_fields.append("1Y quantitative historical metrics unavailable")
            quant_context = "Quantitative 1Y metrics unavailable."

        cap = max_news_items if max_news_items is not None else cls.MAX_NEWS_ITEMS
        selected_articles = articles[:cap]
        supplied_urls: set[str] = set()
        if not selected_articles:
            missing_fields.append("No recent financial news articles retrieved for this symbol")
            news_context = "No recent news articles available."
        else:
            news_lines: list[str] = []
            for idx, art in enumerate(selected_articles, start=1):
                snippet = (art.description or "").strip()
                if len(snippet) > cls.MAX_SNIPPET_CHARS:
                    snippet = snippet[: cls.MAX_SNIPPET_CHARS - 3].rstrip() + "..."
                supplied_urls.add(art.url)
                news_lines.append(
                    f"[{idx}] {art.title} | Src: {art.source} | Cat: {art.category} | "
                    f"Date: {art.published_at} | URL: {art.url}"
                    + (f" | Note: {snippet}" if snippet else "")
                )
            news_context = "\n".join(news_lines)

        missing_fields_text = (
            "\n".join(f"- {m}" for m in missing_fields)
            if missing_fields
            else "None detected."
        )

        total_chars = (
            len(market_context)
            + len(quant_context)
            + len(news_context)
            + len(missing_fields_text)
        )
        estimated_tokens = max(1, (total_chars + 3) // 4)

        return PreparedAnalysisContext(
            market_context=market_context,
            quant_context=quant_context,
            news_context=news_context,
            missing_fields_text=missing_fields_text,
            missing_fields=missing_fields,
            supplied_urls=supplied_urls,
            articles_included=len(selected_articles),
            context_chars=total_chars,
            estimated_tokens=estimated_tokens,
        )

    @classmethod
    def prepare_chat_context(
        cls,
        quote: StockDetailResponse,
        quant: QuantitativeRiskMetrics | None,
        articles: list[NewsArticleOut],
        prior_analysis: AIAnalyzeResponse | None = None,
        prior_analysis_timestamp: str | None = None,
    ) -> PreparedChatContext:
        base = cls.prepare_analysis_context(
            quote=quote,
            quant=quant,
            articles=articles,
            max_news_items=cls.MAX_CHAT_NEWS_ITEMS,
        )
        articles_by_url = {
            art.url: art for art in articles[: cls.MAX_CHAT_NEWS_ITEMS] if art.url
        }

        missing_fields = list(base.missing_fields)
        if prior_analysis is not None:
            bullish = "; ".join(prior_analysis.bullish_factors[:3]) or "None listed"
            bearish = "; ".join(prior_analysis.bearish_factors[:3]) or "None listed"
            risks = "; ".join(prior_analysis.key_risks[:3]) or "None listed"
            prior_analysis_context = (
                f"Generated At: {prior_analysis_timestamp or 'Recent'} | "
                f"Sentiment: {prior_analysis.sentiment} ({prior_analysis.sentiment_rationale[:180]})\n"
                f"Summary: {prior_analysis.summary[:260]}\n"
                f"Bullish Factors: {bullish}\n"
                f"Bearish Factors: {bearish}\n"
                f"Key Risks: {risks}"
            )
            has_prior = True
        else:
            missing_fields.append("No previously generated AI analysis stored for this symbol")
            prior_analysis_context = "No prior AI analysis found in database for this symbol."
            has_prior = False

        missing_fields_text = (
            "\n".join(f"- {m}" for m in missing_fields)
            if missing_fields
            else "None detected."
        )
        total_chars = base.context_chars + len(prior_analysis_context)
        estimated_tokens = max(1, (total_chars + 3) // 4)

        return PreparedChatContext(
            market_context=base.market_context,
            quant_context=base.quant_context,
            news_context=base.news_context,
            prior_analysis_context=prior_analysis_context,
            missing_fields_text=missing_fields_text,
            missing_fields=missing_fields,
            articles_by_url=articles_by_url,
            has_prior_analysis=has_prior,
            prior_analysis_timestamp=prior_analysis_timestamp,
            articles_included=base.articles_included,
            context_chars=total_chars,
            estimated_tokens=estimated_tokens,
        )
