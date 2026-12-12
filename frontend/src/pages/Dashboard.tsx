import { FormEvent, useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  BrainCircuit,
  Loader2,
  Newspaper,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import {
  DataModeBadge,
  EmptyState,
  ErrorBanner,
  Panel,
  PanelHeader,
  PriceDeltaBadge,
  SentimentBadge,
  Sparkline,
} from "../components/ui/TerminalPrimitives";
import { useApp } from "../context/AppContext";
import {
  MOCK_INDICES,
  MOCK_NEWS,
  MOCK_STOCKS,
} from "../data/mockMarketData";
import { marketApi } from "../services/api";
import type { MarketIndex } from "../types/market";
import { formatMoney, formatVolume } from "../utils/format";

const AI_MARKET_BRIEF_VARIANTS = [
  {
    regime: "Bullish Indian Breadth",
    summary:
      "Simulated Indian Market Brief: NIFTY 50 and BSE SENSEX are supported by steady private-sector banking credit growth and resilient domestic mutual fund SIP inflows, while IT majors track global client tech spend.",
    drivers: [
      "NIFTY Bank & PSU lenders leading index gains on healthy deposit mobilization.",
      "INDIA VIX (14.52) signals controlled near-term NSE hedging volatility.",
      "DII inflows continue absorbing foreign institutional selling pressure.",
    ],
  },
  {
    regime: "Sectoral Rotation (NSE)",
    summary:
      "Simulated Indian Market Brief: Domestic institutional flows favor large-cap financials and conglomerate digital plays while traders monitor RBI liquidity stance and upcoming quarterly IT deal pipelines.",
    drivers: [
      "Banking & Telecom segments showing relative strength over NIFTY IT.",
      "SEBI derivatives margin norms stabilizing intraday index volatility.",
      "Watch RBI policy commentary and INR/USD moves for near-term catalysts.",
    ],
  },
];

export function Dashboard() {
  const { settings, watchlist, isInWatchlist, toggleWatchlist, removeWatchlist } =
    useApp();
  const navigate = useNavigate();

  const [newWatchTicker, setNewWatchTicker] = useState("");
  const [briefIndex, setBriefIndex] = useState(0);
  const [refreshingBrief, setRefreshingBrief] = useState(false);
  const [indices, setIndices] = useState<MarketIndex[]>(MOCK_INDICES);
  const [isSimulated, setIsSimulated] = useState(settings.dataSourceMode === "mock");
  const [apiError, setApiError] = useState<string | null>(null);

  const loadMarketIndices = useCallback(async () => {
    setApiError(null);
    try {
      const res = await marketApi.fetchMarketOverview(settings.dataSourceMode);
      setIndices(res.indices);
      setIsSimulated(res.isSimulated);
    } catch (err) {
      setIsSimulated(settings.dataSourceMode === "mock");
      setApiError(
        err instanceof Error ? err.message : "Unable to load live market overview."
      );
    }
  }, [settings.dataSourceMode]);

  useEffect(() => {
    loadMarketIndices();
  }, [loadMarketIndices]);

  const stockList = Object.values(MOCK_STOCKS);
  const currentBrief = AI_MARKET_BRIEF_VARIANTS[briefIndex];

  const handleAddWatchlist = (e: FormEvent) => {
    e.preventDefault();
    const clean = newWatchTicker.trim().toUpperCase();
    if (!clean) return;
    if (!isInWatchlist(clean)) {
      toggleWatchlist(clean, MOCK_STOCKS[clean]?.company_name);
    }
    setNewWatchTicker("");
  };

  const handleRefreshBrief = () => {
    setRefreshingBrief(true);
    setTimeout(() => {
      setBriefIndex((prev) => (prev + 1) % AI_MARKET_BRIEF_VARIANTS.length);
      setRefreshingBrief(false);
    }, 400);
  };

  return (
    <div className="space-y-5">
      {/* Page Title Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
            Market Overview Terminal
          </h1>
          <p className="text-xs text-slate-400">
            NSE/BSE benchmark indices, tracked Indian equities, AI market brief, and watchlist
          </p>
        </div>
        <DataModeBadge mode={settings.dataSourceMode} isSimulated={isSimulated} />
      </div>

      {apiError && <ErrorBanner message={apiError} onRetry={loadMarketIndices} />}

      {/* 1. Market Index Overview */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {indices.map((idx) => {
          const pos = idx.changePercent >= 0;
          return (
            <Panel key={idx.symbol} className="p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    {idx.region}
                  </div>
                  <div className="mt-0.5 text-xs font-bold text-slate-100">
                    {idx.name}
                  </div>
                </div>
                <Sparkline values={idx.sparkline} positive={pos} />
              </div>
              <div className="mt-3 flex items-baseline justify-between gap-2">
                <span className="num font-mono text-base font-bold text-white">
                  {idx.value.toLocaleString()}
                </span>
                <PriceDeltaBadge changePercent={idx.changePercent} />
              </div>
            </Panel>
          );
        })}
      </section>

      {/* Main Grid: Stock Price Cards + AI Summary & Watchlist */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left 8 Columns */}
        <div className="space-y-5 lg:col-span-8">
          {/* 2. Stock Price Cards */}
          <Panel>
            <PanelHeader
              title="Tracked Equities Snapshot"
              subtitle="Click any card to open full Stock Research terminal (Simulated quotes)"
              action={
                <Link
                  to="/research"
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300"
                >
                  Open Research
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              }
            />
            <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
              {stockList.map((stock) => {
                const pos = stock.change_percent >= 0;
                const saved = isInWatchlist(stock.ticker);
                return (
                  <div
                    key={stock.ticker}
                    className="group relative flex flex-col justify-between rounded-xl border border-slate-800/80 bg-surface-950/75 p-3.5 transition hover:border-slate-700 hover:bg-surface-850"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => navigate(`/research/${stock.ticker}`)}
                        className="text-left"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-bold text-white group-hover:text-emerald-300">
                            {stock.ticker}
                          </span>
                          <span className="rounded bg-surface-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                            {stock.exchange}
                          </span>
                        </div>
                        <div className="mt-0.5 line-clamp-1 text-[11px] text-slate-400">
                          {stock.company_name}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          toggleWatchlist(stock.ticker, stock.company_name)
                        }
                        title={saved ? "Remove from watchlist" : "Add to watchlist"}
                        className={`rounded-md p-1 transition ${
                          saved
                            ? "text-emerald-400 hover:bg-surface-800"
                            : "text-slate-500 hover:bg-surface-800 hover:text-slate-200"
                        }`}
                      >
                        {saved ? (
                          <BookmarkCheck className="h-4 w-4" />
                        ) : (
                          <Bookmark className="h-4 w-4" />
                        )}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => navigate(`/research/${stock.ticker}`)}
                      className="mt-3 flex items-end justify-between gap-2 text-left"
                    >
                      <div>
                        <div className="num font-mono text-lg font-bold text-white">
                          {formatMoney(stock.current_price, settings.currency)}
                        </div>
                        <div className="mt-1">
                          <PriceDeltaBadge changePercent={stock.change_percent} />
                        </div>
                      </div>
                      <Sparkline values={stock.sparkline} positive={pos} />
                    </button>

                    <div className="mt-3 flex items-center justify-between border-t border-slate-800/70 pt-2 text-[10px] text-slate-500">
                      <span>
                        MCap:{" "}
                        <strong className="font-mono text-slate-300">
                          {formatMoney(stock.market_cap, settings.currency, true)}
                        </strong>
                      </span>
                      <span>
                        Vol:{" "}
                        <strong className="font-mono text-slate-300">
                          {formatVolume(stock.volume)}
                        </strong>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </Panel>

          {/* 3. Recent Financial News */}
          <Panel>
            <PanelHeader
              title="Recent Financial News"
              subtitle="Simulated market headlines with AI sentiment classification"
              icon={<Newspaper className="h-4 w-4" />}
              action={
                <Link
                  to="/news"
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300"
                >
                  All News Intelligence
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              }
            />
            <div className="divide-y divide-slate-800/70">
              {MOCK_NEWS.slice(0, 4).map((article) => (
                <div
                  key={article.id}
                  className="flex flex-col justify-between gap-2 px-4 py-3 transition hover:bg-surface-850/60 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => navigate(`/research/${article.ticker}`)}
                        className="rounded bg-surface-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/20"
                      >
                        {article.ticker}
                      </button>
                      <span className="text-[10px] text-slate-500">
                        {article.category} • {article.source}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-medium text-slate-100">
                      {article.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {article.ai_impact_summary}
                    </p>
                  </div>
                  <div className="shrink-0 self-start sm:self-center">
                    <SentimentBadge sentiment={article.sentiment} />
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>

        {/* Right 4 Columns: AI Market Summary & Watchlist */}
        <div className="space-y-5 lg:col-span-4">
          {/* 4. AI Market Summary */}
          <Panel>
            <PanelHeader
              title="AI Market Summary"
              subtitle="Structured macro synthesis"
              icon={<BrainCircuit className="h-4 w-4 text-emerald-400" />}
              action={
                <button
                  type="button"
                  onClick={handleRefreshBrief}
                  disabled={refreshingBrief}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-surface-800 px-2 py-1 text-[11px] font-medium text-slate-200 transition hover:border-slate-600 hover:bg-surface-700 disabled:opacity-60"
                >
                  {refreshingBrief ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3 w-3" />
                  )}
                  Regenerate
                </button>
              }
            />
            <div className="space-y-3 p-4">
              <div className="flex items-center justify-between">
                <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300 ring-1 ring-emerald-500/30">
                  {currentBrief.regime}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-amber-300">
                  Simulated Brief
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-300">
                {currentBrief.summary}
              </p>
              <ul className="space-y-1.5 border-t border-slate-800/70 pt-3 text-xs text-slate-400">
                {currentBrief.drivers.map((d, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="text-emerald-400">▸</span>
                    <span>{d}</span>
                  </li>
                ))}
              </ul>
              <Link
                to="/assistant"
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500/15 py-2 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/30 transition hover:bg-emerald-500/25"
              >
                Ask AI Assistant About Market
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </Panel>

          {/* 5. Watchlist */}
          <Panel>
            <PanelHeader
              title="Watchlist"
              subtitle={`${watchlist.length} monitored symbols`}
              icon={<Bookmark className="h-4 w-4 text-emerald-400" />}
            />
            <div className="p-4">
              <form onSubmit={handleAddWatchlist} className="mb-3 flex gap-2">
                <input
                  type="text"
                  value={newWatchTicker}
                  onChange={(e) => setNewWatchTicker(e.target.value.toUpperCase())}
                  placeholder="Add NSE symbol (e.g. INFY.NS)"
                  className="flex-1 rounded-lg border border-slate-800 bg-surface-950 px-3 py-1.5 font-mono text-xs text-white placeholder-slate-500 focus:border-emerald-500/70 focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </form>

              {watchlist.length === 0 ? (
                <EmptyState
                  title="Watchlist is empty"
                  description="Add a stock ticker above to monitor prices and jump quickly to research."
                />
              ) : (
                <div className="space-y-2">
                  {watchlist.map((item) => {
                    const mockQuote = MOCK_STOCKS[item.ticker];
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-surface-950/70 px-3 py-2 transition hover:border-slate-700"
                      >
                        <button
                          type="button"
                          onClick={() => navigate(`/research/${item.ticker}`)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-white">
                              {item.ticker}
                            </span>
                            {mockQuote && (
                              <span
                                className={`num font-mono text-[11px] font-semibold ${
                                  mockQuote.change_percent >= 0
                                    ? "text-emerald-400"
                                    : "text-rose-400"
                                }`}
                              >
                                {mockQuote.change_percent >= 0 ? "+" : ""}
                                {mockQuote.change_percent.toFixed(2)}%
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[11px] text-slate-400">
                            {item.company_name}
                          </div>
                        </button>

                        <div className="flex items-center gap-2">
                          {mockQuote && (
                            <span className="num font-mono text-xs font-semibold text-slate-200">
                              {formatMoney(mockQuote.current_price, settings.currency)}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => removeWatchlist(item.ticker)}
                            title={`Remove ${item.ticker}`}
                            className="rounded p-1 text-slate-500 hover:bg-surface-800 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
