import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { GitCompareArrows, Plus, X } from "lucide-react";
import {
  DataModeBadge,
  EmptyState,
  ErrorBanner,
  LoadingState,
  Panel,
  PanelHeader,
  PriceDeltaBadge,
} from "../components/ui/TerminalPrimitives";
import { useApp } from "../context/AppContext";
import { marketApi } from "../services/api";
import type { BackendPeriod, StockCompareResponse } from "../types/market";
import { formatMoney, formatPct, formatVolume } from "../utils/format";

const LINE_COLORS = ["#10b981", "#06b6d4", "#f59e0b", "#a855f7"];

const PERIODS: { value: BackendPeriod; label: string }[] = [
  { value: "1mo", label: "1M" },
  { value: "3mo", label: "3M" },
  { value: "6mo", label: "6M" },
  { value: "1y", label: "1Y" },
];

const PRESET_BASKETS: { label: string; symbols: string[] }[] = [
  {
    label: "NIFTY Heavyweights",
    symbols: ["RELIANCE.NS", "TCS.NS", "HDFCBANK.NS"],
  },
  {
    label: "IT Giants (TCS vs INFY)",
    symbols: ["TCS.NS", "INFY.NS"],
  },
  {
    label: "Indian Banks (HDFC vs ICICI vs SBI)",
    symbols: ["HDFCBANK.NS", "ICICIBANK.NS", "SBIN.NS"],
  },
];

