import { useState } from "react";
import { Check, Palette, RotateCcw, Sliders } from "lucide-react";
import {
  DataModeBadge,
  Panel,
  PanelHeader,
} from "../components/ui/TerminalPrimitives";
import { useApp } from "../context/AppContext";
import type {
  AccentTheme,
  DataSourceMode,
  DensityMode,
  ThemePalette,
} from "../types/market";

export function Settings() {
  const { settings, updateSettings, resetSettings } = useApp();
  const [savedToast, setSavedToast] = useState(false);

  const notifySaved = () => {
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1800);
  };

  const handlePatch = (patch: Parameters<typeof updateSettings>[0]) => {
    updateSettings(patch);
    notifySaved();
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
            Terminal Settings
          </h1>
          <p className="text-xs text-slate-400">
            Configure data provider mode, user preferences, and dark terminal aesthetics
          </p>
        </div>

        <div className="flex items-center gap-2">
          {savedToast && (
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-300">
              <Check className="h-3.5 w-3.5" />
              Preferences saved
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              resetSettings();
              notifySaved();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-surface-850 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-surface-800 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Defaults
          </button>
        </div>
      </div>

      {/* Data Integration & User Preferences */}
      <Panel>
        <PanelHeader
          title="Data Source & Research Preferences"
          subtitle="Switch seamlessly between simulated demo data and your FastAPI backend"
          icon={<Sliders className="h-4 w-4 text-emerald-400" />}
          action={<DataModeBadge mode={settings.dataSourceMode} />}
        />

        <div className="space-y-5 p-5">
          {/* Data Source Mode */}
          <div>
            <label className="block text-xs font-semibold text-slate-200">
              Market & AI Data Provider
            </label>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Use Mock Demo Data for instant offline UI exploration, or switch to Live
              Backend API when FastAPI (`uvicorn app.main:app --port 8000`) is running.
            </p>
            <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
              {(
                [
                  {
                    id: "mock",
                    title: "Simulated Demo Data",
                    desc: "Deterministic offline quotes, charts & sample AI briefs",
                  },
                  {
                    id: "api",
                    title: "Live Backend API (FastAPI)",
                    desc: "Queries /api/v1/* for yfinance, NewsAPI & OpenAI GPT",
                  },
                ] as { id: DataSourceMode; title: string; desc: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handlePatch({ dataSourceMode: opt.id })}
                  className={`rounded-xl border p-3.5 text-left transition ${
                    settings.dataSourceMode === opt.id
                      ? "border-emerald-500/50 bg-emerald-500/10"
                      : "border-slate-800 bg-surface-950/60 hover:border-slate-700"
                  }`}
                >
                  <div className="text-xs font-semibold text-white">{opt.title}</div>
                  <div className="mt-1 text-[11px] text-slate-400">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 border-t border-slate-800/80 pt-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-200">
                Default Research Ticker
              </label>
              <select
                value={settings.defaultTicker}
                onChange={(e) => handlePatch({ defaultTicker: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-slate-800 bg-surface-950 px-3 py-2 font-mono text-xs text-white focus:border-emerald-500/70 focus:outline-none"
              >
                {[
                  "RELIANCE.NS",
                  "TCS.NS",
                  "HDFCBANK.NS",
                  "INFY.NS",
                  "ICICIBANK.NS",
                  "SBIN.NS",
                ].map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-200">
                Display Currency Symbol
              </label>
              <select
                value={settings.currency}
                onChange={(e) =>
                  handlePatch({
                    currency: e.target.value as "USD" | "INR" | "EUR",
                  })
                }
                className="mt-1.5 w-full rounded-lg border border-slate-800 bg-surface-950 px-3 py-2 font-mono text-xs text-white focus:border-emerald-500/70 focus:outline-none"
              >
                <option value="USD">USD ($)</option>
                <option value="INR">INR (₹)</option>
                <option value="EUR">EUR (€)</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 border-t border-slate-800/80 pt-4 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-surface-950/60 p-3.5">
              <div>
                <div className="text-xs font-semibold text-slate-200">
                  Compact Large Numbers
                </div>
                <div className="text-[11px] text-slate-400">
                  Format Market Cap as ₹17.38L Cr instead of full digits
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.compactNumbers}
                onChange={(e) =>
                  handlePatch({ compactNumbers: e.target.checked })
                }
                className="h-4 w-4 accent-emerald-500"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-800 bg-surface-950/60 p-3.5">
              <div>
                <div className="text-xs font-semibold text-slate-200">
                  Header Data Mode Badge
                </div>
                <div className="text-[11px] text-slate-400">
                  Show Simulated vs Live API status in top bar
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.showSimulatedWatermark}
                onChange={(e) =>
                  handlePatch({ showSimulatedWatermark: e.target.checked })
                }
                className="h-4 w-4 accent-emerald-500"
              />
            </label>
          </div>
        </div>
      </Panel>

      {/* Theme Settings */}
      <Panel>
        <PanelHeader
          title="Theme & Terminal Appearance"
          subtitle="Bloomberg-inspired dark palettes and spacing density"
          icon={<Palette className="h-4 w-4 text-emerald-400" />}
        />

        <div className="space-y-5 p-5">
          <div>
            <label className="block text-xs font-semibold text-slate-200">
              Dark Surface Palette
            </label>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              {(
                [
                  {
                    id: "navy",
                    title: "Deep Navy Terminal",
                    desc: "Institutional slate-navy canvas (#050811)",
                  },
                  {
                    id: "charcoal",
                    title: "Obsidian Charcoal",
                    desc: "High-contrast neutral charcoal (#09090b)",
                  },
                ] as { id: ThemePalette; title: string; desc: string }[]
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handlePatch({ themePalette: p.id })}
                  className={`rounded-xl border p-3.5 text-left transition ${
                    settings.themePalette === p.id
                      ? "border-emerald-500/50 bg-emerald-500/10"
                      : "border-slate-800 bg-surface-950/60 hover:border-slate-700"
                  }`}
                >
                  <div className="text-xs font-semibold text-white">{p.title}</div>
                  <div className="mt-1 text-[11px] text-slate-400">{p.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 border-t border-slate-800/80 pt-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-200">
                Accent Highlight
              </label>
              <div className="mt-2 flex gap-2">
                {(["emerald", "amber", "cyan"] as AccentTheme[]).map((acc) => (
                  <button
                    key={acc}
                    type="button"
                    onClick={() => handlePatch({ accentTheme: acc })}
                    className={`flex-1 rounded-lg border py-2 text-xs font-semibold capitalize transition ${
                      settings.accentTheme === acc
                        ? "border-emerald-500/60 bg-surface-800 text-white"
                        : "border-slate-800 bg-surface-950 text-slate-400 hover:text-white"
                    }`}
                  >
                    {acc}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-200">
                Layout Density
              </label>
              <div className="mt-2 flex gap-2">
                {(["comfortable", "compact"] as DensityMode[]).map((den) => (
                  <button
                    key={den}
                    type="button"
                    onClick={() => handlePatch({ density: den })}
                    className={`flex-1 rounded-lg border py-2 text-xs font-semibold capitalize transition ${
                      settings.density === den
                        ? "border-emerald-500/60 bg-surface-800 text-white"
                        : "border-slate-800 bg-surface-950 text-slate-400 hover:text-white"
                    }`}
                  >
                    {den}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </Panel>
    </div>
  );
}
