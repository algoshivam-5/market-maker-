import {
  buildMockRisk,
  buildMockSentiment,
  generateMockPriceSeries,
  MOCK_INDICES,
  MOCK_NEWS,
  MOCK_STOCKS,
} from "../data/mockMarketData";
import type {
  BackendPeriod,
  ChartPeriod,
  ChatMessage,
  ChatResponse,
  ChatSourceReference,
  DataSourceMode,
  ExtendedStockData,
  MarketIndex,
  NewsArticle,
  NewsCategory,
  NewsResponse,
  RiskAnalysisResponse,
  SentimentAnalysisResponse,
  StockCompareResponse,
  StockHistoryResponse,
  StockQuote,
  WatchlistItem,
} from "../types/market";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api";

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers || {}),
    },
    ...options,
  });

  if (!response.ok) {
    let detail = `API request failed (${response.status})`;
    try {
      const errBody = await response.json();
      if (errBody?.error?.message) {
        detail = errBody.error.message;
      } else if (errBody?.detail) {
        detail =
          typeof errBody.detail === "string"
            ? errBody.detail
            : JSON.stringify(errBody.detail);
      }
    } catch {
      // ignore JSON parse failure
    }
    throw new Error(detail);
  }

  return response.json() as Promise<T>;
}

function toBackendPeriod(period: ChartPeriod): BackendPeriod {
  switch (period) {
    case "1D":
    case "1W":
    case "1M":
      return "1mo";
    case "3M":
      return "3mo";
    case "6M":
      return "6mo";
    case "1Y":
      return "1y";
  }
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function quoteToExtended(quote: StockQuote): ExtendedStockData {
  const fallback = MOCK_STOCKS[quote.ticker] ?? MOCK_STOCKS["RELIANCE.NS"];
  return {
    ...quote,
    eps: quote.pe_ratio ? Number((quote.current_price / quote.pe_ratio).toFixed(2)) : fallback.eps,
    dividend_yield_pct: fallback.dividend_yield_pct,
    profit_margin_pct: fallback.profit_margin_pct,
    roe_pct: fallback.roe_pct,
    revenue_growth_pct: fallback.revenue_growth_pct,
    avg_volume: quote.volume ?? fallback.avg_volume,
    sparkline: fallback.sparkline,
    performance: fallback.performance,
  };
}

function enrichMockIndicators(points: { date: string; open: number; high: number; low: number; close: number; volume: number }[]) {
  return points.map((pt, idx) => {
    const sma20 =
      idx >= 19
        ? Number(
            (
              points.slice(idx - 19, idx + 1).reduce((s, p) => s + p.close, 0) /
              20
            ).toFixed(2)
          )
        : null;
    const sma50 =
      idx >= 49
        ? Number(
            (
              points.slice(idx - 49, idx + 1).reduce((s, p) => s + p.close, 0) /
              50
            ).toFixed(2)
          )
        : null;
    let rsi14: number | null = null;
    if (idx >= 14) {
      let gains = 0;
      let losses = 0;
      for (let i = idx - 13; i <= idx; i++) {
        const diff = points[i].close - points[i - 1].close;
        if (diff > 0) gains += diff;
        else losses -= diff;
      }
      const rs = losses === 0 ? 100 : gains / losses;
      rsi14 = Number((losses === 0 ? 100 : 100 - 100 / (1 + rs)).toFixed(2));
    }
    return { ...pt, sma_20: sma20, sma_50: sma50, rsi_14: rsi14 };
  });
}

export const marketApi = {
  // Direct FastAPI endpoints (API integration-ready)
  getMarketOverview: async (): Promise<MarketIndex[]> => {
    const res = await request<{
      indices: {
        symbol: string;
        name: string;
        region: string;
        price: number;
        change: number;
        change_percent: number;
      }[];
    }>("/market/overview");
    return res.indices.map((i) => ({
      symbol: i.symbol,
      name: i.name,
      region: i.region,
      value: i.price,
      change: i.change,
      changePercent: i.change_percent,
      sparkline: [i.price - i.change, i.price - i.change * 0.5, i.price],
    }));
  },

  searchStocks: async (
    query: string,
    mode: DataSourceMode
  ): Promise<{ symbol: string; name: string; exchange: string }[]> => {
    const clean = query.trim();
    if (!clean) return [];
    if (mode === "api") {
      const res = await request<{
        results: { symbol: string; short_name: string; long_name: string; exchange: string }[];
      }>(`/stocks/search?q=${encodeURIComponent(clean)}&limit=8`);
      return res.results.map((r) => ({
        symbol: r.symbol,
        name: r.long_name || r.short_name,
        exchange: r.exchange,
      }));
    }
    const lower = clean.toLowerCase();
    return Object.values(MOCK_STOCKS)
      .filter(
        (s) =>
          s.ticker.toLowerCase().includes(lower) ||
          s.company_name.toLowerCase().includes(lower)
      )
      .map((s) => ({
        symbol: s.ticker,
        name: s.company_name,
        exchange: s.exchange,
      }));
  },

  getQuote: async (ticker: string): Promise<StockQuote> => {
    const raw = await request<StockQuote & { symbol?: string }>(
      `/stocks/${encodeURIComponent(ticker)}`
    );
    return { ...raw, ticker: raw.ticker || raw.symbol || ticker.toUpperCase() };
  },

  getHistory: (ticker: string, period: BackendPeriod) =>
    request<StockHistoryResponse>(
      `/stocks/${encodeURIComponent(ticker)}/history?period=${period}`
    ),

  getNews: (ticker: string) =>
    request<NewsResponse>(`/news/${encodeURIComponent(ticker)}`),

  analyzeFull: async (
    ticker: string
  ): Promise<{
    sentiment: SentimentAnalysisResponse;
    risk: RiskAnalysisResponse;
  }> => {
    const res = await request<{
      company: string;
      symbol: string;
      summary: string;
      sentiment: "Positive" | "Negative" | "Neutral";
      sentiment_rationale: string;
      bullish_factors: string[];
      bearish_factors: string[];
      key_risks: string[];
      news_insights: {
        title: string;
        sentiment: "Positive" | "Negative" | "Neutral";
        rationale: string;
        source: string;
        url: string;
      }[];
      historical_context: string;
      data_limitations: string[];
      disclaimer: string;
      quantitative_metrics: RiskAnalysisResponse["quantitative_metrics"];
    }>("/ai/analyze", {
      method: "POST",
      body: JSON.stringify({ symbol: ticker, analysis_type: "full" }),
    });

    const mapSentiment = (s: "Positive" | "Negative" | "Neutral") =>
      s === "Positive" ? "Bullish" : s === "Negative" ? "Bearish" : "Neutral";
    const score =
      res.sentiment === "Positive" ? 72 : res.sentiment === "Negative" ? 32 : 50;
    const vol = res.quantitative_metrics.annualized_volatility_pct;
    const riskScore = Math.min(95, Math.max(15, Math.round(vol * 1.1 + res.quantitative_metrics.max_drawdown_pct * 0.6)));
    const riskLevel =
      riskScore >= 70 ? "High" : riskScore >= 50 ? "Elevated" : riskScore >= 30 ? "Moderate" : "Low";

    return {
      sentiment: {
        ticker: res.symbol,
        overall_sentiment: mapSentiment(res.sentiment),
        sentiment_score: score,
        confidence: res.news_insights.length >= 3 ? "High" : "Medium",
        executive_summary: `${res.summary}\n\n${res.sentiment_rationale}`,
        bullish_drivers: res.bullish_factors,
        bearish_drivers: res.bearish_factors,
        headline_breakdown: res.news_insights.map((n) => ({
          headline: n.title,
          sentiment: mapSentiment(n.sentiment),
          impact_reason: `${n.rationale} (${n.source})`,
        })),
        mode: "openai",
      },
      risk: {
        ticker: res.symbol,
        overall_risk_level: riskLevel,
        risk_score: riskScore,
        quantitative_metrics: res.quantitative_metrics,
        summary: `${res.historical_context}\n\n${res.disclaimer}`,
        risk_pillars: res.key_risks.slice(0, 4).map((r, idx) => ({
          category: (
            [
              "Market & Volatility",
              "Valuation & Financial",
              "Competitive & Industry",
              "Macro & Regulatory",
            ] as const
          )[idx % 4],
          severity: riskLevel,
          explanation: r,
        })),
        key_watchpoints: res.data_limitations.length
          ? res.data_limitations
          : ["Monitor quarterly earnings & margin trends"],
        mode: "openai",
      },
    };
  },

  analyzeSentiment: async (ticker: string): Promise<SentimentAnalysisResponse> => {
    const { sentiment } = await marketApi.analyzeFull(ticker);
    return sentiment;
  },

  analyzeRisk: async (ticker: string): Promise<RiskAnalysisResponse> => {
    const { risk } = await marketApi.analyzeFull(ticker);
    return risk;
  },

  getChatHistory: async (ticker: string): Promise<{ conversationId: number | null; messages: ChatMessage[] }> => {
    const convos = await request<
      {
        id: number;
        symbol: string;
        messages: {
          id: number;
          role: "user" | "assistant";
          content: string;
          sources?: ChatSourceReference[];
          created_at: string;
        }[];
      }[]
    >(`/ai/conversations?symbol=${encodeURIComponent(ticker)}`);
    const latest = convos[0];
    if (!latest) return { conversationId: null, messages: [] };
    return {
      conversationId: latest.id,
      messages: latest.messages.map((m) => ({
        id: m.id,
        ticker: latest.symbol,
        role: m.role,
        content: m.content,
        sources: m.sources ?? [],
        created_at: m.created_at,
      })),
    };
  },

  deleteConversation: (conversationId: number) =>
    request<{ status: string; conversation_id: string }>(
      `/ai/conversations/${conversationId}`,
      { method: "DELETE" }
    ),

  sendChatMessage: async (
    ticker: string,
    message: string,
    conversationId?: number | null
  ): Promise<ChatResponse> => {
    const res = await request<{
      conversation_id: number;
      symbol: string;
      reply: string;
      sources: ChatSourceReference[];
      has_prior_analysis: boolean;
      messages: {
        id: number;
        role: "user" | "assistant";
        content: string;
        sources?: ChatSourceReference[];
        created_at: string;
      }[];
    }>("/ai/chat", {
      method: "POST",
      body: JSON.stringify({
        symbol: ticker,
        message,
        ...(conversationId ? { conversation_id: conversationId } : {}),
      }),
    });
    return {
      conversation_id: res.conversation_id,
      ticker: res.symbol,
      reply: res.reply,
      sources: res.sources,
      has_prior_analysis: res.has_prior_analysis,
      mode: "openai",
      history: res.messages.map((m) => ({
        id: m.id,
        ticker: res.symbol,
        role: m.role,
        content: m.content,
        sources: m.sources ?? [],
        created_at: m.created_at,
      })),
    };
  },

  ensureDefaultWatchlistId: async (): Promise<number> => {
    const lists = await request<{ id: number }[]>("/watchlists");
    if (lists.length > 0) return lists[0].id;
    const created = await request<{ id: number }>("/watchlists", {
      method: "POST",
      body: JSON.stringify({
        name: "Primary Watchlist",
        description: "Default MarketMind AI watchlist",
      }),
    });
    return created.id;
  },

  getWatchlist: async (): Promise<WatchlistItem[]> => {
    const lists = await request<
      { id: number; stocks: { id: number; symbol: string; company_name: string; added_at: string }[] }[]
    >("/watchlists");
    return (lists[0]?.stocks ?? []).map((s) => ({
      id: s.id,
      ticker: s.symbol,
      company_name: s.company_name,
      added_at: s.added_at,
    }));
  },

  addToWatchlist: async (ticker: string, company_name: string) => {
    const id = await marketApi.ensureDefaultWatchlistId();
    return request<WatchlistItem>(`/watchlists/${id}/stocks`, {
      method: "POST",
      body: JSON.stringify({ symbol: ticker, company_name }),
    });
  },

  removeFromWatchlist: async (ticker: string) => {
    const id = await marketApi.ensureDefaultWatchlistId();
    return request<{ status: string; symbol: string }>(
      `/watchlists/${id}/stocks/${encodeURIComponent(ticker)}`,
      { method: "DELETE" }
    );
  },

  fetchMarketOverview: async (
    mode: DataSourceMode
  ): Promise<{ indices: MarketIndex[]; isSimulated: boolean }> => {
    if (mode === "api") {
      const indices = await marketApi.getMarketOverview();
      return { indices, isSimulated: false };
    }
    return { indices: MOCK_INDICES, isSimulated: true };
  },

  // Unified Mode-Aware Fetchers (Mock Demo vs Live FastAPI Backend)
  async fetchStockBundle(
    ticker: string,
    period: ChartPeriod,
    mode: DataSourceMode
  ): Promise<{
    stock: ExtendedStockData;
    history: StockHistoryResponse;
    news: NewsResponse;
    isSimulated: boolean;
  }> {
    const raw = ticker.trim().toUpperCase();
    const clean =
      raw.includes(".") || raw.startsWith("^") ? raw : `${raw}.NS`;

    if (mode === "api") {
      const [quote, history, news] = await Promise.all([
        this.getQuote(clean),
        this.getHistory(clean, toBackendPeriod(period)),
        this.getNews(clean).catch(
          (): NewsResponse => ({
            ticker: clean,
            source_provider: "none",
            articles: [],
          })
        ),
      ]);
      return {
        stock: quoteToExtended(quote),
        history,
        news,
        isSimulated: false,
      };
    }

    await delay(260);
    const stock = MOCK_STOCKS[clean];
    if (!stock) {
      throw new Error(
        `Ticker "${clean}" not found in simulated NSE dataset. Try RELIANCE.NS, TCS.NS, HDFCBANK.NS, INFY.NS, ICICIBANK.NS, or SBIN.NS (or enable Live Backend API in Settings).`
      );
    }

    const points = enrichMockIndicators(generateMockPriceSeries(clean, period));
    const lastPt = points[points.length - 1];
    const enrichedStock: ExtendedStockData = {
      ...stock,
      price_status: "last_available",
      indicators: {
        sma_20: lastPt?.sma_20 ?? null,
        sma_50: lastPt?.sma_50 ?? null,
        rsi_14: lastPt?.rsi_14 ?? null,
      },
    };
    const matchingNews = MOCK_NEWS.filter((n) => n.ticker === clean);
    const articles = (matchingNews.length > 0 ? matchingNews : MOCK_NEWS.slice(0, 4)).map(
      (n) => ({
        title: n.title,
        source: n.source,
        url: n.url,
        published_at: n.published_at,
        description: n.description,
      })
    );

    return {
      stock: enrichedStock,
      history: { ticker: clean, period, points },
      news: { ticker: clean, source_provider: "mock", articles },
      isSimulated: true,
    };
  },

  async fetchAiAnalysis(
    ticker: string,
    mode: DataSourceMode
  ): Promise<{
    sentiment: SentimentAnalysisResponse;
    risk: RiskAnalysisResponse;
    isSimulated: boolean;
  }> {
    const clean = ticker.trim().toUpperCase();
    if (mode === "api") {
      const { sentiment, risk } = await this.analyzeFull(clean);
      return { sentiment, risk, isSimulated: false };
    }

    await delay(320);
    return {
      sentiment: buildMockSentiment(clean),
      risk: buildMockRisk(clean),
      isSimulated: true,
    };
  },

  async fetchNewsFeed(params: {
    mode: DataSourceMode;
    symbol?: string;
    category?: NewsCategory;
    fromDate?: string;
    toDate?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{
    provider: "newsapi" | "yfinance" | "mock";
    page: number;
    pageSize: number;
    totalCount: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
    cached: boolean;
    isSimulated: boolean;
    articles: NewsArticle[];
  }> {
    const page = params.page ?? 1;
    const pageSize = params.pageSize ?? 6;
    const cleanSymbol = params.symbol?.trim().toUpperCase() || "";

    if (params.mode === "api") {
      const search = new URLSearchParams({
        page: String(page),
        page_size: String(pageSize),
      });
      if (params.category && params.category !== "All") {
        search.set("category", params.category);
      }
      if (params.fromDate) search.set("from_date", params.fromDate);
      if (params.toDate) search.set("to_date", params.toDate);

      const endpoint = cleanSymbol
        ? `/news/${encodeURIComponent(cleanSymbol)}?${search.toString()}`
        : `/news?${search.toString()}`;

      const res = await request<{
        provider: "newsapi" | "yfinance";
        page: number;
        page_size: number;
        total_count: number;
        total_pages: number;
        has_next: boolean;
        has_prev: boolean;
        cached: boolean;
        articles: NewsArticle[];
      }>(endpoint);

      return {
        provider: res.provider,
        page: res.page,
        pageSize: res.page_size,
        totalCount: res.total_count,
        totalPages: res.total_pages,
        hasNext: res.has_next,
        hasPrev: res.has_prev,
        cached: res.cached,
        isSimulated: false,
        articles: res.articles,
      };
    }

    await delay(200);
    const filtered = MOCK_NEWS.filter((item) => {
      if (cleanSymbol && item.ticker !== cleanSymbol) return false;
      if (params.category && params.category !== "All" && item.category !== params.category) {
        return false;
      }
      const pubDay = item.published_at.slice(0, 10);
      if (params.fromDate && pubDay < params.fromDate) return false;
      if (params.toDate && pubDay > params.toDate) return false;
      return true;
    });

    const totalCount = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const start = (page - 1) * pageSize;
    const paged = filtered.slice(start, start + pageSize);

    return {
      provider: "mock",
      page,
      pageSize,
      totalCount,
      totalPages,
      hasNext: page < totalPages && totalCount > 0,
      hasPrev: page > 1 && totalCount > 0,
      cached: false,
      isSimulated: true,
      articles: paged.map((n) => ({
        title: n.title,
        source: n.source,
        author: n.author ?? null,
        url: n.url,
        published_at: n.published_at,
        category: n.category,
        description: n.description,
        symbol: n.ticker,
      })),
    };
  },

  async sendAssistantPrompt(
    ticker: string,
    message: string,
    mode: DataSourceMode,
    conversationId?: number | null
  ): Promise<{
    conversationId: number | null;
    reply: string;
    sources: ChatSourceReference[];
    hasPriorAnalysis: boolean;
    messages?: ChatMessage[];
    isSimulated: boolean;
  }> {
    const clean = ticker.trim().toUpperCase();
    if (mode === "api") {
      const res = await this.sendChatMessage(clean, message, conversationId);
      return {
        conversationId: res.conversation_id ?? null,
        reply: res.reply,
        sources: res.sources ?? [],
        hasPriorAnalysis: Boolean(res.has_prior_analysis),
        messages: res.history,
        isSimulated: false,
      };
    }

    await delay(420);
    const stock = MOCK_STOCKS[clean] ?? MOCK_STOCKS["RELIANCE.NS"];
    const relatedNews = MOCK_NEWS.filter((n) => n.ticker === stock.ticker).slice(0, 2);
    const simulatedSources: ChatSourceReference[] = [
      ...relatedNews.map((n) => ({
        title: n.title,
        source: n.source,
        url: n.url,
        published_at: n.published_at,
        kind: "news" as const,
      })),
      {
        title: `${stock.ticker} Simulated Quote Snapshot`,
        source: "MarketMind Demo Feed",
        url: `https://finance.yahoo.com/quote/${stock.ticker}`,
        published_at: "2026-12-11T16:00:00Z",
        kind: "market_data",
      },
    ];

    const lower = message.toLowerCase();
    if (lower.includes("risk") || lower.includes("volatility")) {
      return {
        conversationId: null,
        isSimulated: true,
        sources: simulatedSources,
        hasPriorAnalysis: false,
        reply: `[Simulated Research Note — ${stock.ticker}]\n\n• Volatility Profile: Beta of ${stock.beta} implies ${
          (stock.beta || 1) > 1.3 ? "elevated" : "moderate"
        } sensitivity to macro rate moves.\n• Valuation Cushion: Trailing P/E is ${
          stock.pe_ratio
        }x against ${stock.revenue_growth_pct}% revenue growth.\n• Key Watchpoint: Monitor quarterly operating margins (${
          stock.profit_margin_pct
        }% baseline) and 52-week support near ₹${stock.week_52_low}.\n\nNote: Informational simulated analysis only; not financial advice.`,
      };
    }

    if (lower.includes("news") || lower.includes("trending") || lower.includes("happening")) {
      const newsSummary = relatedNews.length
        ? relatedNews.map((n) => `• ${n.title} (${n.sentiment}) — ${n.ai_impact_summary}`).join("\n")
        : "• No ticker-specific headlines in simulated dataset.";
      return {
        conversationId: null,
        isSimulated: true,
        sources: simulatedSources,
        hasPriorAnalysis: false,
        reply: `[Simulated News & Price Brief — ${stock.company_name} (${stock.ticker})]\n\n• Session Price: ₹${stock.current_price} (${stock.change_percent >= 0 ? "+" : ""}${stock.change_percent}%)\n${newsSummary}\n\nNote: Switch Data Source to "Live Backend API" in Settings for real-time SQLite-backed OpenAI responses.`,
      };
    }

    return {
      conversationId: null,
      isSimulated: true,
      sources: simulatedSources,
      hasPriorAnalysis: false,
      reply: `[Simulated Analyst Brief — ${stock.company_name} (${stock.ticker})]\n\n• Bullish Factors: ${stock.profit_margin_pct}% net margin, ${stock.revenue_growth_pct}% revenue growth, and positioning in ${stock.industry}.\n• Bearish Factors: Valuation sensitivity at ${stock.pe_ratio}x P/E and sector competition.\n• Recent Price Context: 3M return is ${
        stock.performance.find((p) => p.label === "3M")?.returnPct ?? 0
      }%.\n\nNote: Informational simulated analysis only; not personalized investment advice.`,
    };
  },

  async compareStocks(
    symbols: string[],
    period: BackendPeriod,
    mode: DataSourceMode
  ): Promise<{ data: StockCompareResponse; isSimulated: boolean }> {
    const cleanSymbols = Array.from(
      new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))
    );
    if (cleanSymbols.length < 2 || cleanSymbols.length > 4) {
      throw new Error("Select between 2 and 4 Indian stocks to compare.");
    }

    if (mode === "api") {
      const raw = await request<{
        symbols: string[];
        period: string;
        items: {
          quote: StockQuote & { symbol?: string };
          quantitative_metrics: StockCompareResponse["items"][number]["quantitative_metrics"];
        }[];
        series: StockCompareResponse["series"];
      }>(
        `/stocks/compare?symbols=${encodeURIComponent(cleanSymbols.join(","))}&period=${period}`
      );
      return {
        isSimulated: false,
        data: {
          symbols: raw.symbols,
          period: raw.period,
          items: raw.items.map((item) => ({
            quote: {
              ...item.quote,
              ticker: item.quote.ticker || item.quote.symbol || "",
            },
            quantitative_metrics: item.quantitative_metrics,
          })),
          series: raw.series,
        },
      };
    }

    await delay(260);
    const chartPeriodMap: Record<BackendPeriod, ChartPeriod> = {
      "1mo": "1M",
      "3mo": "3M",
      "6mo": "6M",
      "1y": "1Y",
    };

    const items = cleanSymbols.map((sym) => {
      const stock = MOCK_STOCKS[sym];
      if (!stock) {
        throw new Error(
          `Ticker "${sym}" not found in simulated NSE dataset. Switch to Live Backend API in Settings to compare any NSE/BSE stock.`
        );
      }
      const risk = buildMockRisk(sym);
      const pts = enrichMockIndicators(
        generateMockPriceSeries(sym, chartPeriodMap[period])
      );
      const lastPt = pts[pts.length - 1];
      return {
        quote: {
          ...stock,
          price_status: "last_available" as const,
          indicators: {
            sma_20: lastPt?.sma_20 ?? null,
            sma_50: lastPt?.sma_50 ?? null,
            rsi_14: lastPt?.rsi_14 ?? null,
          },
        },
        quantitative_metrics: risk.quantitative_metrics,
        points: pts,
      };
    });

    const basePrices: Record<string, number> = {};
    const dates = items[0].points.map((p) => p.date);
    const series = dates.map((d, idx) => {
      const prices: Record<string, number> = {};
      const normalized: Record<string, number> = {};
      items.forEach((it) => {
        const pt = it.points[idx];
        if (!pt) return;
        const sym = it.quote.ticker;
        if (!basePrices[sym]) basePrices[sym] = pt.close;
        prices[sym] = pt.close;
        normalized[sym] = Number(((pt.close / basePrices[sym]) * 100).toFixed(2));
      });
      return { date: d, normalized, prices };
    });

    return {
      isSimulated: true,
      data: {
        symbols: cleanSymbols,
        period,
        items: items.map(({ quote, quantitative_metrics }) => ({
          quote,
          quantitative_metrics,
        })),
        series,
      },
    };
  },
};
