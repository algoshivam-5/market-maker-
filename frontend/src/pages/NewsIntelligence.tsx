import { FormEvent, useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Newspaper,
  Search,
  User,
} from "lucide-react";
import {
  DataModeBadge,
  EmptyState,
  ErrorBanner,
  LoadingState,
  Panel,
} from "../components/ui/TerminalPrimitives";
import { useApp } from "../context/AppContext";
import { marketApi } from "../services/api";
import type { NewsArticle, NewsCategory } from "../types/market";

const CATEGORIES: NewsCategory[] = [
  "All",
  "Earnings",
  "Company announcements",
  "Market trends",
  "Technology",
  "Regulations",
  "Economic events",
];

const QUICK_TICKERS = [
  "",
  "RELIANCE.NS",
  "TCS.NS",
  "HDFCBANK.NS",
  "INFY.NS",
  "ICICIBANK.NS",
  "SBIN.NS",
];

export function NewsIntelligence() {
  const { settings } = useApp();
  const navigate = useNavigate();

  const [symbolInput, setSymbolInput] = useState("");
  const [activeSymbol, setActiveSymbol] = useState("");
  const [keyword, setKeyword] = useState("");
  const [category, setCategory] = useState<NewsCategory>("All");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(1);

  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [provider, setProvider] = useState<"newsapi" | "yfinance" | "mock">("mock");
  const [isSimulated, setIsSimulated] = useState(settings.dataSourceMode === "mock");
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrev, setHasPrev] = useState(false);
  const [cached, setCached] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadFeed = useCallback(async () => {
    if (fromDate && toDate && fromDate > toDate) {
      setError("'From' date cannot be later than 'To' date.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await marketApi.fetchNewsFeed({
        mode: settings.dataSourceMode,
        symbol: activeSymbol || undefined,
        category,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        page,
        pageSize: 6,
      });
      setArticles(res.articles);
      setProvider(res.provider);
      setIsSimulated(res.isSimulated);
      setTotalCount(res.totalCount);
      setTotalPages(res.totalPages);
      setHasNext(res.hasNext);
      setHasPrev(res.hasPrev);
      setCached(res.cached);
    } catch (err) {
      setArticles([]);
      setError(err instanceof Error ? err.message : "Failed to load news feed.");
    } finally {
      setLoading(false);
    }
  }, [
    settings.dataSourceMode,
    activeSymbol,
    category,
    fromDate,
    toDate,
    page,
  ]);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  const handleSymbolSubmit = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    setActiveSymbol(symbolInput.trim().toUpperCase());
  };

  const resetFilters = () => {
    setSymbolInput("");
    setActiveSymbol("");
    setKeyword("");
    setCategory("All");
    setFromDate("");
    setToDate("");
    setPage(1);
  };

  const visibleArticles = keyword.trim()
    ? articles.filter((a) => {
        const q = keyword.trim().toLowerCase();
        return (
          a.title.toLowerCase().includes(q) ||
          a.description.toLowerCase().includes(q) ||
          a.source.toLowerCase().includes(q)
        );
      })
    : articles;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
            News Intelligence Feed
          </h1>
          <p className="text-xs text-slate-400">
            Categorized, deduplicated financial headlines with source attribution & date filters
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-md border border-slate-800 bg-surface-900 px-2.5 py-1 font-mono text-[11px] text-slate-400">
            Provider: <strong className="text-slate-200">{provider}</strong>
            {cached && " (cached)"}
          </span>
          <DataModeBadge mode={settings.dataSourceMode} isSimulated={isSimulated} />
        </div>
      </div>

      {/* Filter & Search Bar */}
      <Panel className="space-y-3 p-4">
        <div className="grid gap-3 lg:grid-cols-12">
          <form
            onSubmit={handleSymbolSubmit}
            className="flex items-center gap-2 lg:col-span-4"
          >
            <input
              type="text"
              value={symbolInput}
              onChange={(e) => setSymbolInput(e.target.value.toUpperCase())}
              placeholder="NSE ticker (blank = India Market)"
              className="flex-1 rounded-lg border border-slate-800 bg-surface-950 px-3 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-emerald-500/70 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              Fetch
            </button>
          </form>

          <div className="relative lg:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Filter visible headlines by keyword..."
              className="w-full rounded-lg border border-slate-800 bg-surface-950 py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-emerald-500/70 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2 lg:col-span-4">
            <div className="relative flex-1">
              <Calendar className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setPage(1);
                  setFromDate(e.target.value);
                }}
                aria-label="From date"
                className="w-full rounded-lg border border-slate-800 bg-surface-950 py-1.5 pl-8 pr-2 text-xs text-slate-200 focus:border-emerald-500/70 focus:outline-none"
              />
            </div>
            <span className="text-xs text-slate-500">to</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setPage(1);
                setToDate(e.target.value);
              }}
              aria-label="To date"
              className="flex-1 rounded-lg border border-slate-800 bg-surface-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-emerald-500/70 focus:outline-none"
            />
          </div>
        </div>

        {/* Quick Ticker Switcher */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-800/70 pt-3">
          <span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Scope:
          </span>
          {QUICK_TICKERS.map((sym) => {
            const label = sym || "All India Market";
            const active = activeSymbol === sym;
            return (
              <button
                key={label}
                type="button"
                onClick={() => {
                  setSymbolInput(sym);
                  setActiveSymbol(sym);
                  setPage(1);
                }}
                className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-medium transition ${
                  active
                    ? "bg-emerald-500 text-slate-950 font-semibold"
                    : "bg-surface-800 text-slate-300 hover:bg-surface-700"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* 6 Categories */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-800/70 pt-3">
          <span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Category:
          </span>
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => {
                setCategory(cat);
                setPage(1);
              }}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                category === cat
                  ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                  : "bg-surface-950 text-slate-400 hover:bg-surface-800 hover:text-slate-200"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </Panel>

      {error && <ErrorBanner message={error} onRetry={loadFeed} />}

      {loading ? (
        <LoadingState message="Fetching deduplicated financial news feed..." />
      ) : visibleArticles.length === 0 ? (
        <EmptyState
          title="No matching financial articles"
          description="Adjust your ticker scope, category, or date range filters to load available headlines."
          actionLabel="Reset Filters"
          onAction={resetFilters}
        />
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            {visibleArticles.map((item, idx) => {
              const sym = item.symbol || activeSymbol || "MARKET";
              return (
                <Panel
                  key={`${item.url}-${idx}`}
                  className="flex flex-col justify-between p-4"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {sym !== "MARKET" ? (
                          <button
                            type="button"
                            onClick={() => navigate(`/research/${sym}`)}
                            className="rounded bg-surface-800 px-2 py-0.5 font-mono text-xs font-bold text-emerald-300 hover:bg-emerald-500/20"
                          >
                            {sym}
                          </button>
                        ) : (
                          <span className="rounded bg-surface-800 px-2 py-0.5 font-mono text-xs font-bold text-slate-300">
                            MARKET
                          </span>
                        )}
                        <span className="rounded border border-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                          {item.category || "Market trends"}
                        </span>
                      </div>

                      <span className="font-mono text-[10px] text-slate-400">
                        {new Date(item.published_at).toLocaleString()}
                      </span>
                    </div>

                    <h2 className="mt-3 text-sm font-semibold leading-snug text-white">
                      {item.title}
                    </h2>

                    {item.description && (
                      <p className="mt-2 text-xs leading-relaxed text-slate-400">
                        {item.description}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/70 pt-3 text-[11px] text-slate-400">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="inline-flex items-center gap-1 font-medium text-slate-300">
                        <Newspaper className="h-3.5 w-3.5 text-slate-500" />
                        {item.source}
                      </span>
                      {item.author && (
                        <span className="inline-flex items-center gap-1 text-slate-400">
                          <User className="h-3 w-3 text-slate-500" />
                          {item.author}
                        </span>
                      )}
                    </div>

                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-emerald-400 hover:text-emerald-300"
                    >
                      Source
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </Panel>
              );
            })}
          </div>

          {/* Pagination Controls */}
          <Panel className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <span className="text-xs text-slate-400">
              Showing page <strong className="font-mono text-white">{page}</strong> of{" "}
              <strong className="font-mono text-white">{totalPages}</strong> (
              <strong className="font-mono text-slate-200">{totalCount}</strong> total
              articles)
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!hasPrev}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-surface-950 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-surface-800 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Previous
              </button>
              <button
                type="button"
                disabled={!hasNext}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-surface-950 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-surface-800 disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
