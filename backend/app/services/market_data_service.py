from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import math
import re
from threading import RLock
import time
from typing import Any

import numpy as np
import pandas as pd
import yfinance as yf

from app.core.exceptions import (
    RateLimitError,
    ResourceNotFoundError,
    UpstreamServiceError,
    ValidationDomainError,
)
from app.core.logging import get_logger
from app.schemas.market import (
    ComparedStockItem,
    ComparisonSeriesPoint,
    MarketIndexQuote,
    MarketOverviewResponse,
    PricePoint,
    PriceStatus,
    QuantitativeRiskMetrics,
    StockCompareResponse,
    StockDetailResponse,
    StockHistoryResponse,
    StockSearchResponse,
    StockSearchResult,
    TechnicalIndicatorsSnapshot,
)

logger = get_logger(__name__)

SYMBOL_REGEX = re.compile(r"^[A-Z0-9.\-^&]{1,24}$")
ALLOWED_PERIODS = {"1d", "5d", "1mo", "3mo", "6mo", "1y", "2y", "5y"}
ALLOWED_INTERVALS = {"15m", "30m", "1h", "1d", "1wk", "1mo"}

PERIOD_TO_DAYS: dict[str, int] = {
    "1d": 2,
    "5d": 7,
    "1mo": 32,
    "3mo": 95,
    "6mo": 186,
    "1y": 366,
    "2y": 732,
    "5y": 1827,
}

INDIAN_INDEX_SYMBOLS = {"^NSEI", "^BSESN", "^NSEBANK", "^CNXIT", "^INDIAVIX"}
INDIAN_EXCHANGES = {"NSI", "NSE", "BSE", "BOM"}

BENCHMARK_INDICES = [
    ("^NSEI", "NIFTY 50", "India NSE"),
    ("^BSESN", "BSE SENSEX", "India BSE"),
    ("^NSEBANK", "NIFTY BANK", "NSE Banking"),
    ("^CNXIT", "NIFTY IT", "NSE IT"),
    ("^INDIAVIX", "INDIA VIX", "NSE Volatility"),
]


@dataclass
class _CacheEntry:
    value: Any
    expires_at: float


class TTLCache:
    """Thread-safe in-memory TTL cache to reduce redundant yfinance API calls."""

    def __init__(self) -> None:
        self._store: dict[str, _CacheEntry] = {}
        self._lock = RLock()

    def get(self, key: str) -> Any | None:
        with self._lock:
            entry = self._store.get(key)
            if entry is None:
                return None
            if time.monotonic() >= entry.expires_at:
                del self._store[key]
                return None
            return entry.value

    def set(self, key: str, value: Any, ttl_seconds: int) -> None:
        with self._lock:
            self._store[key] = _CacheEntry(
                value=value,
                expires_at=time.monotonic() + ttl_seconds,
            )

    def clear(self) -> None:
        with self._lock:
            self._store.clear()


