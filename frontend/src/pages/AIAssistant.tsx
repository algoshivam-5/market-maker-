import { FormEvent, useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowUpRight,
  Bot,
  BrainCircuit,
  ExternalLink,
  Loader2,
  MessageSquare,
  Search,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  DataModeBadge,
  ErrorBanner,
  Panel,
  PanelHeader,
} from "../components/ui/TerminalPrimitives";
import { useApp } from "../context/AppContext";
import { MOCK_STOCKS } from "../data/mockMarketData";
import { marketApi } from "../services/api";
import type { ChatMessage } from "../types/market";

const PRESET_TICKERS = Object.keys(MOCK_STOCKS);

export function AIAssistant() {
  const {
    settings,
    chatHistoryByTicker,
    appendChatMessages,
    clearTickerChat,
  } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const initialTicker = (
    searchParams.get("ticker") ||
    settings.defaultTicker ||
    "RELIANCE.NS"
  ).toUpperCase();

  const [activeTicker, setActiveTicker] = useState(initialTicker);
  const [tickerInput, setTickerInput] = useState(initialTicker);
  const [promptInput, setPromptInput] = useState("");
  const [sending, setSending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [runningAnalysis, setRunningAnalysis] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [apiConversationId, setApiConversationId] = useState<number | null>(null);
  const [apiMessages, setApiMessages] = useState<ChatMessage[]>([]);
  const [hasPriorAnalysis, setHasPriorAnalysis] = useState(false);

  useEffect(() => {
    const paramTicker = searchParams.get("ticker");
    if (paramTicker) {
      const clean = paramTicker.toUpperCase();
      setActiveTicker(clean);
      setTickerInput(clean);
    }
  }, [searchParams]);

  const loadApiConversation = useCallback(async (symbol: string) => {
    if (settings.dataSourceMode !== "api") return;
    setLoadingHistory(true);
    try {
      const res = await marketApi.getChatHistory(symbol);
      setApiConversationId(res.conversationId);
      setApiMessages(res.messages);
    } catch {
      setApiConversationId(null);
      setApiMessages([]);
    } finally {
      setLoadingHistory(false);
    }
  }, [settings.dataSourceMode]);

  useEffect(() => {
    if (settings.dataSourceMode === "api") {
      loadApiConversation(activeTicker);
    }
  }, [activeTicker, settings.dataSourceMode, loadApiConversation]);

  const messages =
    settings.dataSourceMode === "api"
      ? apiMessages
      : chatHistoryByTicker[activeTicker] ?? [];

  const activeStock = MOCK_STOCKS[activeTicker];
  const displayCompany = activeStock?.company_name ?? activeTicker;

  const exampleQuestions = [
    `What is happening with ${displayCompany}?`,
    `Why is ${activeTicker} trending today?`,
    "Summarize the latest company news.",
    "What are the major risks?",
    "Explain the latest price movement.",
    "Compare bullish and bearish factors.",
  ];

  const selectThread = (sym: string) => {
    const clean = sym.trim().toUpperCase();
    if (!clean) return;
    setActiveTicker(clean);
    setTickerInput(clean);
    setSearchParams({ ticker: clean });
    setHasPriorAnalysis(false);
    setError(null);
  };

  const handleTickerSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (tickerInput.trim()) {
      selectThread(tickerInput);
    }
  };

  const handleRunPriorAnalysis = async () => {
    if (runningAnalysis) return;
    setRunningAnalysis(true);
    setError(null);
    try {
      await marketApi.analyzeFull(activeTicker);
      setHasPriorAnalysis(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to run AI analysis before chat."
      );
    } finally {
      setRunningAnalysis(false);
    }
  };

  const handleClearConversation = async () => {
    setError(null);
    if (settings.dataSourceMode === "api") {
      if (apiConversationId) {
        try {
          await marketApi.deleteConversation(apiConversationId);
          setApiConversationId(null);
          setApiMessages([]);
        } catch (err) {
          setError(
            err instanceof Error ? err.message : "Failed to delete conversation."
          );
        }
      }
      return;
    }
    clearTickerChat(activeTicker);
  };

  const handleSend = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setError(null);
    setSending(true);
    setPromptInput("");

    const optimisticUser: ChatMessage = {
      id: `u-${Date.now()}`,
      ticker: activeTicker,
      role: "user",
      content: trimmed,
      created_at: new Date().toISOString(),
    };

    if (settings.dataSourceMode === "api") {
      setApiMessages((prev) => [...prev, optimisticUser]);
    } else {
      appendChatMessages(activeTicker, [optimisticUser]);
    }

    try {
      const res = await marketApi.sendAssistantPrompt(
        activeTicker,
        trimmed,
        settings.dataSourceMode,
        apiConversationId
      );

      if (settings.dataSourceMode === "api") {
        setApiConversationId(res.conversationId);
        setHasPriorAnalysis(res.hasPriorAnalysis);
        if (res.messages) {
          setApiMessages(res.messages);
        }
      } else {
        const assistantMsg: ChatMessage = {
          id: `a-${Date.now() + 1}`,
          ticker: activeTicker,
          role: "assistant",
          content: res.reply,
          sources: res.sources,
          created_at: new Date().toISOString(),
        };
        appendChatMessages(activeTicker, [assistantMsg]);
      }
    } catch (err) {
      if (settings.dataSourceMode === "api") {
        setApiMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
      }
      setError(
        err instanceof Error ? err.message : "Failed to reach AI Assistant."
      );
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    handleSend(promptInput);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
            AI Research Assistant
          </h1>
          <p className="text-xs text-slate-400">
            Multi-turn financial research chatbot grounded in live market data, news, and stored AI analysis
          </p>
        </div>
        <DataModeBadge mode={settings.dataSourceMode} />
      </div>

      {error && (
        <ErrorBanner
          message={error}
          onRetry={() => setError(null)}
        />
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left Stock Selector & History Sidebar */}
        <Panel className="lg:col-span-4 xl:col-span-3">
          <PanelHeader
            title="Select Stock Context"
            subtitle="Switch symbol or enter any ticker"
            icon={<MessageSquare className="h-4 w-4" />}
          />
          <div className="space-y-3 p-3">
            <form onSubmit={handleTickerSubmit} className="flex gap-1.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={tickerInput}
                  onChange={(e) => setTickerInput(e.target.value.toUpperCase())}
                  placeholder="NSE Ticker (e.g. TCS.NS)"
                  className="w-full rounded-lg border border-slate-800 bg-surface-950 py-1.5 pl-8 pr-2 font-mono text-xs text-white placeholder-slate-500 focus:border-emerald-500/70 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                Set
              </button>
            </form>

            <div className="space-y-1.5">
              {PRESET_TICKERS.map((sym) => {
                const info = MOCK_STOCKS[sym];
                const isSelected = sym === activeTicker;
                const count =
                  settings.dataSourceMode === "api" && isSelected
                    ? apiMessages.length
                    : (chatHistoryByTicker[sym] ?? []).length;
                return (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => selectThread(sym)}
                    className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left transition ${
                      isSelected
                        ? "border-emerald-500/40 bg-emerald-500/15"
                        : "border-slate-800/80 bg-surface-950/60 hover:border-slate-700 hover:bg-surface-850"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-bold text-white">
                        {sym}
                      </div>
                      <div className="truncate text-[11px] text-slate-400">
                        {info.company_name}
                      </div>
                    </div>
                    <span className="ml-2 rounded-full bg-surface-800 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </Panel>

        {/* Main Chat Interface */}
        <Panel className="flex h-[650px] flex-col lg:col-span-8 xl:col-span-9">
          <PanelHeader
            title={`${activeTicker} — ${displayCompany}`}
            subtitle={
              settings.dataSourceMode === "mock"
                ? "Simulated context mode (enable Live Backend API in Settings for SQLite + OpenAI)"
                : hasPriorAnalysis
                ? "Grounded in live market data, news & stored AI analysis"
                : "Grounded in live market data & retrieved news"
            }
            icon={<Bot className="h-4 w-4 text-emerald-400" />}
            action={
              <div className="flex flex-wrap items-center gap-2">
                {settings.dataSourceMode === "api" && (
                  <button
                    type="button"
                    onClick={handleRunPriorAnalysis}
                    disabled={runningAnalysis}
                    className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
                  >
                    {runningAnalysis ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <BrainCircuit className="h-3 w-3" />
                    )}
                    {hasPriorAnalysis ? "Refresh AI Context" : "Generate AI Analysis"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => navigate(`/research/${activeTicker}`)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-surface-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-surface-700"
                >
                  View Chart
                  <ArrowUpRight className="h-3 w-3" />
                </button>
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearConversation}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-surface-950 px-2.5 py-1 text-[11px] font-medium text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                  >
                    <Trash2 className="h-3 w-3" />
                    Clear
                  </button>
                )}
              </div>
            }
          />

          {/* Messages Viewport */}
          <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
            {loadingHistory ? (
              <div className="flex items-center justify-center py-12 text-xs text-slate-400">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-400" />
                Loading SQLite conversation history...
              </div>
            ) : messages.length === 0 ? (
              <div className="mx-auto max-w-2xl space-y-4 pt-4">
                <div className="rounded-xl border border-slate-800 bg-surface-950/80 p-4 text-center">
                  <Sparkles className="mx-auto h-6 w-6 text-emerald-400" />
                  <h3 className="mt-2 text-sm font-semibold text-white">
                    Research {displayCompany} ({activeTicker})
                  </h3>
                  <p className="mt-1 text-xs text-slate-400">
                    Ask multi-turn questions backed by company fundamentals, price action,
                    retrieved news, and stored AI analysis—with source citations.
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Example Research Questions
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {exampleQuestions.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => handleSend(q)}
                        className="rounded-xl border border-slate-800 bg-surface-950/60 p-3 text-left text-xs text-slate-300 transition hover:border-emerald-500/40 hover:bg-surface-850 hover:text-white"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${
                    msg.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 text-xs leading-relaxed sm:max-w-[78%] ${
                      msg.role === "user"
                        ? "bg-emerald-500 font-medium text-slate-950"
                        : "border border-slate-800 bg-surface-950/90 text-slate-200"
                    }`}
                  >
                    <div className="whitespace-pre-wrap">{msg.content}</div>

                    {/* Source References */}
                    {msg.role === "assistant" &&
                      msg.sources &&
                      msg.sources.length > 0 && (
                        <div className="mt-3 border-t border-slate-800/80 pt-2.5">
                          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                            Source References
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {msg.sources.map((src, i) =>
                              src.url ? (
                                <a
                                  key={`${src.url}-${i}`}
                                  href={src.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-surface-900 px-2 py-1 text-[10px] text-slate-300 transition hover:border-emerald-500/40 hover:text-emerald-300"
                                >
                                  <span className="uppercase text-emerald-400">
                                    {src.kind === "market_data" ? "DATA" : "NEWS"}
                                  </span>
                                  <span className="max-w-[180px] truncate">
                                    {src.title}
                                  </span>
                                  <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                                </a>
                              ) : (
                                <span
                                  key={`${src.title}-${i}`}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-surface-900 px-2 py-1 text-[10px] text-slate-300"
                                >
                                  <span className="uppercase text-amber-300">
                                    AI REPORT
                                  </span>
                                  <span>{src.title}</span>
                                </span>
                              )
                            )}
                          </div>
                        </div>
                      )}

                    <div
                      className={`mt-1.5 text-[10px] ${
                        msg.role === "user" ? "text-slate-900/70" : "text-slate-500"
                      }`}
                    >
                      {new Date(msg.created_at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </div>
                  </div>
                </div>
              ))
            )}

            {sending && (
              <div className="flex w-fit items-center gap-2 rounded-xl border border-slate-800 bg-surface-950/80 px-3.5 py-2.5 text-xs text-slate-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
                Retrieving {activeTicker} context & generating response...
              </div>
            )}
          </div>

          {/* Input Bar */}
          <form
            onSubmit={handleSubmit}
            className="border-t border-slate-800/80 bg-surface-950/60 p-3.5"
          >
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder={`Ask a question or follow-up about ${activeTicker}...`}
                className="flex-1 rounded-lg border border-slate-800 bg-surface-900 px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-emerald-500/70 focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending || !promptInput.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                Send
              </button>
            </div>
          </form>
        </Panel>
      </div>
    </div>
  );
}
