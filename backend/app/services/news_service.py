from dataclasses import dataclass
from datetime import date, datetime, time as dt_time, timedelta, timezone
import math
import re
from threading import RLock
import time
from typing import Any
import requests
from sqlalchemy.orm import Session
import yfinance as yf

from app.core.config import get_settings
from app.core.exceptions import (
    RateLimitError,
    UpstreamServiceError,
    ValidationDomainError,
)
from app.core.logging import get_logger, redact_sensitive
from app.models.stock import NewsArticleRecord
from app.schemas.news import NewsArticleOut, NewsCategory, NewsFeedResponse

logger = get_logger(__name__)

CATEGORY_KEYWORDS: list[tuple[NewsCategory, tuple[str, ...]]] = [
    (
        "Earnings",
        (
            "earnings",
            "eps",
            "quarterly",
            "q1",
            "q2",
            "q3",
            "q4",
            "revenue",
            "guidance",
            "profit",
            "margin",
            "dividend",
            "results",
            "beat",
            "miss",
        ),
    ),
    (
        "Economic events",
        (
            "rbi",
            "reserve bank",
            "repo rate",
            "inflation",
            "cpi",
            "wpi",
            "interest rate",
            "rate cut",
            "rate hike",
            "gdp",
            "budget",
            "rupee",
            "inr",
            "fii",
            "dii",
            "central bank",
        ),
    ),
    (
        "Regulations",
        (
            "sebi",
            "rbi circular",
            "nclt",
            "cci",
            "antitrust",
            "regulation",
            "regulatory",
            "compliance",
            "tariff",
            "gst",
            "lawsuit",
            "probe",
            "penalty",
            "policy",
        ),
    ),
    (
        "Company announcements",
        (
            "acquires",
            "acquisition",
            "merger",
            "m&a",
            "partnership",
            "joint venture",
            "appoints",
            "ceo",
            "cfo",
            "launches",
            "unveils",
            "buyback",
            "restructuring",
            "ipo",
            "announces",
        ),
    ),
    (
        "Technology",
        (
            "artificial intelligence",
            "chip",
            "chips",
            "gpu",
            "gpus",
            "semiconductor",
            "cloud",
            "software",
            "cybersecurity",
            "quantum",
            "autonomous",
            "robotics",
            "datacenter",
            "data center",
            "ai",
        ),
    ),
]

COMPILED_CATEGORY_PATTERNS: list[tuple[NewsCategory, list[re.Pattern[str]]]] = [
    (
        category,
        [re.compile(rf"\b{re.escape(kw.strip())}\b", re.IGNORECASE) for kw in keywords],
    )
    for category, keywords in CATEGORY_KEYWORDS
]


@dataclass
class _NewsCacheEntry:
    articles: list[NewsArticleOut]
    provider: str
    expires_at: float


class NewsTTLCache:
    """Thread-safe TTL cache for normalized news feeds."""

    def __init__(self) -> None:
        self._store: dict[str, _NewsCacheEntry] = {}
        self._lock = RLock()

    def get(self, key: str) -> _NewsCacheEntry | None:
        with self._lock:
            entry = self._store.get(key)
            if entry is None:
                return None
            if time.monotonic() >= entry.expires_at:
                del self._store[key]
                return None
            return entry

    def set(self, key: str, articles: list[NewsArticleOut], provider: str, ttl: int) -> None:
        with self._lock:
            self._store[key] = _NewsCacheEntry(
                articles=articles,
                provider=provider,
                expires_at=time.monotonic() + ttl,
            )

    def clear(self) -> None:
        with self._lock:
            self._store.clear()