class MarketDataService:
    """Indian stock market (NSE/BSE) data service powered by yfinance."""

    QUOTE_TTL_SECONDS = 60
    OVERVIEW_TTL_SECONDS = 60
    HISTORY_TTL_SECONDS = 300
    SEARCH_TTL_SECONDS = 300

    def __init__(self) -> None:
        self._cache = TTLCache()

    def clear_cache(self) -> None:
        """Clear all cached market responses."""
        self._cache.clear()

    @staticmethod
    def validate_symbol(symbol: str) -> str:
        """Validate and normalize an Indian stock symbol (defaults plain tickers to .NS)."""
        if not isinstance(symbol, str):
            raise ValidationDomainError("Stock symbol must be a string.")
        cleaned = symbol.strip().upper()
        if not cleaned or not SYMBOL_REGEX.match(cleaned):
            raise ValidationDomainError(
                f"Invalid Indian stock symbol '{symbol}'. Use NSE/BSE format like RELIANCE.NS, TCS.NS, or INFY.BO."
            )

        if cleaned in INDIAN_INDEX_SYMBOLS:
            return cleaned

        if "." in cleaned:
            if not cleaned.endswith((".NS", ".BO")):
                raise ValidationDomainError(
                    f"Only Indian market (NSE .NS / BSE .BO) symbols are supported. Received '{cleaned}'."
                )
            return cleaned

        if cleaned.startswith("^"):
            raise ValidationDomainError(
                f"Unsupported index '{cleaned}'. Supported Indian indices: {sorted(INDIAN_INDEX_SYMBOLS)}."
            )

        # Default plain Indian symbol (e.g., RELIANCE, TCS) to NSE (.NS)
        return f"{cleaned}.NS"

    @staticmethod
    def _ensure_indian_listing(symbol: str, info: dict[str, Any]) -> None:
        if symbol in INDIAN_INDEX_SYMBOLS:
            return
        exchange = str(info.get("exchange") or "").upper()
        currency = str(info.get("currency") or "").upper()
        if exchange and exchange not in INDIAN_EXCHANGES and not symbol.endswith((".NS", ".BO")):
            raise ValidationDomainError(
                f"Symbol '{symbol}' belongs to non-Indian exchange '{exchange}'."
            )
        if currency and currency != "INR" and exchange not in INDIAN_EXCHANGES:
            raise ValidationDomainError(
                f"Symbol '{symbol}' trades in '{currency}'. Only INR Indian equities are supported."
            )

    @staticmethod
    def _clean_history_df(df: pd.DataFrame | None) -> pd.DataFrame:
        if df is None or df.empty or "Close" not in df.columns:
            return pd.DataFrame()
        return df.dropna(subset=["Close"])

    @staticmethod
    def _raise_provider_error(context: str, exc: Exception) -> None:
        msg = str(exc).lower()
        if "429" in msg or "too many requests" in msg or "rate limit" in msg:
            logger.warning("Rate limited by yfinance (%s): %s", context, exc)
            raise RateLimitError(
                "Market data provider rate limit reached. Please retry shortly."
            ) from exc
        logger.error("Market data provider error (%s): %s", context, exc)
        raise UpstreamServiceError(
            f"Market data provider error while fetching {context}."
        ) from exc

    @staticmethod
    def _safe_round(value: Any, digits: int = 2) -> float | None:
        if value is None:
            return None
        try:
            num = float(value)
            return None if math.isnan(num) or math.isinf(num) else round(num, digits)
        except (TypeError, ValueError):
            return None

    @staticmethod
    def _safe_int(value: Any) -> int | None:
        if value is None:
            return None
        try:
            num = float(value)
            return None if math.isnan(num) or math.isinf(num) else int(num)
        except (TypeError, ValueError):
            return None

    @staticmethod
    def _classify_price_status(
        info: dict[str, Any], used_hist_fallback: bool
    ) -> tuple[PriceStatus, str, int | None]:
        market_state = str(info.get("marketState") or "UNKNOWN").upper()
        delay_raw = info.get("exchangeDataDelayedBy")
        delay_minutes = int(delay_raw) if isinstance(delay_raw, (int, float)) else None

        if used_hist_fallback:
            return "last_available", market_state, delay_minutes

        if market_state == "REGULAR":
            if delay_minutes == 0:
                return "real_time", market_state, 0
            return "delayed", market_state, delay_minutes

        return "last_available", market_state, delay_minutes

    @staticmethod
    def _format_timestamp(epoch_seconds: Any, fallback_index: Any = None) -> str | None:
        if isinstance(epoch_seconds, (int, float)) and epoch_seconds > 0:
            return datetime.fromtimestamp(float(epoch_seconds), tz=timezone.utc).isoformat()
        if fallback_index is not None:
            try:
                dt = fallback_index.to_pydatetime()
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                else:
                    dt = dt.astimezone(timezone.utc)
                return dt.isoformat()
            except Exception:
                return str(fallback_index)
        return None

    @staticmethod
    def compute_technical_series(
        closes: pd.Series,
    ) -> tuple[pd.Series, pd.Series, pd.Series]:
        """Calculate 20-day SMA, 50-day SMA, and 14-period Wilder RSI over closing prices."""
        sma_20 = closes.rolling(window=20, min_periods=20).mean()
        sma_50 = closes.rolling(window=50, min_periods=50).mean()

        delta = closes.diff()
        gains = delta.clip(lower=0.0)
        losses = (-delta).clip(lower=0.0)

        avg_gain = gains.ewm(alpha=1 / 14, min_periods=14, adjust=False).mean()
        avg_loss = losses.ewm(alpha=1 / 14, min_periods=14, adjust=False).mean()

        rsi_values = pd.Series(index=closes.index, dtype=float)
        valid_mask = avg_gain.notna() & avg_loss.notna()
        for idx in closes.index[valid_mask]:
            g = float(avg_gain.loc[idx])
            l = float(avg_loss.loc[idx])
            if l == 0.0 and g == 0.0:
                rsi_values.loc[idx] = 50.0
            elif l == 0.0:
                rsi_values.loc[idx] = 100.0
            else:
                rs = g / l
                rsi_values.loc[idx] = 100.0 - (100.0 / (1.0 + rs))

        return sma_20, sma_50, rsi_values

    def get_market_overview(self) -> MarketOverviewResponse:
        cache_key = "market:overview:india"
        cached_val = self._cache.get(cache_key)
        if cached_val is not None:
            return cached_val.model_copy(update={"cached": True})

        indices: list[MarketIndexQuote] = []
        last_exc: Exception | None = None

        for symbol, name, region in BENCHMARK_INDICES:
            try:
                hist = self._clean_history_df(yf.Ticker(symbol).history(period="5d"))
                if hist.empty:
                    continue
                close_price = float(hist["Close"].iloc[-1])
                prev_close = float(hist["Close"].iloc[-2]) if len(hist) >= 2 else close_price
                change = round(close_price - prev_close, 2)
                change_pct = round((change / prev_close) * 100, 2) if prev_close else 0.0
                ts = self._format_timestamp(None, hist.index[-1])
                indices.append(
                    MarketIndexQuote(
                        symbol=symbol,
                        name=name,
                        region=region,
                        price=round(close_price, 2),
                        previous_close=round(prev_close, 2),
                        change=change,
                        change_percent=change_pct,
                        price_status="last_available",
                        price_timestamp=ts,
                    )
                )
            except Exception as exc:
                last_exc = exc
                logger.warning("Indian index fetch failed for %s: %s", symbol, exc)

        if not indices:
            if last_exc is not None:
                self._raise_provider_error("Indian market overview indices", last_exc)
            raise UpstreamServiceError(
                "No Indian market index data returned by upstream provider."
            )

        response = MarketOverviewResponse(
            as_of=datetime.now(timezone.utc),
            cached=False,
            indices=indices,
        )
        self._cache.set(cache_key, response, self.OVERVIEW_TTL_SECONDS)
        return response

    def search_stocks(self, query: str, limit: int = 10) -> StockSearchResponse:
        cleaned = query.strip()
        if not cleaned:
            raise ValidationDomainError("Search query parameter 'q' cannot be empty.")

        cache_key = f"search:india:{cleaned.lower()}:{limit}"
        cached_val = self._cache.get(cache_key)
        if cached_val is not None:
            return cached_val.model_copy(update={"cached": True})

        try:
            search = yf.Search(cleaned, max_results=max(limit * 3, 20))
            raw_quotes = getattr(search, "quotes", None) or []
        except Exception as exc:
            self._raise_provider_error(f"Indian symbol search '{cleaned}'", exc)

        results: list[StockSearchResult] = []
        for item in raw_quotes:
            sym = (item.get("symbol") or "").strip().upper()
            exch = str(item.get("exchange") or item.get("exchDisp") or "").upper()
            if not sym:
                continue
            is_indian = (
                sym.endswith((".NS", ".BO"))
                or sym in INDIAN_INDEX_SYMBOLS
                or exch in INDIAN_EXCHANGES
            )
            if not is_indian:
                continue
            results.append(
                StockSearchResult(
                    symbol=sym,
                    short_name=item.get("shortname") or sym,
                    long_name=item.get("longname") or "",
                    exchange=item.get("exchDisp") or item.get("exchange") or "NSE",
                    quote_type=item.get("quoteType") or "",
                )
            )
            if len(results) >= limit:
                break

        response = StockSearchResponse(
            query=cleaned,
            count=len(results),
            cached=False,
            results=results,
        )
        self._cache.set(cache_key, response, self.SEARCH_TTL_SECONDS)
        return response

    def get_stock_detail(self, symbol: str) -> StockDetailResponse:
        clean = self.validate_symbol(symbol)
        cache_key = f"detail:{clean}"
        cached_val = self._cache.get(cache_key)
        if cached_val is not None:
            return cached_val.model_copy(update={"cached": True})

        ticker = yf.Ticker(clean)
        try:
            info = ticker.info or {}
            hist = self._clean_history_df(ticker.history(period="6mo", interval="1d"))
        except Exception as exc:
            self._raise_provider_error(f"quote for '{clean}'", exc)

        self._ensure_indian_listing(clean, info)

        live_price_candidate = info.get("currentPrice") or info.get("regularMarketPrice")
        if hist.empty and live_price_candidate is None:
            raise ResourceNotFoundError(
                f"Indian stock symbol '{clean}' was not found on NSE/BSE."
            )

        latest_close = float(hist["Close"].iloc[-1]) if not hist.empty else None
        prev_hist_close = float(hist["Close"].iloc[-2]) if len(hist) >= 2 else latest_close

        used_hist_fallback = live_price_candidate is None
        current_price_raw = (
            live_price_candidate if live_price_candidate is not None else latest_close
        )
        if current_price_raw is None:
            raise ResourceNotFoundError(f"No pricing data available for '{clean}'.")

        current_price = float(current_price_raw)
        previous_close_raw = (
            info.get("previousClose")
            or info.get("regularMarketPreviousClose")
            or prev_hist_close
        )
        previous_close = (
            float(previous_close_raw) if previous_close_raw is not None else current_price
        )

        change = round(current_price - previous_close, 2)
        change_pct = round((change / previous_close) * 100, 2) if previous_close else 0.0

        price_status, market_state, delay_minutes = self._classify_price_status(
            info, used_hist_fallback
        )
        price_ts = self._format_timestamp(
            info.get("regularMarketTime"),
            hist.index[-1] if not hist.empty else None,
        )

        indicators = TechnicalIndicatorsSnapshot()
        if not hist.empty:
            sma20_s, sma50_s, rsi14_s = self.compute_technical_series(hist["Close"])
            indicators = TechnicalIndicatorsSnapshot(
                sma_20=self._safe_round(sma20_s.iloc[-1]),
                sma_50=self._safe_round(sma50_s.iloc[-1]),
                rsi_14=self._safe_round(rsi14_s.iloc[-1]),
            )

        hist_volume = self._safe_int(hist["Volume"].iloc[-1]) if not hist.empty else None
        volume = (
            self._safe_int(info.get("volume"))
            or self._safe_int(info.get("regularMarketVolume"))
            or hist_volume
        )

        response = StockDetailResponse(
            symbol=clean,
            company_name=info.get("longName") or info.get("shortName") or clean,
            exchange=info.get("exchange") or ("BSE" if clean.endswith(".BO") else "NSI"),
            currency=info.get("currency") or "INR",
            sector=info.get("sector") or "N/A",
            industry=info.get("industry") or "N/A",
            current_price=round(current_price, 2),
            previous_close=round(previous_close, 2),
            change=change,
            change_percent=change_pct,
            price_status=price_status,
            market_state=market_state,
            exchange_delay_minutes=delay_minutes,
            price_timestamp=price_ts,
            day_high=self._safe_round(info.get("dayHigh") or info.get("regularMarketDayHigh")),
            day_low=self._safe_round(info.get("dayLow") or info.get("regularMarketDayLow")),
            week_52_high=self._safe_round(info.get("fiftyTwoWeekHigh")),
            week_52_low=self._safe_round(info.get("fiftyTwoWeekLow")),
            market_cap=self._safe_round(info.get("marketCap"), digits=0),
            pe_ratio=self._safe_round(info.get("trailingPE")),
            forward_pe=self._safe_round(info.get("forwardPE")),
            eps=self._safe_round(info.get("trailingEps")),
            dividend_yield=self._safe_round(info.get("dividendYield"), digits=4),
            volume=volume,
            avg_volume=self._safe_int(info.get("averageVolume")),
            beta=self._safe_round(info.get("beta")),
            indicators=indicators,
            cached=False,
            summary=(info.get("longBusinessSummary") or "")[:800],
        )
        self._cache.set(cache_key, response, self.QUOTE_TTL_SECONDS)
        return response

    def get_stock_history(
        self, symbol: str, period: str = "3mo", interval: str = "1d"
    ) -> StockHistoryResponse:
        clean = self.validate_symbol(symbol)
        norm_period = period.lower()
        norm_interval = interval.lower()

        if norm_period not in ALLOWED_PERIODS:
            raise ValidationDomainError(
                f"Invalid period '{period}'. Allowed: {sorted(ALLOWED_PERIODS)}"
            )
        if norm_interval not in ALLOWED_INTERVALS:
            raise ValidationDomainError(
                f"Invalid interval '{interval}'. Allowed: {sorted(ALLOWED_INTERVALS)}"
            )

        cache_key = f"history:{clean}:{norm_period}:{norm_interval}"
        cached_val = self._cache.get(cache_key)
        if cached_val is not None:
            return cached_val.model_copy(update={"cached": True})

        fetch_period = norm_period
        needs_slice = False
        if norm_interval == "1d" and norm_period in {"1d", "5d", "1mo", "3mo"}:
            fetch_period = "6mo"
            needs_slice = True

        try:
            hist = self._clean_history_df(
                yf.Ticker(clean).history(period=fetch_period, interval=norm_interval)
            )
        except Exception as exc:
            self._raise_provider_error(f"history for '{clean}'", exc)

        if hist.empty:
            raise ResourceNotFoundError(
                f"No historical price data found for Indian symbol '{clean}'."
            )

        sma20_s, sma50_s, rsi14_s = self.compute_technical_series(hist["Close"])
        hist = hist.assign(sma_20=sma20_s, sma_50=sma50_s, rsi_14=rsi14_s)

        if needs_slice:
            last_idx = hist.index[-1]
            cutoff = last_idx - timedelta(days=PERIOD_TO_DAYS[norm_period])
            sliced = hist[hist.index >= cutoff]
            if not sliced.empty:
                hist = sliced

        date_fmt = (
            "%Y-%m-%d %H:%M"
            if norm_interval in {"15m", "30m", "1h"}
            else "%Y-%m-%d"
        )
        points: list[PricePoint] = []
        for idx, row in hist.iterrows():
            open_p = self._safe_round(row["Open"])
            high_p = self._safe_round(row["High"])
            low_p = self._safe_round(row["Low"])
            close_p = self._safe_round(row["Close"])
            if None in (open_p, high_p, low_p, close_p):
                continue
            points.append(
                PricePoint(
                    date=idx.strftime(date_fmt),
                    open=open_p,
                    high=high_p,
                    low=low_p,
                    close=close_p,
                    volume=self._safe_int(row["Volume"]) or 0,
                    sma_20=self._safe_round(row["sma_20"]),
                    sma_50=self._safe_round(row["sma_50"]),
                    rsi_14=self._safe_round(row["rsi_14"]),
                )
            )

        if not points:
            raise ResourceNotFoundError(
                f"Historical OHLCV records for '{clean}' contained no valid price bars."
            )

        response = StockHistoryResponse(
            symbol=clean,
            period=norm_period,
            interval=norm_interval,
            price_status="last_available",
            cached=False,
            points=points,
        )
        self._cache.set(cache_key, response, self.HISTORY_TTL_SECONDS)
        return response

    def compute_quantitative_risk(
        self, symbol: str, beta: float | None = None
    ) -> QuantitativeRiskMetrics:
        history = self.get_stock_history(symbol, period="1y", interval="1d")
        closes = np.array([pt.close for pt in history.points], dtype=float)

        if len(closes) < 2:
            return QuantitativeRiskMetrics(
                annualized_volatility_pct=0.0,
                max_drawdown_pct=0.0,
                period_return_pct=0.0,
                beta=beta,
            )

        daily_returns = np.diff(closes) / closes[:-1]
        volatility = float(np.std(daily_returns, ddof=1) * math.sqrt(252) * 100)

        running_max = np.maximum.accumulate(closes)
        drawdowns = (closes - running_max) / running_max
        max_drawdown = float(np.min(drawdowns) * 100)
        period_return = float(((closes[-1] - closes[0]) / closes[0]) * 100)

        return QuantitativeRiskMetrics(
            annualized_volatility_pct=round(volatility, 2),
            max_drawdown_pct=round(abs(max_drawdown), 2),
            period_return_pct=round(period_return, 2),
            beta=beta,
        )

    def compare_stocks(
        self, raw_symbols: list[str], period: str = "3mo"
    ) -> StockCompareResponse:
        """Compare 2 to 4 Indian stocks side by side with Base-100 normalized performance."""
        normalized_symbols: list[str] = []
        for sym in raw_symbols:
            clean = self.validate_symbol(sym)
            if clean not in normalized_symbols:
                normalized_symbols.append(clean)

        if len(normalized_symbols) < 2 or len(normalized_symbols) > 4:
            raise ValidationDomainError(
                "Please provide between 2 and 4 distinct Indian stock symbols to compare."
            )

        norm_period = period.lower()
        if norm_period not in {"1mo", "3mo", "6mo", "1y"}:
            raise ValidationDomainError(
                f"Invalid comparison period '{period}'. Allowed: 1mo, 3mo, 6mo, 1y."
            )

        items: list[ComparedStockItem] = []
        price_maps: dict[str, dict[str, float]] = {}

        for sym in normalized_symbols:
            quote = self.get_stock_detail(sym)
            quant = self.compute_quantitative_risk(sym, beta=quote.beta)
            hist = self.get_stock_history(sym, period=norm_period, interval="1d")
            items.append(ComparedStockItem(quote=quote, quantitative_metrics=quant))
            price_maps[sym] = {pt.date: pt.close for pt in hist.points}

        common_dates = sorted(
            set.intersection(*(set(m.keys()) for m in price_maps.values()))
        )
        if not common_dates:
            # Fallback to union dates if slight holiday mismatch across exchanges
            common_dates = sorted(set.union(*(set(m.keys()) for m in price_maps.values())))

        base_prices: dict[str, float] = {}
        series: list[ComparisonSeriesPoint] = []
        for d in common_dates:
            day_prices: dict[str, float] = {}
            day_norm: dict[str, float] = {}
            for sym in normalized_symbols:
                p = price_maps[sym].get(d)
                if p is None:
                    continue
                if sym not in base_prices and p > 0:
                    base_prices[sym] = p
                day_prices[sym] = p
                if sym in base_prices:
                    day_norm[sym] = round((p / base_prices[sym]) * 100, 2)
            if day_prices:
                series.append(
                    ComparisonSeriesPoint(
                        date=d, normalized=day_norm, prices=day_prices
                    )
                )

        return StockCompareResponse(
            symbols=normalized_symbols,
            period=norm_period,
            items=items,
            series=series,
        )


market_data_service = MarketDataService()
