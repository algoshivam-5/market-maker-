import { FormEvent, useState, type ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  Activity,
  Bot,
  Briefcase,
  CandlestickChart,
  GitCompareArrows,
  LayoutDashboard,
  Menu,
  Newspaper,
  Search,
  Settings,
  X,
} from "lucide-react";
import { useApp } from "../../context/AppContext";
import { MOCK_INDICES } from "../../data/mockMarketData";
import { DataModeBadge } from "../ui/TerminalPrimitives";

const NAV_ITEMS = [
  { to: "/", label: "Markets", icon: LayoutDashboard, end: true },
  { to: "/research", label: "Supercharts", icon: CandlestickChart, end: false },
  { to: "/compare", label: "Compare", icon: GitCompareArrows, end: false },
  { to: "/news", label: "News Flow", icon: Newspaper, end: false },
  { to: "/assistant", label: "AI Analyst", icon: Bot, end: false },
  { to: "/portfolio", label: "Portfolio", icon: Briefcase, end: false },
  { to: "/settings", label: "Settings", icon: Settings, end: false },
];

export function TerminalLayout({ children }: { children: ReactNode }) {
  const { settings } = useApp();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [tickerInput, setTickerInput] = useState("");

  const handleGlobalSearch = (e: FormEvent) => {
    e.preventDefault();
    const symbol = tickerInput.trim().toUpperCase();
    if (!symbol) return;
    setTickerInput("");
    setMobileOpen(false);
    navigate(`/research/${encodeURIComponent(symbol)}`);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[#1E222D]">
      <div>
        {/* TradingView-style Brand Header */}
        <div className="flex h-12 items-center justify-between border-b border-[#2A2E39] px-3.5">
          <NavLink
            to="/"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-2.5"
          >
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#2962FF] text-white shadow-sm">
              <Activity className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-[#D1D4DC]">
                MarketMind <span className="text-[#2962FF]">TV</span>
              </div>
              <div className="text-[9px] font-semibold uppercase tracking-widest text-[#787B86]">
                NSE • BSE India
              </div>
            </div>
          </NavLink>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded p-1 text-[#787B86] hover:bg-[#2A2E39] hover:text-white lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="space-y-0.5 p-2.5">
          <div className="px-2.5 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-widest text-[#787B86]">
            Workspace
          </div>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-md px-2.5 py-2 text-xs font-medium transition ${
                    isActive
                      ? "bg-[#2962FF]/20 text-white ring-1 ring-[#2962FF]/50"
                      : "text-[#B2B5BE] hover:bg-[#2A2E39] hover:text-white"
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      {/* Bottom Feed Mode Indicator */}
      <div className="border-t border-[#2A2E39] p-3">
        <div className="rounded-md border border-[#2A2E39] bg-[#131722] p-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#787B86]">
            Feed Mode
          </div>
          <div className="mt-1.5">
            <DataModeBadge mode={settings.dataSourceMode} />
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-[#787B86]">
            {settings.dataSourceMode === "mock"
              ? "Simulated NSE demo quotes. Switch to Live Backend API in Settings."
              : "Live NSE/BSE feed via FastAPI."}
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#131722] text-[#D1D4DC]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-52 shrink-0 border-r border-[#2A2E39] lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-60 border-r border-[#2A2E39]">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top TradingView Bar */}
        <header className="sticky top-0 z-30 border-b border-[#2A2E39] bg-[#1E222D]/95 backdrop-blur-md">
          <div className="flex h-12 items-center justify-between gap-3 px-3 sm:px-5">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded border border-[#2A2E39] bg-[#131722] p-1.5 text-[#B2B5BE] hover:text-white lg:hidden"
                aria-label="Open menu"
              >
                <Menu className="h-4 w-4" />
              </button>

              <form onSubmit={handleGlobalSearch} className="relative w-56 sm:w-80">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#787B86]" />
                <input
                  type="text"
                  value={tickerInput}
                  onChange={(e) => setTickerInput(e.target.value.toUpperCase())}
                  placeholder="Symbol search (RELIANCE.NS, TCS, INFY)..."
                  className="w-full rounded-md border border-[#2A2E39] bg-[#131722] py-1.5 pl-8 pr-14 font-mono text-xs text-[#D1D4DC] placeholder-[#787B86] focus:border-[#2962FF] focus:outline-none"
                />
                <button
                  type="submit"
                  className="absolute right-1 top-1/2 -translate-y-1/2 rounded bg-[#2A2E39] px-2 py-0.5 text-[10px] font-semibold text-[#D1D4DC] hover:bg-[#2962FF] hover:text-white"
                >
                  CHART
                </button>
              </form>
            </div>

            <div className="flex items-center gap-2.5">
              {settings.showSimulatedWatermark && (
                <div className="hidden sm:block">
                  <DataModeBadge mode={settings.dataSourceMode} />
                </div>
              )}
            </div>
          </div>

          {/* TradingView Index Ticker Tape */}
          <div className="flex items-center gap-5 overflow-x-auto border-t border-[#2A2E39] bg-[#131722] px-3 py-1.5 text-[11px] sm:px-5">
            <span className="shrink-0 font-semibold uppercase tracking-wider text-[#787B86]">
              {settings.dataSourceMode === "mock" ? "India Demo:" : "NSE/BSE:"}
            </span>
            {MOCK_INDICES.map((idx) => {
              const pos = idx.changePercent >= 0;
              return (
                <div key={idx.symbol} className="flex shrink-0 items-center gap-2">
                  <span className="font-semibold text-[#D1D4DC]">{idx.name}</span>
                  <span className="num font-mono text-[#B2B5BE]">
                    {idx.value.toLocaleString("en-IN")}
                  </span>
                  <span
                    className={`num font-mono font-semibold ${
                      pos ? "text-[#089981]" : "text-[#F23645]"
                    }`}
                  >
                    {pos ? "+" : ""}
                    {idx.changePercent.toFixed(2)}%
                  </span>
                </div>
              );
            })}
          </div>
        </header>

        <main
          className={`mx-auto w-full max-w-[1600px] flex-1 ${
            settings.density === "compact" ? "p-2.5 sm:p-3.5" : "p-3 sm:p-5"
          }`}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