export function CompareStocks() {
  const { settings } = useApp();
  const navigate = useNavigate();

  const [symbols, setSymbols] = useState<string[]>([
    "RELIANCE.NS",
    "TCS.NS",
    "HDFCBANK.NS",
  ]);
  const [tickerInput, setTickerInput] = useState("");
  const [period, setPeriod] = useState<BackendPeriod>("3mo");

  const [data, setData] = useState<StockCompareResponse | null>(null);
  const [isSimulated, setIsSimulated] = useState(
    settings.dataSourceMode === "mock"
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadComparison = useCallback(async () => {
    if (symbols.length < 2) {
      setData(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await marketApi.compareStocks(
        symbols,
        period,
        settings.dataSourceMode
      );
      setData(res.data);
      setIsSimulated(res.isSimulated);
    } catch (err) {
      setData(null);
      setError(
        err instanceof Error ? err.message : "Failed to compare selected stocks."
      );
    } finally {
      setLoading(false);
    }
  }, [symbols, period, settings.dataSourceMode]);

  useEffect(() => {
    loadComparison();
  }, [loadComparison]);

  const handleAddSymbol = (e: FormEvent) => {
    e.preventDefault();
    const raw = tickerInput.trim().toUpperCase();
    if (!raw) return;
    const normalized =
      raw.includes(".") || raw.startsWith("^") ? raw : `${raw}.NS`;

    if (symbols.includes(normalized)) {
      setTickerInput("");
      return;
    }
    if (symbols.length >= 4) {
      setError("Maximum 4 Indian stocks can be compared simultaneously.");
      return;
    }
    setError(null);
    setSymbols((prev) => [...prev, normalized]);
    setTickerInput("");
  };

  const removeSymbol = (sym: string) => {
    setSymbols((prev) => prev.filter((s) => s !== sym));
  };

  const chartData = useMemo(() => {
    if (!data) return [];
    return data.series.map((pt) => ({
      date: pt.date,
      ...pt.normalized,
    }));
  }, [data]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
            Indian Stock Comparison (NSE / BSE)
          </h1>
          <p className="text-xs text-slate-400">
            Side-by-side normalized returns (Base 100), valuation multiples, technicals, and 1Y risk metrics
          </p>
        </div>
        <DataModeBadge mode={settings.dataSourceMode} isSimulated={isSimulated} />
      </div>

      {/* Controls */}
      <Panel className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <form onSubmit={handleAddSymbol} className="flex w-full max-w-sm items-center gap-2">
            <input
              type="text"
              value={tickerInput}
              onChange={(e) => setTickerInput(e.target.value.toUpperCase())}
              placeholder="Add NSE ticker (e.g. INFY.NS, SBIN)"
              className="flex-1 rounded-lg border border-slate-800 bg-surface-950 px-3 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-emerald-500/70 focus:outline-none"
            />
            <button
              type="submit"
              disabled={symbols.length >= 4}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-1.5">
            {PRESET_BASKETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setError(null);
                  setSymbols(preset.symbols);
                }}
                className="rounded-md border border-slate-800 bg-surface-950 px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-emerald-500/40 hover:text-white"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/70 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Active ({symbols.length}/4):
            </span>
            {symbols.map((sym, idx) => (
              <span
                key={sym}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-surface-850 px-2.5 py-1 font-mono text-xs font-semibold text-white"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: LINE_COLORS[idx % LINE_COLORS.length] }}
                />
                {sym}
                <button
                  type="button"
                  onClick={() => removeSymbol(sym)}
                  title={`Remove ${sym}`}
                  className="text-slate-400 hover:text-rose-400"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-surface-950 p-1">
            {PERIODS.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => setPeriod(p.value)}
                className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                  period === p.value
                    ? "bg-emerald-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </Panel>

      {error && <ErrorBanner message={error} onRetry={loadComparison} />}

      {symbols.length < 2 ? (
        <EmptyState
          title="Select at least 2 Indian stocks to compare"
          description="Add another NSE/BSE ticker above or pick a preset comparison basket."
          actionLabel="Load NIFTY Heavyweights"
          onAction={() => setSymbols(["RELIANCE.NS", "TCS.NS", "HDFCBANK.NS"])}
        />
      ) : loading ? (
        <LoadingState message={`Comparing ${symbols.join(" vs ")}...`} />
      ) : data ? (
        <div className="space-y-5">
          {/* Normalized Multi-Line Chart */}
          <Panel>
            <PanelHeader
              title={`Relative Performance Comparison (${period.toUpperCase()}, Indexed to 100)`}
              subtitle="Base 100 normalization shows relative % gain/loss regardless of share price"
              icon={<GitCompareArrows className="h-4 w-4 text-emerald-400" />}
            />
            <div className="h-80 p-4">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    minTickGap={28}
                  />
                  <YAxis
                    domain={["auto", "auto"]}
                    tick={{ fill: "#94a3b8", fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={52}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0b111e",
                      borderColor: "#334155",
                      borderRadius: "0.5rem",
                      fontSize: "12px",
                      color: "#f8fafc",
                    }}
                    formatter={(value: number, name: string) => [
                      `${value.toFixed(2)} (${value - 100 >= 0 ? "+" : ""}${(
                        value - 100
                      ).toFixed(2)}%)`,
                      name,
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  {data.symbols.map((sym, idx) => (
                    <Line
                      key={sym}
                      type="monotone"
                      dataKey={sym}
                      stroke={LINE_COLORS[idx % LINE_COLORS.length]}
                      strokeWidth={2}
                      dot={false}
                      connectNulls
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          {/* Side-by-Side Comparison Matrix */}
          <Panel>
            <PanelHeader
              title="Fundamental, Technical & Risk Matrix"
              subtitle="Click any ticker to open full Stock Research Workbench"
            />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="border-b border-slate-800 bg-surface-950/60 text-[10px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Metric</th>
                    {data.items.map((item, idx) => (
                      <th key={item.quote.ticker} className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => navigate(`/research/${item.quote.ticker}`)}
                          className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-white hover:text-emerald-300"
                        >
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{
                              backgroundColor: LINE_COLORS[idx % LINE_COLORS.length],
                            }}
                          />
                          {item.quote.ticker}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  <CompareRow
                    label="Company"
                    values={data.items.map((i) => i.quote.company_name)}
                  />
                  <CompareRow
                    label="Sector"
                    values={data.items.map((i) => i.quote.sector)}
                  />
                  <CompareRow
                    label="Last Price"
                    mono
                    values={data.items.map((i) =>
                      formatMoney(i.quote.current_price, settings.currency)
                    )}
                  />
                  <tr className="hover:bg-surface-850/50">
                    <td className="px-4 py-2.5 font-medium text-slate-400">
                      Daily Change
                    </td>
                    {data.items.map((i) => (
                      <td key={i.quote.ticker} className="px-4 py-2.5 text-right">
                        <PriceDeltaBadge changePercent={i.quote.change_percent} />
                      </td>
                    ))}
                  </tr>
                  <CompareRow
                    label="Market Cap"
                    mono
                    values={data.items.map((i) =>
                      formatMoney(i.quote.market_cap, settings.currency, true)
                    )}
                  />
                  <CompareRow
                    label="Trailing P/E"
                    mono
                    values={data.items.map((i) =>
                      i.quote.pe_ratio !== null ? `${i.quote.pe_ratio}x` : "N/A"
                    )}
                  />
                  <CompareRow
                    label="Beta"
                    mono
                    values={data.items.map((i) =>
                      i.quote.beta !== null ? i.quote.beta.toString() : "N/A"
                    )}
                  />
                  <CompareRow
                    label="Volume"
                    mono
                    values={data.items.map((i) => formatVolume(i.quote.volume))}
                  />
                  <CompareRow
                    label="SMA (20D)"
                    mono
                    values={data.items.map((i) =>
                      i.quote.indicators?.sma_20 != null
                        ? formatMoney(i.quote.indicators.sma_20, settings.currency)
                        : "N/A"
                    )}
                  />
                  <CompareRow
                    label="SMA (50D)"
                    mono
                    values={data.items.map((i) =>
                      i.quote.indicators?.sma_50 != null
                        ? formatMoney(i.quote.indicators.sma_50, settings.currency)
                        : "N/A"
                    )}
                  />
                  <CompareRow
                    label="RSI (14D)"
                    mono
                    values={data.items.map((i) =>
                      i.quote.indicators?.rsi_14 != null
                        ? i.quote.indicators.rsi_14.toFixed(2)
                        : "N/A"
                    )}
                  />
                  <CompareRow
                    label="1Y Return"
                    mono
                    values={data.items.map((i) =>
                      formatPct(i.quantitative_metrics.period_return_pct)
                    )}
                  />
                  <CompareRow
                    label="1Y Volatility"
                    mono
                    values={data.items.map(
                      (i) => `${i.quantitative_metrics.annualized_volatility_pct}%`
                    )}
                  />
                  <CompareRow
                    label="1Y Max Drawdown"
                    mono
                    values={data.items.map(
                      (i) => `-${i.quantitative_metrics.max_drawdown_pct}%`
                    )}
                  />
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      ) : null}
    </div>
  );
}

function CompareRow({
  label,
  values,
  mono = false,
}: {
  label: string;
  values: string[];
  mono?: boolean;
}) {
  return (
    <tr className="hover:bg-surface-850/50">
      <td className="px-4 py-2.5 font-medium text-slate-400">{label}</td>
      {values.map((val, idx) => (
        <td
          key={idx}
          className={`px-4 py-2.5 text-right text-slate-200 ${
            mono ? "num font-mono font-medium" : ""
          }`}
        >
          {val}
        </td>
      ))}
    </tr>
  );
}
