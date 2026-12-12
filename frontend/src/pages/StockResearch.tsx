import { FormEvent, useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Bookmark,
  BookmarkCheck,
  Bot,
  BrainCircuit,
  CandlestickChart,
  Loader2,
  Search,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import {
  TradingViewChart,
  type TVChartMode,
} from "../components/charts/TradingViewChart";
import { MOCK_STOCKS } from "../data/mockMarketData";
import {
  DataModeBadge,
  EmptyState,
  ErrorBanner,
  LoadingState,
  Panel,
  PanelHeader,
  PriceDeltaBadge,
  SentimentBadge,
  StatTile,
} from "../components/ui/TerminalPrimitives";
import { useApp } from "../context/AppContext";
import { marketApi } from "../services/api";
import type {
  ChartPeriod,
  ExtendedStockData,
  NewsResponse,
  RiskAnalysisResponse,
  SentimentAnalysisResponse,
  StockHistoryResponse,
} from "../types/market";
import { formatMoney, formatPct, formatVolume } from "../utils/format";

const TIMEFRAMES: ChartPeriod[] = ["1D", "1W", "1M", "3M", "6M", "1Y"];
const QUICK_SYMBOLS = [
  "RELIANCE.NS",
  "TCS.NS",
  "HDFCBANK.NS",
  "INFY.NS",
  "ICICIBANK.NS",
  "SBIN.NS",
];

export function StockResearch() {
  const { symbol } = useParams<{ symbol?: string }>();
  const navigate = useNavigate();
  const { settings, updateSettings, watchlist, isInWatchlist, toggleWatchlist } = useApp();

  const activeSymbol = (
    symbol ||
    settings.defaultTicker ||
    "RELIANCE.NS"
  ).toUpperCase();
  const [searchInput, setSearchInput] = useState(activeSymbol);
  const [period, setPeriod] = useState<ChartPeriod>("3M");

  const [stock, setStock] = useState<ExtendedStockData | null>(null);
  const [history, setHistory] = useState<StockHistoryResponse | null>(null);
  const [news, setNews] = useState<NewsResponse | null>(null);
  const [isSimulated, setIsSimulated] = useState(
    settings.dataSourceMode === "mock"
  );

  const [sentiment, setSentiment] = useState<SentimentAnalysisResponse | null>(null);
  const [risk, setRisk] = useState<RiskAnalysisResponse | null>(null);
  const [aiTab, setAiTab] = useState<"sentiment" | "risk">("sentiment");
  const [chartMode, setChartMode] = useState<TVChartMode>("candles");
  const [showVolume, setShowVolume] = useState(true);
  const [showSma20, setShowSma20] = useState(true);
  const [showSma50, setShowSma50] = useState(true);
  const [showRsi, setShowRsi] = useState(true);

  const [loading, setLoading] = useState(true);
  const [loadingAi, setLoadingAi] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<
    { symbol: string; name: string; exchange: string }[]
  >([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSearchInput(activeSymbol);
  }, [activeSymbol]);

  const loadResearch = useCallback(async () => {
    setLoading(true);
    setError(null);
    setSentiment(null);
    setRisk(null);
    try {
      const bundle = await marketApi.fetchStockBundle(
        activeSymbol,
        period,
        settings.dataSourceMode
      );
      setStock(bundle.stock);
      setHistory(bundle.history);
      setNews(bundle.news);
      setIsSimulated(bundle.isSimulated);
    } catch (err) {
      setStock(null);
      setHistory(null);
      setError(err instanceof Error ? err.message : "Failed to load ticker");
    } finally {
      setLoading(false);
    }
  }, [activeSymbol, period, settings.dataSourceMode]);

  useEffect(() => {
    loadResearch();
  }, [loadResearch]);

  const handleRunAi = async () => {
    if (!stock) return;
    setLoadingAi(true);
    try {
      const res = await marketApi.fetchAiAnalysis(
        stock.ticker,
        settings.dataSourceMode
      );
      setSentiment(res.sentiment);
      setRisk(res.risk);
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI analysis failed");
    } finally {
      setLoadingAi(false);
    }
  };

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    const clean = searchInput.trim();
    if (!clean) return;

    // If user typed a company name or spaces, query stock search endpoint first
    if (clean.includes(" ") || clean.length > 6) {
      setSearching(true);
      try {
        const hits = await marketApi.searchStocks(clean, settings.dataSourceMode);
        setSearchResults(hits);
        if (hits.length === 1) {
          setSearchResults([]);
          navigate(`/research/${encodeURIComponent(hits[0].symbol)}`);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Stock search failed");
      } finally {
        setSearching(false);
      }
      return;
    }

    setSearchResults([]);
    navigate(`/research/${encodeURIComponent(clean.toUpperCase())}`);
  };

  const handleFindMatches = async () => {
    const clean = searchInput.trim();
    if (!clean) return;
    setSearching(true);
    try {
      const hits = await marketApi.searchStocks(clean, settings.dataSourceMode);
      setSearchResults(hits);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Stock search failed");
    } finally {
      setSearching(false);
    }
  };

  const points = history?.points ?? [];

  const rangePositionPct =
    stock?.week_52_low && stock?.week_52_high && stock.week_52_high > stock.week_52_low
      ? Math.min(
          100,
          Math.max(
            0,
            ((stock.current_price - stock.week_52_low) /
              (stock.week_52_high - stock.week_52_low)) *
              100
          )
        )
      : 50;

  return (
    <div className="space-y-5">
      {/* Search Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
            Stock Research Workbench
          </h1>
          <p className="text-xs text-slate-400">
            Fundamental profile, price chart, multi-horizon performance & AI diagnostics
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border border-[#2A2E39] bg-[#1E222D] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => updateSettings({ dataSourceMode: "mock" })}
              className={`rounded px-2.5 py-1 font-semibold transition ${
                settings.dataSourceMode === "mock"
                  ? "bg-amber-500/20 text-amber-300"
                  : "text-[#787B86] hover:text-white"
              }`}
            >
              Demo
            </button>
            <button
              type="button"
              onClick={() => updateSettings({ dataSourceMode: "api" })}
              className={`rounded px-2.5 py-1 font-semibold transition ${
                settings.dataSourceMode === "api"
                  ? "bg-[#2962FF] text-white"
                  : "text-[#787B86] hover:text-white"
              }`}
            >
              Live NSE
            </button>
          </div>
          <DataModeBadge mode={settings.dataSourceMode} isSimulated={isSimulated} />
        </div>
      </div>

      {/* Stock Search & Quick Ticker Switcher */}
      <Panel className="p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <form onSubmit={handleSearch} className="flex w-full max-w-md items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value.toUpperCase())}
                placeholder="Enter NSE/BSE ticker or name (TCS.NS, Reliance...)"
                className="w-full rounded-lg border border-slate-800 bg-surface-950 py-2 pl-9 pr-3 font-mono text-xs text-white placeholder-slate-500 focus:border-emerald-500/70 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              Load Symbol
            </button>
            <button
              type="button"
              onClick={handleFindMatches}
              disabled={searching}
              className="rounded-lg border border-slate-700 bg-surface-800 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-surface-700 disabled:opacity-50"
            >
              {searching ? "..." : "Find"}
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_SYMBOLS.map((sym) => (
              <button
                key={sym}
                type="button"
                onClick={() => navigate(`/research/${sym}`)}
                className={`rounded-md px-2.5 py-1 font-mono text-xs font-semibold transition ${
                  sym === activeSymbol
                    ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                    : "bg-surface-800 text-slate-400 hover:bg-surface-700 hover:text-white"
                }`}
              >
                {sym}
              </button>
            ))}
          </div>
        </div>

        {searchResults.length > 0 && (
          <div className="mt-3 border-t border-slate-800/80 pt-3">
            <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              <span>Search Results ({searchResults.length})</span>
              <button
                type="button"
                onClick={() => setSearchResults([])}
                className="text-slate-500 hover:text-slate-300"
              >
                Dismiss
              </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {searchResults.map((hit) => (
                <button
                  key={hit.symbol}
                  type="button"
                  onClick={() => {
                    setSearchResults([]);
                    navigate(`/research/${encodeURIComponent(hit.symbol)}`);
                  }}
                  className="rounded-lg border border-slate-800 bg-surface-950/70 px-3 py-2 text-left transition hover:border-emerald-500/40 hover:bg-surface-850"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-emerald-300">
                      {hit.symbol}
                    </span>
                    <span className="text-[10px] text-slate-500">{hit.exchange}</span>
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-slate-300">
                    {hit.name}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </Panel>

      {error && <ErrorBanner message={error} onRetry={loadResearch} />}

      {loading ? (
        <LoadingState message={`Loading research workspace for ${activeSymbol}...`} />
      ) : !stock ? (
        <EmptyState
          title={`No equity profile loaded for "${activeSymbol}"`}
          description="Select one of the NSE symbols above or switch to Live Backend API in Settings to query NSE/BSE tickers via yfinance."
          actionLabel="Load RELIANCE.NS"
          onAction={() => navigate("/research/RELIANCE.NS")}
        />
      ) : (
        <div className="space-y-5">
          {/* Company Info & Quote Banner */}
          <Panel className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-2xl">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold text-white">
                    {stock.company_name}
                  </h2>
                  <span className="rounded-md bg-surface-800 px-2 py-0.5 font-mono text-xs font-bold text-emerald-300">
                    {stock.ticker}
                  </span>
                  <span className="rounded-md border border-slate-800 px-2 py-0.5 text-[11px] text-slate-400">
                    {stock.exchange} • {stock.sector}
                  </span>
                  {stock.price_status && (
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                        stock.price_status === "real_time"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : stock.price_status === "delayed"
                          ? "bg-amber-500/15 text-amber-300"
                          : "bg-slate-800 text-slate-300"
                      }`}
                    >
                      {stock.price_status.replace("_", " ")}
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">
                  {stock.summary}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <div className="text-right">
                  <div className="num font-mono text-2xl font-bold text-white">
                    {formatMoney(stock.current_price, settings.currency)}
                  </div>
                  <div className="mt-1">
                    <PriceDeltaBadge
                      changePercent={stock.change_percent}
                      changeValue={stock.change}
                      currencyPrefix={settings.currency === "INR" ? "₹" : "$"}
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => toggleWatchlist(stock.ticker, stock.company_name)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                      isInWatchlist(stock.ticker)
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                        : "border-slate-700 bg-surface-800 text-slate-200 hover:bg-surface-700"
                    }`}
                  >
                    {isInWatchlist(stock.ticker) ? (
                      <>
                        <BookmarkCheck className="h-3.5 w-3.5" />
                        Watchlisted
                      </>
                    ) : (
                      <>
                        <Bookmark className="h-3.5 w-3.5" />
                        Watchlist
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`/assistant?ticker=${stock.ticker}`)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-surface-850 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/40 hover:text-emerald-300"
                  >
                    <Bot className="h-3.5 w-3.5" />
                    Ask AI
                  </button>
                </div>
              </div>
            </div>

            {/* 52-Week Range Slider */}
            {stock.week_52_low && stock.week_52_high && (
              <div className="mt-4 rounded-lg border border-slate-800/70 bg-surface-950/60 p-3">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>
                    52W Low:{" "}
                    <strong className="font-mono text-slate-200">
                      {formatMoney(stock.week_52_low, settings.currency)}
                    </strong>
                  </span>
                  <span className="text-[10px] uppercase tracking-wider text-slate-500">
                    52-Week Price Positioning
                  </span>
                  <span>
                    52W High:{" "}
                    <strong className="font-mono text-slate-200">
                      {formatMoney(stock.week_52_high, settings.currency)}
                    </strong>
                  </span>
                </div>
                <div className="relative mt-2 h-1.5 rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-emerald-500/70"
                    style={{ width: `${rangePositionPct}%` }}
                  />
                  <div
                    className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface-950 bg-white"
                    style={{ left: `${rangePositionPct}%` }}
                  />
                </div>
              </div>
            )}
          </Panel>

          {/* TradingView Superchart Canvas + Right Watchlist & Returns Dock */}
          <div className="grid gap-4 lg:grid-cols-12">
            <Panel className="overflow-hidden lg:col-span-9">
              {/* TradingView Chart Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A2E39] bg-[#1E222D] px-3 py-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="flex items-center gap-0.5 rounded bg-[#131722] p-0.5">
                    {(
                      [
                        { id: "candles", label: "Candles" },
                        { id: "area", label: "Area" },
                        { id: "line", label: "Line" },
                      ] as { id: TVChartMode; label: string }[]
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setChartMode(m.id)}
                        className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold transition ${
                          chartMode === m.id
                            ? "bg-[#2962FF] text-white"
                            : "text-[#787B86] hover:text-white"
                        }`}
                      >
                        {m.id === "candles" && <CandlestickChart className="h-3 w-3" />}
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <span className="mx-1 hidden h-4 w-px bg-[#2A2E39] sm:inline-block" />

                  <button
                    type="button"
                    onClick={() => setShowVolume((v) => !v)}
                    className={`rounded border px-2 py-1 font-mono text-[10px] font-semibold transition ${
                      showVolume
                        ? "border-[#089981]/50 bg-[#089981]/15 text-[#089981]"
                        : "border-[#2A2E39] bg-[#131722] text-[#787B86]"
                    }`}
                  >
                    Vol
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSma20((v) => !v)}
                    className={`rounded border px-2 py-1 font-mono text-[10px] font-semibold transition ${
                      showSma20
                        ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                        : "border-[#2A2E39] bg-[#131722] text-[#787B86]"
                    }`}
                  >
                    SMA 20
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSma50((v) => !v)}
                    className={`rounded border px-2 py-1 font-mono text-[10px] font-semibold transition ${
                      showSma50
                        ? "border-cyan-500/40 bg-cyan-500/15 text-cyan-300"
                        : "border-[#2A2E39] bg-[#131722] text-[#787B86]"
                    }`}
                  >
                    SMA 50
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRsi((v) => !v)}
                    className={`rounded border px-2 py-1 font-mono text-[10px] font-semibold transition ${
                      showRsi
                        ? "border-purple-500/40 bg-purple-500/15 text-purple-300"
                        : "border-[#2A2E39] bg-[#131722] text-[#787B86]"
                    }`}
                  >
                    RSI 14
                  </button>
                </div>

                <div className="flex items-center gap-0.5 rounded bg-[#131722] p-0.5">
                  {TIMEFRAMES.map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => setPeriod(tf)}
                      className={`rounded px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                        period === tf
                          ? "bg-[#2962FF] text-white"
                          : "text-[#787B86] hover:text-white"
                      }`}
                    >
                      {tf}
                    </button>
                  ))}
                </div>
              </div>

              <TradingViewChart
                symbol={stock.ticker}
                points={points}
                currency={settings.currency}
                chartMode={chartMode}
                showVolume={showVolume}
                showSma20={showSma20}
                showSma50={showSma50}
                showRsi={showRsi}
              />
            </Panel>

            {/* Right TradingView Watchlist & Trailing Returns Dock */}
            <div className="space-y-4 lg:col-span-3">
              <Panel>
                <PanelHeader
                  title="Watchlist"
                  subtitle="Click to load chart"
                />
                <div className="max-h-60 divide-y divide-[#2A2E39] overflow-y-auto">
                  {(watchlist.length > 0
                    ? watchlist.map((w) => ({
                        ticker: w.ticker,
                        name: w.company_name,
                      }))
                    : QUICK_SYMBOLS.map((s) => ({
                        ticker: s,
                        name: MOCK_STOCKS[s]?.company_name ?? s,
                      }))
                  ).map((item) => {
                    const ref = MOCK_STOCKS[item.ticker];
                    const active = item.ticker === stock.ticker;
                    return (
                      <button
                        key={item.ticker}
                        type="button"
                        onClick={() => navigate(`/research/${item.ticker}`)}
                        className={`flex w-full items-center justify-between px-3 py-2 text-left transition ${
                          active
                            ? "bg-[#2962FF]/15"
                            : "hover:bg-[#2A2E39]/60"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-mono text-xs font-bold text-[#D1D4DC]">
                            {item.ticker}
                          </div>
                          <div className="truncate text-[10px] text-[#787B86]">
                            {item.name}
                          </div>
                        </div>
                        {ref && (
                          <div className="ml-2 text-right font-mono">
                            <div className="text-xs text-[#D1D4DC]">
                              {formatMoney(ref.current_price, settings.currency)}
                            </div>
                            <div
                              className={`text-[10px] font-semibold ${
                                ref.change_percent >= 0
                                  ? "text-[#089981]"
                                  : "text-[#F23645]"
                              }`}
                            >
                              {ref.change_percent >= 0 ? "+" : ""}
                              {ref.change_percent.toFixed(2)}%
                            </div>
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </Panel>

              <Panel>
                <PanelHeader
                  title="Performance"
                  subtitle="Trailing returns"
                />
                <div className="grid grid-cols-2 gap-2 p-3">
                  {stock.performance.map((perf) => (
                    <StatTile
                      key={perf.label}
                      label={perf.label}
                      value={formatPct(perf.returnPct)}
                      tone={perf.returnPct >= 0 ? "positive" : "negative"}
                    />
                  ))}
                </div>
              </Panel>
            </div>
          </div>

          {/* Key Financial Metrics */}
          <Panel>
            <PanelHeader
              title="Key Financial Metrics"
              subtitle="Valuation, profitability, and liquidity ratios"
            />
            <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-5">
              <StatTile
                label="Market Cap"
                value={formatMoney(stock.market_cap, settings.currency, true)}
              />
              <StatTile
                label="Trailing P/E"
                value={stock.pe_ratio !== null ? `${stock.pe_ratio}x` : "N/A"}
              />
              <StatTile
                label="EPS (TTM)"
                value={formatMoney(stock.eps, settings.currency)}
              />
              <StatTile
                label="Profit Margin"
                value={`${stock.profit_margin_pct}%`}
              />
              <StatTile label="Return on Equity" value={`${stock.roe_pct}%`} />
              <StatTile
                label="Revenue Growth"
                value={formatPct(stock.revenue_growth_pct)}
                tone={stock.revenue_growth_pct >= 0 ? "positive" : "negative"}
              />
              <StatTile
                label="Dividend Yield"
                value={`${stock.dividend_yield_pct}%`}
              />
              <StatTile
                label="Beta (5Y)"
                value={stock.beta !== null ? stock.beta.toString() : "N/A"}
              />
              <StatTile label="Volume" value={formatVolume(stock.volume)} />
              <StatTile label="Avg Volume" value={formatVolume(stock.avg_volume)} />
              <StatTile
                label="SMA (20D)"
                value={
                  stock.indicators?.sma_20 != null
                    ? formatMoney(stock.indicators.sma_20, settings.currency)
                    : "N/A"
                }
              />
              <StatTile
                label="SMA (50D)"
                value={
                  stock.indicators?.sma_50 != null
                    ? formatMoney(stock.indicators.sma_50, settings.currency)
                    : "N/A"
                }
              />
              <StatTile
                label="RSI (14D)"
                value={
                  stock.indicators?.rsi_14 != null
                    ? stock.indicators.rsi_14.toFixed(2)
                    : "N/A"
                }
                tone={
                  stock.indicators?.rsi_14 != null
                    ? stock.indicators.rsi_14 >= 70
                      ? "negative"
                      : stock.indicators.rsi_14 <= 30
                      ? "positive"
                      : "neutral"
                    : "neutral"
                }
              />
            </div>
          </Panel>

          {/* AI Analysis Panel */}
          <Panel>
            <PanelHeader
              title="AI Equity Intelligence Panel"
              subtitle="Structured sentiment drivers, quantitative volatility, and risk pillars"
              icon={<BrainCircuit className="h-4 w-4 text-emerald-400" />}
              action={
                <div className="flex items-center gap-2">
                  <div className="flex rounded-lg bg-surface-950 p-0.5">
                    <button
                      type="button"
                      onClick={() => setAiTab("sentiment")}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                        aiTab === "sentiment"
                          ? "bg-surface-800 text-white"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      Sentiment
                    </button>
                    <button
                      type="button"
                      onClick={() => setAiTab("risk")}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                        aiTab === "risk"
                          ? "bg-surface-800 text-white"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      Risk Analysis
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleRunAi}
                    disabled={loadingAi}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
                  >
                    {loadingAi ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Running...
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5" />
                        {sentiment ? "Refresh AI" : "Run AI Analysis"}
                      </>
                    )}
                  </button>
                </div>
              }
            />

            <div className="p-4">
              {!sentiment || !risk ? (
                <EmptyState
                  title="AI Research Report Ready to Generate"
                  description={`Click "Run AI Analysis" to evaluate ${stock.ticker}'s news sentiment, bullish/bearish drivers, and 4-pillar risk breakdown.`}
                  actionLabel="Generate AI Report"
                  onAction={handleRunAi}
                />
              ) : aiTab === "sentiment" ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-surface-950/70 p-4">
                    <div className="max-w-2xl">
                      <div className="flex items-center gap-2">
                        <SentimentBadge sentiment={sentiment.overall_sentiment} />
                        <span className="text-xs text-slate-400">
                          Confidence:{" "}
                          <strong className="text-slate-200">{sentiment.confidence}</strong>
                        </span>
                        <span className="rounded bg-surface-800 px-1.5 py-0.5 text-[10px] uppercase text-amber-300">
                          mode: {sentiment.mode}
                        </span>
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-slate-300">
                        {sentiment.executive_summary}
                      </p>
                    </div>
                    <div className="min-w-[130px] text-right">
                      <div className="text-[10px] uppercase text-slate-400">
                        Sentiment Index
                      </div>
                      <div className="num font-mono text-2xl font-bold text-white">
                        {sentiment.sentiment_score}/100
                      </div>
                    </div>
                  </div>

                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                        Bullish Catalysts
                      </h3>
                      <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
                        {sentiment.bullish_drivers.map((b, i) => (
                          <li key={i} className="flex gap-2">
                            <span className="text-emerald-400">•</span>
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-3.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-rose-300">
                        Bearish Risks
                      </h3>
                      <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
                        {sentiment.bearish_drivers.map((b, i) => (
                          <li key={i} className="flex gap-2">
                            <span className="text-rose-400">•</span>
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-surface-950/70 p-4">
                    <div className="max-w-2xl">
                      <div className="flex items-center gap-2">
                        <ShieldAlert className="h-4 w-4 text-amber-400" />
                        <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-300">
                          {risk.overall_risk_level} Risk
                        </span>
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-slate-300">
                        {risk.summary}
                      </p>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] uppercase text-slate-400">
                        Risk Score
                      </div>
                      <div className="num font-mono text-2xl font-bold text-white">
                        {risk.risk_score}/100
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <StatTile
                      label="1Y Volatility"
                      value={`${risk.quantitative_metrics.annualized_volatility_pct}%`}
                    />
                    <StatTile
                      label="Max Drawdown"
                      value={`-${risk.quantitative_metrics.max_drawdown_pct}%`}
                      tone="negative"
                    />
                    <StatTile
                      label="1Y Return"
                      value={formatPct(risk.quantitative_metrics.period_return_pct)}
                      tone={
                        risk.quantitative_metrics.period_return_pct >= 0
                          ? "positive"
                          : "negative"
                      }
                    />
                    <StatTile
                      label="Beta"
                      value={
                        risk.quantitative_metrics.beta !== null
                          ? risk.quantitative_metrics.beta.toString()
                          : "N/A"
                      }
                    />
                  </div>

                  <div className="grid gap-3 md:grid-cols-2">
                    {risk.risk_pillars.map((pillar, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-slate-800 bg-surface-950/60 p-3.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-white">
                            {pillar.category}
                          </span>
                          <span className="rounded bg-surface-800 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                            {pillar.severity}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-slate-400">
                          {pillar.explanation}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {news && news.articles.length > 0 && (
                <div className="mt-4 border-t border-slate-800/80 pt-4">
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Associated Headlines ({news.articles.length})
                  </div>
                  <div className="grid gap-2 md:grid-cols-2">
                    {news.articles.slice(0, 4).map((a, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-slate-800/70 bg-surface-950/50 p-3"
                      >
                        <div className="text-xs font-medium text-slate-200">
                          {a.title}
                        </div>
                        <div className="mt-1 text-[10px] text-slate-500">
                          {a.source} • {new Date(a.published_at).toLocaleDateString()}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}
