import { FormEvent, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Briefcase, Plus, RotateCcw, Trash2 } from "lucide-react";
import {
  DataModeBadge,
  EmptyState,
  Panel,
  PanelHeader,
  PriceDeltaBadge,
  StatTile,
} from "../components/ui/TerminalPrimitives";
import { useApp } from "../context/AppContext";
import { MOCK_STOCKS } from "../data/mockMarketData";
import { formatMoney } from "../utils/format";

const ALLOCATION_COLORS = [
  "#10b981",
  "#06b6d4",
  "#f59e0b",
  "#8b5cf6",
  "#ec4899",
  "#3b82f6",
];

export function Portfolio() {
  const { settings, holdings, addHolding, removeHolding, resetPortfolioDemo } =
    useApp();
  const navigate = useNavigate();

  const [showAddForm, setShowAddForm] = useState(false);
  const [ticker, setTicker] = useState("");
  const [shares, setShares] = useState("");
  const [avgCost, setAvgCost] = useState("");

  const summary = useMemo(() => {
    let totalValue = 0;
    let totalCost = 0;
    let dayPnl = 0;

    const enriched = holdings.map((h) => {
      const marketValue = h.shares * h.current_price;
      const costBasis = h.shares * h.avg_cost;
      const unrealizedPnl = marketValue - costBasis;
      const unrealizedPct = costBasis > 0 ? (unrealizedPnl / costBasis) * 100 : 0;
      const holdingDayPnl = marketValue * (h.day_change_pct / 100);

      totalValue += marketValue;
      totalCost += costBasis;
      dayPnl += holdingDayPnl;

      return {
        ...h,
        marketValue,
        costBasis,
        unrealizedPnl,
        unrealizedPct,
      };
    });

    const totalPnl = totalValue - totalCost;
    const totalPnlPct = totalCost > 0 ? (totalPnl / totalCost) * 100 : 0;
    const dayPnlPct = totalValue > 0 ? (dayPnl / totalValue) * 100 : 0;

    return {
      totalValue,
      totalCost,
      totalPnl,
      totalPnlPct,
      dayPnl,
      dayPnlPct,
      enriched: enriched.map((e) => ({
        ...e,
        allocationPct: totalValue > 0 ? (e.marketValue / totalValue) * 100 : 0,
      })),
    };
  }, [holdings]);

  const handleAddPosition = (e: FormEvent) => {
    e.preventDefault();
    const clean = ticker.trim().toUpperCase();
    const qty = Number(shares);
    const cost = Number(avgCost);
    if (!clean || Number.isNaN(qty) || qty <= 0 || Number.isNaN(cost) || cost <= 0) {
      return;
    }

    const ref = MOCK_STOCKS[clean];
    addHolding({
      ticker: clean,
      company_name: ref?.company_name ?? `${clean} Holdings`,
      sector: ref?.sector ?? "Equities",
      shares: qty,
      avg_cost: cost,
      current_price: ref?.current_price ?? cost,
      day_change_pct: ref?.change_percent ?? 0,
    });

    setTicker("");
    setShares("");
    setAvgCost("");
    setShowAddForm(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
            Portfolio Analytics
          </h1>
          <p className="text-xs text-slate-400">
            Simulated holdings ledger, unrealized P&L breakdown, and sector allocation
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DataModeBadge mode={settings.dataSourceMode} isSimulated />
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Position
          </button>
          <button
            type="button"
            onClick={resetPortfolioDemo}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-surface-850 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-surface-800 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Demo
          </button>
        </div>
      </div>

      {/* Add Position Inline Form */}
      {showAddForm && (
        <Panel className="p-4">
          <form
            onSubmit={handleAddPosition}
            className="grid gap-3 sm:grid-cols-4 sm:items-end"
          >
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">
                Ticker Symbol
              </label>
              <input
                type="text"
                required
                value={ticker}
                onChange={(e) => setTicker(e.target.value.toUpperCase())}
                placeholder="e.g. INFY.NS"
                className="w-full rounded-lg border border-slate-800 bg-surface-950 px-3 py-2 font-mono text-xs text-white focus:border-emerald-500/70 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">
                Shares
              </label>
              <input
                type="number"
                step="any"
                min="0.01"
                required
                value={shares}
                onChange={(e) => setShares(e.target.value)}
                placeholder="25"
                className="w-full rounded-lg border border-slate-800 bg-surface-950 px-3 py-2 font-mono text-xs text-white focus:border-emerald-500/70 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">
                Avg Cost ({settings.currency})
              </label>
              <input
                type="number"
                step="any"
                min="0.01"
                required
                value={avgCost}
                onChange={(e) => setAvgCost(e.target.value)}
                placeholder="1250.00"
                className="w-full rounded-lg border border-slate-800 bg-surface-950 px-3 py-2 font-mono text-xs text-white focus:border-emerald-500/70 focus:outline-none"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 rounded-lg bg-emerald-500 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                Save Holding
              </button>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-surface-800"
              >
                Cancel
              </button>
            </div>
          </form>
        </Panel>
      )}

      {/* Overview Metric Tiles */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Total Portfolio Value"
          value={formatMoney(summary.totalValue, settings.currency)}
          subvalue={`${holdings.length} active positions`}
        />
        <StatTile
          label="Total Cost Basis"
          value={formatMoney(summary.totalCost, settings.currency)}
          subvalue="Invested capital"
        />
        <StatTile
          label="Total Unrealized P&L"
          value={`${summary.totalPnl >= 0 ? "+" : ""}${formatMoney(
            summary.totalPnl,
            settings.currency
          )}`}
          subvalue={`${summary.totalPnlPct >= 0 ? "+" : ""}${summary.totalPnlPct.toFixed(
            2
          )}% all-time`}
          tone={summary.totalPnl >= 0 ? "positive" : "negative"}
        />
        <StatTile
          label="Simulated Day P&L"
          value={`${summary.dayPnl >= 0 ? "+" : ""}${formatMoney(
            summary.dayPnl,
            settings.currency
          )}`}
          subvalue={`${summary.dayPnlPct >= 0 ? "+" : ""}${summary.dayPnlPct.toFixed(
            2
          )}% session`}
          tone={summary.dayPnl >= 0 ? "positive" : "negative"}
        />
      </div>

      {holdings.length === 0 ? (
        <EmptyState
          title="No holdings in portfolio"
          description="Add a position or restore the simulated demo holdings to visualize P&L and allocations."
          actionLabel="Restore Demo Portfolio"
          onAction={resetPortfolioDemo}
        />
      ) : (
        <>
          {/* Visualizations: P&L BarChart & Allocation Donut */}
          <div className="grid gap-5 lg:grid-cols-12">
            <Panel className="lg:col-span-7">
              <PanelHeader
                title="Unrealized Profit / Loss by Position"
                subtitle="Simulated P&L contribution per ticker"
              />
              <div className="h-64 p-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.enriched}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                    <XAxis
                      dataKey="ticker"
                      tick={{ fill: "#cbd5e1", fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      tick={{ fill: "#94a3b8", fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0b111e",
                        borderColor: "#334155",
                        borderRadius: "0.5rem",
                        fontSize: "12px",
                        color: "#f8fafc",
                      }}
                      formatter={(val: number) => [
                        formatMoney(val, settings.currency),
                        "Unrealized P&L",
                      ]}
                    />
                    <Bar dataKey="unrealizedPnl" radius={[6, 6, 0, 0]}>
                      {summary.enriched.map((entry) => (
                        <Cell
                          key={entry.id}
                          fill={entry.unrealizedPnl >= 0 ? "#10b981" : "#f43f5e"}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel className="lg:col-span-5">
              <PanelHeader
                title="Capital Allocation"
                subtitle="Portfolio weight by market value"
              />
              <div className="grid h-64 items-center gap-2 p-4 sm:grid-cols-2">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={summary.enriched}
                      dataKey="marketValue"
                      nameKey="ticker"
                      innerRadius={48}
                      outerRadius={76}
                      paddingAngle={3}
                    >
                      {summary.enriched.map((entry, idx) => (
                        <Cell
                          key={entry.id}
                          fill={ALLOCATION_COLORS[idx % ALLOCATION_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0b111e",
                        borderColor: "#334155",
                        borderRadius: "0.5rem",
                        fontSize: "12px",
                        color: "#f8fafc",
                      }}
                      formatter={(val: number) =>
                        formatMoney(val, settings.currency)
                      }
                    />
                  </PieChart>
                </ResponsiveContainer>

                <div className="space-y-2">
                  {summary.enriched.map((item, idx) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{
                            backgroundColor:
                              ALLOCATION_COLORS[idx % ALLOCATION_COLORS.length],
                          }}
                        />
                        <span className="font-mono font-semibold text-slate-200">
                          {item.ticker}
                        </span>
                      </div>
                      <span className="num font-mono text-slate-400">
                        {item.allocationPct.toFixed(1)}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </Panel>
          </div>

          {/* Holdings Table */}
          <Panel>
            <PanelHeader
              title="Holdings Ledger"
              subtitle="Click any symbol to open Stock Research"
              icon={<Briefcase className="h-4 w-4 text-emerald-400" />}
            />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead className="border-b border-slate-800 bg-surface-950/60 text-[10px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Symbol</th>
                    <th className="px-4 py-3 text-right">Shares</th>
                    <th className="px-4 py-3 text-right">Avg Cost</th>
                    <th className="px-4 py-3 text-right">Last Price</th>
                    <th className="px-4 py-3 text-right">Market Value</th>
                    <th className="px-4 py-3 text-right">Unrealized P&L</th>
                    <th className="px-4 py-3 text-right">Day %</th>
                    <th className="px-4 py-3 text-right">Weight</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {summary.enriched.map((row) => (
                    <tr
                      key={row.id}
                      className="transition hover:bg-surface-850/60"
                    >
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => navigate(`/research/${row.ticker}`)}
                          className="text-left"
                        >
                          <div className="font-mono font-bold text-emerald-300 hover:underline">
                            {row.ticker}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {row.company_name}
                          </div>
                        </button>
                      </td>
                      <td className="num px-4 py-3 text-right font-mono text-slate-200">
                        {row.shares}
                      </td>
                      <td className="num px-4 py-3 text-right font-mono text-slate-300">
                        {formatMoney(row.avg_cost, settings.currency)}
                      </td>
                      <td className="num px-4 py-3 text-right font-mono text-white">
                        {formatMoney(row.current_price, settings.currency)}
                      </td>
                      <td className="num px-4 py-3 text-right font-mono font-semibold text-white">
                        {formatMoney(row.marketValue, settings.currency)}
                      </td>
                      <td
                        className={`num px-4 py-3 text-right font-mono font-semibold ${
                          row.unrealizedPnl >= 0
                            ? "text-emerald-400"
                            : "text-rose-400"
                        }`}
                      >
                        {row.unrealizedPnl >= 0 ? "+" : ""}
                        {formatMoney(row.unrealizedPnl, settings.currency)} (
                        {row.unrealizedPct >= 0 ? "+" : ""}
                        {row.unrealizedPct.toFixed(1)}%)
                      </td>
                      <td className="px-4 py-3 text-right">
                        <PriceDeltaBadge changePercent={row.day_change_pct} />
                      </td>
                      <td className="num px-4 py-3 text-right font-mono text-slate-300">
                        {row.allocationPct.toFixed(1)}%
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => removeHolding(row.id)}
                          title={`Remove ${row.ticker}`}
                          className="rounded p-1.5 text-slate-500 hover:bg-surface-800 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
