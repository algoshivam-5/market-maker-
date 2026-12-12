import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  MOCK_PORTFOLIO_INITIAL,
  MOCK_STOCKS,
  MOCK_WATCHLIST_INITIAL,
} from "../data/mockMarketData";
import { marketApi } from "../services/api";
import type {
  ChatMessage,
  PortfolioHolding,
  UserSettings,
  WatchlistItem,
} from "../types/market";

const SETTINGS_KEY = "marketmind_india_settings_v1";
const WATCHLIST_KEY = "marketmind_india_watchlist_v1";
const PORTFOLIO_KEY = "marketmind_india_portfolio_v1";
const CHAT_KEY = "marketmind_india_chat_v1";

const DEFAULT_SETTINGS: UserSettings = {
  dataSourceMode: "mock",
  defaultTicker: "RELIANCE.NS",
  currency: "INR",
  refreshIntervalSec: 0,
  compactNumbers: true,
  themePalette: "navy",
  accentTheme: "emerald",
  density: "comfortable",
  showSimulatedWatermark: true,
};

interface AppContextValue {
  settings: UserSettings;
  updateSettings: (patch: Partial<UserSettings>) => void;
  resetSettings: () => void;

  watchlist: WatchlistItem[];
  isInWatchlist: (ticker: string) => boolean;
  toggleWatchlist: (ticker: string, companyName?: string) => void;
  removeWatchlist: (ticker: string) => void;

  holdings: PortfolioHolding[];
  addHolding: (holding: Omit<PortfolioHolding, "id">) => void;
  removeHolding: (id: string) => void;
  resetPortfolioDemo: () => void;

  chatHistoryByTicker: Record<string, ChatMessage[]>;
  appendChatMessages: (ticker: string, messages: ChatMessage[]) => void;
  clearTickerChat: (ticker: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<UserSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...loadFromStorage<Partial<UserSettings>>(SETTINGS_KEY, {}),
  }));

  const [watchlist, setWatchlist] = useState<WatchlistItem[]>(() =>
    loadFromStorage<WatchlistItem[]>(WATCHLIST_KEY, MOCK_WATCHLIST_INITIAL)
  );

  const [holdings, setHoldings] = useState<PortfolioHolding[]>(() =>
    loadFromStorage<PortfolioHolding[]>(PORTFOLIO_KEY, MOCK_PORTFOLIO_INITIAL)
  );

  const [chatHistoryByTicker, setChatHistoryByTicker] = useState<
    Record<string, ChatMessage[]>
  >(() => loadFromStorage<Record<string, ChatMessage[]>>(CHAT_KEY, {}));

  // Sync theme attributes onto <html>
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-theme", settings.themePalette);
    root.setAttribute("data-accent", settings.accentTheme);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    if (settings.dataSourceMode !== "api") {
      localStorage.setItem(WATCHLIST_KEY, JSON.stringify(watchlist));
    }
  }, [watchlist, settings.dataSourceMode]);

  useEffect(() => {
    if (settings.dataSourceMode === "api") {
      marketApi
        .getWatchlist()
        .then((items) => setWatchlist(items))
        .catch(() => {
          // Keep current state if backend unreachable
        });
    } else {
      setWatchlist(
        loadFromStorage<WatchlistItem[]>(WATCHLIST_KEY, MOCK_WATCHLIST_INITIAL)
      );
    }
  }, [settings.dataSourceMode]);

  useEffect(() => {
    localStorage.setItem(PORTFOLIO_KEY, JSON.stringify(holdings));
  }, [holdings]);

  useEffect(() => {
    localStorage.setItem(CHAT_KEY, JSON.stringify(chatHistoryByTicker));
  }, [chatHistoryByTicker]);

  const updateSettings = (patch: Partial<UserSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const resetSettings = () => {
    setSettings(DEFAULT_SETTINGS);
  };

  const isInWatchlist = (ticker: string) =>
    watchlist.some((w) => w.ticker === ticker.toUpperCase());

  const toggleWatchlist = (ticker: string, companyName?: string) => {
    const clean = ticker.trim().toUpperCase();
    const exists = watchlist.some((w) => w.ticker === clean);
    const resolvedName =
      companyName || MOCK_STOCKS[clean]?.company_name || `${clean} Corp.`;

    if (settings.dataSourceMode === "api") {
      const op = exists
        ? marketApi.removeFromWatchlist(clean)
        : marketApi.addToWatchlist(clean, resolvedName);
      op.then(() => marketApi.getWatchlist())
        .then((items) => setWatchlist(items))
        .catch(() => {
          // fallback optimistic update if backend call fails
        });
    }

    setWatchlist((prev) => {
      if (prev.some((w) => w.ticker === clean)) {
        return prev.filter((w) => w.ticker !== clean);
      }
      return [
        {
          id: Date.now(),
          ticker: clean,
          company_name: resolvedName,
          added_at: new Date().toISOString(),
        },
        ...prev,
      ];
    });
  };

  const removeWatchlist = (ticker: string) => {
    const clean = ticker.trim().toUpperCase();
    if (settings.dataSourceMode === "api") {
      marketApi
        .removeFromWatchlist(clean)
        .then(() => marketApi.getWatchlist())
        .then((items) => setWatchlist(items))
        .catch(() => {});
    }
    setWatchlist((prev) => prev.filter((w) => w.ticker !== clean));
  };

  const addHolding = (holding: Omit<PortfolioHolding, "id">) => {
    setHoldings((prev) => [
      { ...holding, id: `h-${Date.now()}` },
      ...prev,
    ]);
  };

  const removeHolding = (id: string) => {
    setHoldings((prev) => prev.filter((h) => h.id !== id));
  };

  const resetPortfolioDemo = () => {
    setHoldings(MOCK_PORTFOLIO_INITIAL);
  };

  const appendChatMessages = (ticker: string, messages: ChatMessage[]) => {
    const clean = ticker.trim().toUpperCase();
    setChatHistoryByTicker((prev) => ({
      ...prev,
      [clean]: [...(prev[clean] ?? []), ...messages],
    }));
  };

  const clearTickerChat = (ticker: string) => {
    const clean = ticker.trim().toUpperCase();
    setChatHistoryByTicker((prev) => {
      const next = { ...prev };
      delete next[clean];
      return next;
    });
  };

  return (
    <AppContext.Provider
      value={{
        settings,
        updateSettings,
        resetSettings,
        watchlist,
        isInWatchlist,
        toggleWatchlist,
        removeWatchlist,
        holdings,
        addHolding,
        removeHolding,
        resetPortfolioDemo,
        chatHistoryByTicker,
        appendChatMessages,
        clearTickerChat,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useApp must be used inside AppProvider");
  }
  return ctx;
}
