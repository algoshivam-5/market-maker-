export type ChartPeriod = "1D" | "1W" | "1M" | "3M" | "6M" | "1Y";
export type BackendPeriod = "1mo" | "3mo" | "6mo" | "1y";

export type SentimentLabel = "Bullish" | "Bearish" | "Neutral";
export type NewsCategory =
  | "All"
  | "Earnings"
  | "Company announcements"
  | "Market trends"
  | "Technology"
  | "Regulations"
  | "Economic events";

export type DataSourceMode = "mock" | "api";
export type ThemePalette = "navy" | "charcoal";
export type AccentTheme = "emerald" | "amber" | "cyan";
export type DensityMode = "comfortable" | "compact";

export interface UserSettings {
  dataSourceMode: DataSourceMode;
  defaultTicker: string;
  currency: "USD" | "INR" | "EUR";
  refreshIntervalSec: 0 | 15 | 30 | 60;
  compactNumbers: boolean;
  themePalette: ThemePalette;
  accentTheme: AccentTheme;
  density: DensityMode;
  showSimulatedWatermark: boolean;
}

export interface MarketIndex {
  symbol: string;
  name: string;
  region: string;
  value: number;
  change: number;
  changePercent: number;
  sparkline: number[];
}

export type PriceStatus = "real_time" | "delayed" | "last_available";

export interface StockQuote {
  ticker: string;
  company_name: string;
  exchange: string;
  currency: string;
  sector: string;
  industry: string;
  current_price: number;
  previous_close: number;
  change: number;
  change_percent: number;
  price_status?: PriceStatus;
  market_state?: string;
  exchange_delay_minutes?: number | null;
  price_timestamp?: string | null;
  day_high: number | null;
  day_low: number | null;
  week_52_high: number | null;
  week_52_low: number | null;
  market_cap: number | null;
  pe_ratio: number | null;
  volume: number | null;
  beta: number | null;
  indicators?: {
    sma_20: number | null;
    sma_50: number | null;
    rsi_14: number | null;
  };
  summary: string;
}

export interface ExtendedStockData extends StockQuote {
  eps: number;
  dividend_yield_pct: number;
  profit_margin_pct: number;
  roe_pct: number;
  revenue_growth_pct: number;
  avg_volume: number;
  sparkline: number[];
  performance: {
    label: "1W" | "1M" | "3M" | "6M" | "YTD" | "1Y";
    returnPct: number;
  }[];
}

export interface PricePoint {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  sma_20?: number | null;
  sma_50?: number | null;
  rsi_14?: number | null;
}

export interface StockHistoryResponse {
  ticker: string;
  period: string;
  price_status?: PriceStatus;
  points: PricePoint[];
}

export interface NewsArticle {
  title: string;
  source: string;
  author?: string | null;
  url: string;
  published_at: string;
  category?: Exclude<NewsCategory, "All">;
  description: string;
  symbol?: string;
}

export interface CategorizedNewsArticle extends NewsArticle {
  id: string;
  ticker: string;
  category: Exclude<NewsCategory, "All">;
  sentiment: SentimentLabel;
  ai_impact_summary: string;
}

export interface NewsResponse {
  ticker: string;
  source_provider: "newsapi" | "yfinance" | "mock" | "none";
  page?: number;
  page_size?: number;
  total_count?: number;
  total_pages?: number;
  has_next?: boolean;
  has_prev?: boolean;
  cached?: boolean;
  articles: NewsArticle[];
}

export interface HeadlineSentiment {
  headline: string;
  sentiment: SentimentLabel;
  impact_reason: string;
}

export interface SentimentAnalysisResponse {
  ticker: string;
  overall_sentiment: SentimentLabel;
  sentiment_score: number;
  confidence: "High" | "Medium" | "Low";
  executive_summary: string;
  bullish_drivers: string[];
  bearish_drivers: string[];
  headline_breakdown: HeadlineSentiment[];
  mode: "openai" | "fallback" | "mock";
}

export interface QuantitativeRiskMetrics {
  annualized_volatility_pct: number;
  max_drawdown_pct: number;
  period_return_pct: number;
  beta: number | null;
}

export interface RiskPillar {
  category:
    | "Market & Volatility"
    | "Valuation & Financial"
    | "Competitive & Industry"
    | "Macro & Regulatory";
  severity: "Low" | "Moderate" | "Elevated" | "High";
  explanation: string;
}

export interface RiskAnalysisResponse {
  ticker: string;
  overall_risk_level: "Low" | "Moderate" | "Elevated" | "High";
  risk_score: number;
  quantitative_metrics: QuantitativeRiskMetrics;
  summary: string;
  risk_pillars: RiskPillar[];
  key_watchpoints: string[];
  mode: "openai" | "fallback" | "mock";
}

export interface ChatSourceReference {
  title: string;
  source: string;
  url: string;
  published_at: string;
  kind: "market_data" | "news" | "ai_analysis";
}

export interface ChatMessage {
  id: number | string;
  ticker: string;
  role: "user" | "assistant";
  content: string;
  sources?: ChatSourceReference[];
  created_at: string;
}

export interface ChatResponse {
  conversation_id?: number;
  ticker: string;
  reply: string;
  sources?: ChatSourceReference[];
  has_prior_analysis?: boolean;
  mode: "openai" | "fallback" | "mock";
  history: ChatMessage[];
}

export interface WatchlistItem {
  id: number;
  ticker: string;
  company_name: string;
  added_at: string;
}

export interface PortfolioHolding {
  id: string;
  ticker: string;
  company_name: string;
  sector: string;
  shares: number;
  avg_cost: number;
  current_price: number;
  day_change_pct: number;
}

export interface ComparedStockItem {
  quote: StockQuote;
  quantitative_metrics: QuantitativeRiskMetrics;
}

export interface ComparisonSeriesPoint {
  date: string;
  normalized: Record<string, number>;
  prices: Record<string, number>;
}

export interface StockCompareResponse {
  symbols: string[];
  period: string;
  items: ComparedStockItem[];
  series: ComparisonSeriesPoint[];
}