class NewsService:
    """Financial news intelligence service powered by NewsAPI with yfinance fallback."""

    NEWSAPI_EVERYTHING = "https://newsapi.org/v2/everything"
    NEWSAPI_TOP_HEADLINES = "https://newsapi.org/v2/top-headlines"
    CACHE_TTL_SECONDS = 300
    MAX_SNIPPET_LENGTH = 220
    DEFAULT_MAX_AGE_DAYS = 30

    def __init__(self) -> None:
        self._cache = NewsTTLCache()

    def clear_cache(self) -> None:
        self._cache.clear()

    @staticmethod
    def categorize_article(title: str, description: str = "") -> NewsCategory:
        text = f"{title} {description}"
        best_category: NewsCategory = "Market trends"
        best_score = 0
        for category, patterns in COMPILED_CATEGORY_PATTERNS:
            score = sum(1 for pat in patterns if pat.search(text))
            if score > best_score:
                best_score = score
                best_category = category
        return best_category

    @staticmethod
    def sanitize_snippet(raw_text: str | None) -> str:
        """Trim snippet to copyright-safe summary length and strip NewsAPI truncation markers."""
        if not raw_text:
            return ""
        cleaned = re.sub(r"\[\+\d+\s+chars\]$", "", raw_text).strip()
        cleaned = re.sub(r"<[^>]+>", "", cleaned)
        cleaned = re.sub(r"\s+", " ", cleaned)
        if len(cleaned) <= NewsService.MAX_SNIPPET_LENGTH:
            return cleaned
        return cleaned[: NewsService.MAX_SNIPPET_LENGTH - 3].rstrip() + "..."

    @staticmethod
    def parse_iso_timestamp(raw_ts: Any) -> datetime | None:
        if not raw_ts:
            return None
        if isinstance(raw_ts, (int, float)):
            if raw_ts <= 0:
                return None
            return datetime.fromtimestamp(float(raw_ts), tz=timezone.utc)
        if isinstance(raw_ts, str):
            val = raw_ts.strip()
            if not val:
                return None
            try:
                dt = datetime.fromisoformat(val.replace("Z", "+00:00"))
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                return dt.astimezone(timezone.utc)
            except ValueError:
                return None
        return None

    @staticmethod
    def _normalize_url_for_dedup(url: str) -> str:
        return url.split("?")[0].rstrip("/").lower()

    @staticmethod
    def _normalize_title_for_dedup(title: str) -> str:
        return re.sub(r"[^a-z0-9]+", " ", title.lower()).strip()

    @classmethod
    def deduplicate_and_filter(
        cls,
        raw_articles: list[NewsArticleOut],
        from_date: date | None = None,
        to_date: date | None = None,
        category: NewsCategory | None = None,
        now_utc: datetime | None = None,
    ) -> list[NewsArticleOut]:
        """Remove invalid/expired items, deduplicate by URL & title, filter, and sort newest-first."""
        now = now_utc or datetime.now(timezone.utc)
        expiry_cutoff = (
            datetime.combine(from_date, dt_time.min, tzinfo=timezone.utc)
            if from_date is not None
            else now - timedelta(days=cls.DEFAULT_MAX_AGE_DAYS)
        )
        end_cutoff = (
            datetime.combine(to_date, dt_time.max, tzinfo=timezone.utc)
            if to_date is not None
            else now + timedelta(minutes=5)
        )

        seen_urls: set[str] = set()
        seen_titles: set[str] = set()
        accepted: list[tuple[datetime, NewsArticleOut]] = []

        for article in raw_articles:
            title = article.title.strip()
            url = article.url.strip()
            if not title or title == "[Removed]" or not url.startswith(("http://", "https://")):
                continue

            pub_dt = cls.parse_iso_timestamp(article.published_at)
            if pub_dt is None:
                continue
            if pub_dt < expiry_cutoff or pub_dt > end_cutoff:
                continue

            norm_url = cls._normalize_url_for_dedup(url)
            norm_title = cls._normalize_title_for_dedup(title)
            if not norm_title or norm_url in seen_urls or norm_title in seen_titles:
                continue

            seen_urls.add(norm_url)
            seen_titles.add(norm_title)

            if category is not None and article.category != category:
                continue

            normalized_article = article.model_copy(
                update={"published_at": pub_dt.isoformat()}
            )
            accepted.append((pub_dt, normalized_article))

        accepted.sort(key=lambda pair: pair[0], reverse=True)
        return [item for _, item in accepted]

    @staticmethod
    def _validate_date_range(from_date: date | None, to_date: date | None) -> None:
        if from_date and to_date and from_date > to_date:
            raise ValidationDomainError(
                "'from_date' cannot be later than 'to_date'."
            )

    @staticmethod
    def _paginate(
        articles: list[NewsArticleOut],
        symbol: str,
        provider: str,
        page: int,
        page_size: int,
        cached: bool,
    ) -> NewsFeedResponse:
        total_count = len(articles)
        total_pages = max(1, math.ceil(total_count / page_size)) if total_count > 0 else 1
        start = (page - 1) * page_size
        end = start + page_size
        page_items = articles[start:end]

        return NewsFeedResponse(
            symbol=symbol,
            provider=provider,  # type: ignore[arg-type]
            page=page,
            page_size=page_size,
            total_count=total_count,
            total_pages=total_pages,
            has_next=page < total_pages and total_count > 0,
            has_prev=page > 1 and total_count > 0,
            cached=cached,
            count=len(page_items),
            articles=page_items,
        )

    def get_general_news(
        self,
        db: Session,
        page: int = 1,
        page_size: int = 10,
        category: NewsCategory | None = None,
        from_date: date | None = None,
        to_date: date | None = None,
    ) -> NewsFeedResponse:
        self._validate_date_range(from_date, to_date)
        cache_key = f"general:{from_date}:{to_date}"

        cached_entry = self._cache.get(cache_key)
        if cached_entry is not None:
            filtered = self.deduplicate_and_filter(
                cached_entry.articles,
                from_date=from_date,
                to_date=to_date,
                category=category,
            )
            return self._paginate(
                filtered, "INDIA_MARKET", cached_entry.provider, page, page_size, cached=True
            )

        settings = get_settings()
        raw_articles: list[NewsArticleOut] = []
        provider = "yfinance"
        rate_limited = False

        if settings.has_news_api_key:
            try:
                raw_articles = self._fetch_newsapi_headlines(
                    api_key=settings.NEWS_API_KEY,
                    limit=50,
                )
                if raw_articles:
                    provider = "newsapi"
            except RateLimitError:
                rate_limited = True
            except UpstreamServiceError:
                raw_articles = []

        if not raw_articles:
            raw_articles = self._fetch_yfinance_news("^NSEI", default_symbol="INDIA_MARKET", limit=40)
            provider = "yfinance"

        if not raw_articles:
            if rate_limited:
                raise RateLimitError("News provider rate limit exceeded. Please retry shortly.")
            raise UpstreamServiceError(
                "Unable to retrieve latest Indian financial news from configured providers."
            )

        deduped_all = self.deduplicate_and_filter(
            raw_articles, from_date=from_date, to_date=to_date
        )
        self._persist_articles(db, deduped_all, symbol="INDIA_MARKET", provider=provider)
        self._cache.set(cache_key, deduped_all, provider, self.CACHE_TTL_SECONDS)

        final_articles = (
            [a for a in deduped_all if a.category == category]
            if category is not None
            else deduped_all
        )
        return self._paginate(
            final_articles, "INDIA_MARKET", provider, page, page_size, cached=False
        )

    def get_symbol_news(
        self,
        db: Session,
        symbol: str,
        company_name: str = "",
        page: int = 1,
        page_size: int = 10,
        category: NewsCategory | None = None,
        from_date: date | None = None,
        to_date: date | None = None,
        limit: int | None = None,
    ) -> NewsFeedResponse:
        self._validate_date_range(from_date, to_date)
        clean = symbol.strip().upper()
        effective_page_size = limit if limit is not None else page_size
        cache_key = f"symbol:{clean}:{from_date}:{to_date}"

        cached_entry = self._cache.get(cache_key)
        if cached_entry is not None:
            filtered = self.deduplicate_and_filter(
                cached_entry.articles,
                from_date=from_date,
                to_date=to_date,
                category=category,
            )
            return self._paginate(
                filtered, clean, cached_entry.provider, page, effective_page_size, cached=True
            )

        settings = get_settings()
        raw_articles: list[NewsArticleOut] = []
        provider = "yfinance"
        rate_limited = False

        if settings.has_news_api_key:
            try:
                raw_articles = self._fetch_newsapi_symbol(
                    api_key=settings.NEWS_API_KEY,
                    symbol=clean,
                    company_name=company_name,
                    from_date=from_date,
                    to_date=to_date,
                    limit=50,
                )
                if raw_articles:
                    provider = "newsapi"
            except RateLimitError:
                rate_limited = True
            except UpstreamServiceError:
                raw_articles = []

        if not raw_articles:
            raw_articles = self._fetch_yfinance_news(clean, default_symbol=clean, limit=40)
            provider = "yfinance"

        if not raw_articles:
            if rate_limited:
                raise RateLimitError("News provider rate limit exceeded. Please retry shortly.")
            raise UpstreamServiceError(
                f"Unable to retrieve live financial news for '{clean}'."
            )

        deduped_all = self.deduplicate_and_filter(
            raw_articles, from_date=from_date, to_date=to_date
        )
        self._persist_articles(db, deduped_all, symbol=clean, provider=provider)
        self._cache.set(cache_key, deduped_all, provider, self.CACHE_TTL_SECONDS)

        final_articles = (
            [a for a in deduped_all if a.category == category]
            if category is not None
            else deduped_all
        )
        return self._paginate(
            final_articles, clean, provider, page, effective_page_size, cached=False
        )

    def _fetch_newsapi_headlines(self, api_key: str, limit: int) -> list[NewsArticleOut]:
        params = {
            "q": '("NSE" OR "BSE" OR "Nifty 50" OR "Sensex" OR "RBI" OR "SEBI" OR "Indian stock market")',
            "language": "en",
            "sortBy": "publishedAt",
            "pageSize": min(100, limit),
            "apiKey": api_key,
        }
        return self._execute_newsapi_request(
            self.NEWSAPI_EVERYTHING, params=params, symbol="INDIA_MARKET"
        )

    def _fetch_newsapi_symbol(
        self,
        api_key: str,
        symbol: str,
        company_name: str,
        from_date: date | None,
        to_date: date | None,
        limit: int,
    ) -> list[NewsArticleOut]:
        base_symbol = symbol.replace(".NS", "").replace(".BO", "")
        short_company = (
            company_name.split(",")[0]
            .replace("Limited", "")
            .replace("Ltd.", "")
            .replace("Inc.", "")
            .strip()
        )
        query = (
            f'"{base_symbol}" AND (NSE OR BSE OR stock OR India OR earnings)'
            if not short_company or short_company.upper() == base_symbol
            else f'("{base_symbol}" OR "{short_company}") AND (NSE OR BSE OR stock OR India OR earnings)'
        )
        params: dict[str, Any] = {
            "q": query,
            "language": "en",
            "sortBy": "publishedAt",
            "pageSize": min(100, limit),
            "apiKey": api_key,
        }
        if from_date:
            params["from"] = from_date.isoformat()
        if to_date:
            params["to"] = to_date.isoformat()

        return self._execute_newsapi_request(
            self.NEWSAPI_EVERYTHING, params=params, symbol=symbol
        )

    def _execute_newsapi_request(
        self, endpoint: str, params: dict[str, Any], symbol: str
    ) -> list[NewsArticleOut]:
        try:
            resp = requests.get(endpoint, params=params, timeout=8)
            if resp.status_code == 429:
                raise RateLimitError("NewsAPI rate limit exceeded.")
            resp.raise_for_status()
            payload = resp.json()
        except RateLimitError:
            raise
        except Exception as exc:
            safe_err = redact_sensitive(str(exc))
            logger.warning("NewsAPI request failed (%s): %s", endpoint, safe_err)
            raise UpstreamServiceError(f"NewsAPI upstream request failed: {safe_err}") from exc

        if payload.get("status") == "error":
            code = payload.get("code", "")
            msg = payload.get("message", "NewsAPI returned an error.")
            if code == "rateLimited":
                raise RateLimitError(msg)
            raise UpstreamServiceError(msg)

        articles: list[NewsArticleOut] = []
        for item in payload.get("articles", []):
            title = (item.get("title") or "").strip()
            url = (item.get("url") or "").strip()
            snippet = self.sanitize_snippet(item.get("description"))
            author = (item.get("author") or "").strip() or None
            source = ((item.get("source") or {}).get("name") or "NewsAPI").strip()
            pub_at = (item.get("publishedAt") or "").strip()

            articles.append(
                NewsArticleOut(
                    title=title,
                    source=source,
                    author=author[:160] if author else None,
                    url=url,
                    published_at=pub_at,
                    category=self.categorize_article(title, snippet),
                    description=snippet,
                    symbol=symbol,
                )
            )
        return articles

    def _fetch_yfinance_news(
        self, ticker_symbol: str, default_symbol: str, limit: int
    ) -> list[NewsArticleOut]:
        try:
            raw_news = yf.Ticker(ticker_symbol).news or []
        except Exception as exc:
            logger.warning("yfinance news fetch failed for %s: %s", ticker_symbol, exc)
            return []

        articles: list[NewsArticleOut] = []
        for item in raw_news[:limit]:
            content = (
                item.get("content") if isinstance(item.get("content"), dict) else item
            )
            title = (content.get("title") or "").strip()
            canonical = (
                content.get("canonicalUrl")
                if isinstance(content.get("canonicalUrl"), dict)
                else {}
            )
            url = (canonical.get("url") or content.get("link") or "").strip()

            provider_info = (
                content.get("provider")
                if isinstance(content.get("provider"), dict)
                else {}
            )
            source = (
                provider_info.get("displayName")
                or content.get("publisher")
                or "Yahoo Finance"
            ).strip()

            author = (content.get("byline") or content.get("author") or "").strip() or None
            pub_dt = self.parse_iso_timestamp(
                content.get("pubDate") or content.get("providerPublishTime")
            )
            pub_at = pub_dt.isoformat() if pub_dt else ""

            snippet = self.sanitize_snippet(content.get("summary"))
            articles.append(
                NewsArticleOut(
                    title=title,
                    source=source,
                    author=author[:160] if author else None,
                    url=url,
                    published_at=pub_at,
                    category=self.categorize_article(title, snippet),
                    description=snippet,
                    symbol=default_symbol,
                )
            )
        return articles

    def _persist_articles(
        self,
        db: Session,
        articles: list[NewsArticleOut],
        symbol: str,
        provider: str,
    ) -> None:
        """Persist unique financial news records into SQLite."""
        try:
            urls = [a.url[:600] for a in articles if a.url]
            if not urls:
                return
            existing_urls = {
                row[0]
                for row in db.query(NewsArticleRecord.url)
                .filter(NewsArticleRecord.url.in_(urls))
                .all()
            }
            new_records = [
                NewsArticleRecord(
                    symbol=symbol,
                    title=a.title[:400],
                    source=a.source[:120],
                    author=a.author[:160] if a.author else None,
                    url=a.url[:600],
                    published_at=a.published_at[:64],
                    published_dt=self.parse_iso_timestamp(a.published_at),
                    category=a.category,
                    description=a.description[:260],
                    provider=provider,
                )
                for a in articles
                if a.url and a.url[:600] not in existing_urls
            ]
            if new_records:
                db.add_all(new_records)
                db.commit()
        except Exception as exc:
            db.rollback()
            logger.warning("Failed persisting news articles to SQLite: %s", exc)


news_service = NewsService()
