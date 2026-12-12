import type { ReactNode } from "react";
import {
  AlertTriangle,
  Database,
  Inbox,
  Loader2,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { DataSourceMode, SentimentLabel } from "../../types/market";

export function Panel({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-lg border border-[#2A2E39] bg-[#1E222D] shadow-sm ${className}`}
    >
      {children}
    </section>
  );
}

export function PanelHeader({
  title,
  subtitle,
  icon,
  action,
}: {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2A2E39] px-4 py-2.5">
      <div className="flex items-center gap-2.5">
        {icon && <div className="text-[#787B86]">{icon}</div>}
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-[#D1D4DC]">
            {title}
          </h2>
          {subtitle && (
            <p className="text-[11px] text-[#787B86]">{subtitle}</p>
          )}
        </div>
      </div>
      {action && <div>{action}</div>}
    </div>
  );
}

export function StatTile({
  label,
  value,
  subvalue,
  tone = "neutral",
}: {
  label: string;
  value: string;
  subvalue?: string;
  tone?: "neutral" | "positive" | "negative";
}) {
  const valueTone =
    tone === "positive"
      ? "text-[#089981]"
      : tone === "negative"
      ? "text-[#F23645]"
      : "text-[#D1D4DC]";

  return (
    <div className="rounded-md border border-[#2A2E39] bg-[#131722] px-3 py-2">
      <div className="text-[10px] font-medium uppercase tracking-wider text-[#787B86]">
        {label}
      </div>
      <div className={`num mt-1 font-mono text-sm font-semibold ${valueTone}`}>
        {value}
      </div>
      {subvalue && (
        <div className="mt-0.5 text-[11px] text-[#787B86]">{subvalue}</div>
      )}
    </div>
  );
}

export function PriceDeltaBadge({
  changePercent,
  changeValue,
  currencyPrefix = "",
}: {
  changePercent: number;
  changeValue?: number;
  currencyPrefix?: string;
}) {
  const positive = changePercent >= 0;
  return (
    <span
      className={`num inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-xs font-medium ${
        positive
          ? "bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/25"
          : "bg-rose-500/15 text-rose-400 ring-1 ring-rose-500/25"
      }`}
    >
      {positive ? (
        <TrendingUp className="h-3 w-3" />
      ) : (
        <TrendingDown className="h-3 w-3" />
      )}
      {changeValue !== undefined && (
        <span>
          {positive ? "+" : "-"}
          {currencyPrefix}
          {Math.abs(changeValue).toFixed(2)} (
        </span>
      )}
      {positive ? "+" : ""}
      {changePercent.toFixed(2)}%
      {changeValue !== undefined && <span>)</span>}
    </span>
  );
}

export function SentimentBadge({ sentiment }: { sentiment: SentimentLabel }) {
  const styles: Record<SentimentLabel, string> = {
    Bullish: "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30",
    Bearish: "bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30",
    Neutral: "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30",
  };
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${styles[sentiment]}`}
    >
      {sentiment}
    </span>
  );
}

export function DataModeBadge({
  mode,
  isSimulated,
}: {
  mode: DataSourceMode;
  isSimulated?: boolean;
}) {
  const simulated = isSimulated ?? mode === "mock";
  return (
    <span
      title={
        simulated
          ? "Showing realistic simulated demo data — not live exchange feeds"
          : "Connected to FastAPI backend"
      }
      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-semibold tracking-wide ${
        simulated
          ? "border border-amber-500/35 bg-amber-500/10 text-amber-300"
          : "border border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
      }`}
    >
      <Database className="h-3 w-3" />
      {simulated ? "SIMULATED DEMO DATA" : "LIVE BACKEND API"}
    </span>
  );
}

export function Sparkline({
  values,
  positive,
}: {
  values: number[];
  positive: boolean;
}) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const w = 88;
  const h = 28;

  const points = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - ((v - min) / range) * (h - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg width={w} height={h} className="overflow-visible">
      <polyline
        fill="none"
        stroke={positive ? "#10b981" : "#f43f5e"}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

export function LoadingState({ message = "Loading market terminal..." }: { message?: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-slate-800/80 bg-surface-900/60 py-14 text-center">
      <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
      <p className="mt-3 text-xs font-medium text-slate-300">{message}</p>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-surface-950/50 px-6 py-12 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-surface-800 text-slate-400">
        <Inbox className="h-5 w-5" />
      </div>
      <h3 className="mt-3 text-sm font-semibold text-slate-200">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-slate-400">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
      <div className="flex items-center gap-2.5">
        <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1 rounded-md border border-rose-400/30 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-200 transition hover:bg-rose-500/25"
        >
          <RefreshCw className="h-3 w-3" />
          Retry
        </button>
      )}
    </div>
  );
}
