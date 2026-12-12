import type {
  CategorizedNewsArticle,
  ChartPeriod,
  ExtendedStockData,
  MarketIndex,
  PortfolioHolding,
  PricePoint,
  RiskAnalysisResponse,
  SentimentAnalysisResponse,
  WatchlistItem,
} from "../types/market";

/**
 * Clearly labeled simulated Indian stock market (NSE/BSE) demo data.
 * Never presented as live exchange feeds.
 */

export const MOCK_INDICES: MarketIndex[] = [
  {
    symbol: "^NSEI",
    name: "NIFTY 50",
    region: "India NSE",
    value: 25719.45,
    change: 142.8,
    changePercent: 0.56,
    sparkline: [25390, 25440, 25410, 25510, 25580, 25615, 25680, 25719],
  },
  {
    symbol: "^BSESN",
    name: "BSE SENSEX",
    region: "India BSE",
    value: 83839.77,
    change: 468.25,
    changePercent: 0.56,
    sparkline: [82910, 83080, 83140, 83300, 83420, 83510, 83690, 83839],
  },
  {
    symbol: "^NSEBANK",
    name: "NIFTY BANK",
    region: "NSE Banking",
    value: 63869.55,
    change: 394.1,
    changePercent: 0.62,
    sparkline: [62980, 63110, 63240, 63380, 63490, 63610, 63740, 63869],
  },
  {
    symbol: "^CNXIT",
    name: "NIFTY IT",
    region: "NSE IT",
    value: 34495.1,
    change: -182.4,
    changePercent: -0.53,
    sparkline: [34880, 34810, 34760, 34690, 34640, 34580, 34540, 34495],
  },
  {
    symbol: "^INDIAVIX",
    name: "INDIA VIX",
    region: "NSE Volatility",
    value: 14.52,
    change: -0.48,
    changePercent: -3.2,
    sparkline: [16.1, 15.8, 15.5, 15.2, 15.0, 14.9, 14.7, 14.52],
  },
];

export const MOCK_STOCKS: Record<string, ExtendedStockData> = {
  "RELIANCE.NS": {
    ticker: "RELIANCE.NS",
    company_name: "Reliance Industries Limited",
    exchange: "NSE",
    currency: "INR",
    sector: "Energy & Conglomerate",
    industry: "Oil-to-Chemicals, Jio Digital & Retail",
    current_price: 1284.7,
    previous_close: 1278.8,
    change: 5.9,
    change_percent: 0.46,
    day_high: 1291.4,
    day_low: 1274.2,
    week_52_high: 1608.8,
    week_52_low: 1156.0,
    market_cap: 17380000000000,
    pe_ratio: 25.4,
    volume: 11240000,
    avg_volume: 12800000,
    beta: 1.06,
    eps: 50.58,
    dividend_yield_pct: 0.39,
    profit_margin_pct: 8.1,
    roe_pct: 9.6,
    revenue_growth_pct: 7.4,
    summary:
      "Reliance Industries is India's largest private-sector conglomerate spanning Oil-to-Chemicals (O2C), Reliance Jio telecom/digital services, Reliance Retail, and New Energy gigafactories.",
    sparkline: [1248, 1254, 1261, 1268, 1272, 1276, 1279, 1284.7],
    performance: [
      { label: "1W", returnPct: 1.12 },
      { label: "1M", returnPct: 2.85 },
      { label: "3M", returnPct: -3.4 },
      { label: "6M", returnPct: -6.1 },
      { label: "YTD", returnPct: 5.9 },
      { label: "1Y", returnPct: 8.4 },
    ],
  },
  "TCS.NS": {
    ticker: "TCS.NS",
    company_name: "Tata Consultancy Services Limited",
    exchange: "NSE",
    currency: "INR",
    sector: "Information Technology",
    industry: "IT Services & Enterprise Consulting",
    current_price: 2646.6,
    previous_close: 2670.1,
    change: -23.5,
    change_percent: -0.88,
    day_high: 2678.0,
    day_low: 2638.4,
    week_52_high: 3592.0,
    week_52_low: 2512.0,
    market_cap: 9570000000000,
    pe_ratio: 21.8,
    volume: 2840000,
    avg_volume: 2610000,
    beta: 0.78,
    eps: 121.4,
    dividend_yield_pct: 2.15,
    profit_margin_pct: 19.4,
    roe_pct: 51.2,
    revenue_growth_pct: 5.8,
    summary:
      "Tata Consultancy Services (TCS) is India's flagship IT services, cloud transformation, and enterprise AI consulting firm operating across BFSI, manufacturing, and retail verticals globally.",
    sparkline: [2720, 2705, 2690, 2684, 2678, 2671, 2664, 2646.6],
    performance: [
      { label: "1W", returnPct: -1.42 },
      { label: "1M", returnPct: -3.1 },
      { label: "3M", returnPct: -7.8 },
      { label: "6M", returnPct: -11.4 },
      { label: "YTD", returnPct: -8.6 },
      { label: "1Y", returnPct: -10.2 },
    ],
  },
  "HDFCBANK.NS": {
    ticker: "HDFCBANK.NS",
    company_name: "HDFC Bank Limited",
    exchange: "NSE",
    currency: "INR",
    sector: "Financial Services",
    industry: "Private Sector Banking",
    current_price: 867.65,
    previous_close: 854.0,
    change: 13.65,
    change_percent: 1.6,
    day_high: 871.2,
    day_low: 853.1,
    week_52_high: 965.0,
    week_52_low: 738.5,
    market_cap: 13210000000000,
    pe_ratio: 18.6,
    volume: 19450000,
    avg_volume: 17600000,
    beta: 0.94,
    eps: 46.65,
    dividend_yield_pct: 1.12,
    profit_margin_pct: 22.8,
    roe_pct: 15.9,
    revenue_growth_pct: 14.2,
    summary:
      "HDFC Bank is India's largest private-sector bank by assets and market capitalization, offering retail banking, corporate credit, treasury, and wealth management services.",
    sparkline: [834, 839, 842, 846, 850, 852, 854, 867.65],
    performance: [
      { label: "1W", returnPct: 2.35 },
      { label: "1M", returnPct: 4.9 },
      { label: "3M", returnPct: 7.4 },
      { label: "6M", returnPct: 11.8 },
      { label: "YTD", returnPct: 14.6 },
      { label: "1Y", returnPct: 17.2 },
    ],
  },
  "INFY.NS": {
    ticker: "INFY.NS",
    company_name: "Infosys Limited",
    exchange: "NSE",
    currency: "INR",
    sector: "Information Technology",
    industry: "Digital & AI Consulting",
    current_price: 1204.0,
    previous_close: 1228.0,
    change: -24.0,
    change_percent: -1.95,
    day_high: 1231.5,
    day_low: 1198.2,
    week_52_high: 1640.0,
    week_52_low: 1142.0,
    market_cap: 4990000000000,
    pe_ratio: 19.7,
    volume: 8920000,
    avg_volume: 7450000,
    beta: 0.85,
    eps: 61.12,
    dividend_yield_pct: 2.65,
    profit_margin_pct: 16.5,
    roe_pct: 31.8,
    revenue_growth_pct: 5.1,
    summary:
      "Infosys delivers enterprise cloud, Topaz generative AI platforms, and digital engineering services to Fortune 500 clients across North America, Europe, and India.",
    sparkline: [1265, 1258, 1249, 1244, 1236, 1230, 1228, 1204.0],
    performance: [
      { label: "1W", returnPct: -2.4 },
      { label: "1M", returnPct: -4.8 },
      { label: "3M", returnPct: -9.1 },
      { label: "6M", returnPct: -12.3 },
      { label: "YTD", returnPct: -10.5 },
      { label: "1Y", returnPct: -8.9 },
    ],
  },
  "ICICIBANK.NS": {
    ticker: "ICICIBANK.NS",
    company_name: "ICICI Bank Limited",
    exchange: "NSE",
    currency: "INR",
    sector: "Financial Services",
    industry: "Private Sector Banking",
    current_price: 1674.0,
    previous_close: 1660.0,
    change: 14.0,
    change_percent: 0.84,
    day_high: 1682.5,
    day_low: 1656.0,
    week_52_high: 1745.0,
    week_52_low: 1280.0,
    market_cap: 11810000000000,
    pe_ratio: 22.1,
    volume: 10120000,
    avg_volume: 9800000,
    beta: 0.91,
    eps: 75.75,
    dividend_yield_pct: 0.6,
    profit_margin_pct: 24.1,
    roe_pct: 18.4,
    revenue_growth_pct: 15.8,
    summary:
      "ICICI Bank is one of India's top private-sector banks known for strong retail/SME loan growth, industry-leading asset quality, and digital payments ecosystem.",
    sparkline: [1620, 1628, 1635, 1642, 1649, 1654, 1660, 1674.0],
    performance: [
      { label: "1W", returnPct: 1.9 },
      { label: "1M", returnPct: 5.4 },
      { label: "3M", returnPct: 11.2 },
      { label: "6M", returnPct: 16.8 },
      { label: "YTD", returnPct: 21.4 },
      { label: "1Y", returnPct: 25.1 },
    ],
  },
  "SBIN.NS": {
    ticker: "SBIN.NS",
    company_name: "State Bank of India",
    exchange: "NSE",
    currency: "INR",
    sector: "Financial Services",
    industry: "Public Sector Banking",
    current_price: 1141.0,
    previous_close: 1130.5,
    change: 10.5,
    change_percent: 0.93,
    day_high: 1147.8,
    day_low: 1126.4,
    week_52_high: 1198.0,
    week_52_low: 790.0,
    market_cap: 10180000000000,
    pe_ratio: 13.4,
    volume: 14800000,
    avg_volume: 13900000,
    beta: 1.12,
    eps: 85.15,
    dividend_yield_pct: 1.21,
    profit_margin_pct: 16.9,
    roe_pct: 17.8,
    revenue_growth_pct: 12.6,
    summary:
      "State Bank of India (SBI) is India's largest commercial bank by deposits, branch reach, and domestic corporate & retail credit market share.",
    sparkline: [1095, 1102, 1108, 1116, 1121, 1126, 1130.5, 1141.0],
    performance: [
      { label: "1W", returnPct: 2.1 },
      { label: "1M", returnPct: 6.2 },
      { label: "3M", returnPct: 13.5 },
      { label: "6M", returnPct: 19.7 },
      { label: "YTD", returnPct: 28.4 },
      { label: "1Y", returnPct: 33.8 },
    ],
  },
};

export function generateMockPriceSeries(
  ticker: string,
  period: ChartPeriod
): PricePoint[] {
  const stock = MOCK_STOCKS[ticker.toUpperCase()] ?? MOCK_STOCKS["RELIANCE.NS"];
  const pointCountMap: Record<ChartPeriod, number> = {
    "1D": 24,
    "1W": 7,
    "1M": 22,
    "3M": 63,
    "6M": 126,
    "1Y": 252,
  };
  const count = pointCountMap[period];
  const endPrice = stock.current_price;
  const volScale = stock.beta ? stock.beta * 0.011 : 0.012;

  let seed =
    ticker.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0) + count * 17;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const closes: number[] = new Array(count).fill(endPrice);
  for (let i = count - 2; i >= 0; i--) {
    const drift = stock.change_percent >= 0 ? 0.0007 : -0.0004;
    const shock = (rand() - 0.48) * volScale * 2;
    closes[i] = Math.max(50, closes[i + 1] / (1 + drift + shock));
  }

  const now = new Date("2026-12-11T15:30:00+05:30");
  return closes.map((close, idx) => {
    const d = new Date(now);
    if (period === "1D") {
      d.setHours(now.getHours() - (count - 1 - idx));
    } else {
      d.setDate(now.getDate() - (count - 1 - idx));
    }
    const spread = close * 0.009;
    const open = Number((close + (rand() - 0.5) * spread).toFixed(2));
    const high = Number((Math.max(open, close) + rand() * spread).toFixed(2));
    const low = Number((Math.min(open, close) - rand() * spread).toFixed(2));
    const volume = Math.round((stock.avg_volume || 10000000) * (0.7 + rand() * 0.6));

    return {
      date:
        period === "1D"
          ? d.toISOString().slice(11, 16)
          : d.toISOString().slice(0, 10),
      open,
      high,
      low,
      close: Number(close.toFixed(2)),
      volume,
    };
  });
}

export const MOCK_NEWS: CategorizedNewsArticle[] = [
  {
    id: "in1",
    ticker: "HDFCBANK.NS",
    title: "HDFC Bank Credit-Deposit Ratio Improves as Retail Deposit Mobilization Accelerates",
    source: "Dalal Street Wire (Simulated)",
    author: "Mumbai Banking Desk",
    url: "https://finance.yahoo.com/quote/HDFCBANK.NS",
    published_at: "2026-12-11T14:45:00+05:30",
    description:
      "Sequential CASA growth and steady net interest margins buoyed institutional sentiment across private-sector Indian lenders.",
    category: "Earnings",
    sentiment: "Bullish",
    ai_impact_summary:
      "Supports NIM stability and healthy loan-book expansion ahead of Q3 results.",
  },
  {
    id: "in2",
    ticker: "RELIANCE.NS",
    title: "Reliance Jio Expands Enterprise 5G & Sovereign AI Cloud Infrastructure Across India",
    source: "India Markets Desk (Simulated)",
    author: "Corporate Bureau",
    url: "https://finance.yahoo.com/quote/RELIANCE.NS",
    published_at: "2026-12-11T13:15:00+05:30",
    description:
      "New AI-ready data center capacity in Gujarat aims to capture domestic enterprise compute demand.",
    category: "Technology",
    sentiment: "Bullish",
    ai_impact_summary:
      "Strengthens Jio digital services ARPU and long-term non-O2C EBITDA mix.",
  },
  {
    id: "in3",
    ticker: "TCS.NS",
    title: "Indian IT Majors See Cautious US Discretionary Tech Spend Near Term",
    source: "Tech Equity Brief (Simulated)",
    author: "Bengaluru Tech Desk",
    url: "https://finance.yahoo.com/quote/TCS.NS",
    published_at: "2026-12-11T11:20:00+05:30",
    description:
      "Client budget renewals in North American BFSI remain selective while GenAI pilot deals scale gradually.",
    category: "Market trends",
    sentiment: "Bearish",
    ai_impact_summary:
      "Keeps near-term constant-currency revenue guidance under close watch.",
  },
  {
    id: "in4",
    ticker: "SBIN.NS",
    title: "RBI Maintains Accommodative Liquidity Stance Amid Moderating Core Inflation",
    source: "Macro India Brief (Simulated)",
    author: "Policy & Rates Desk",
    url: "https://finance.yahoo.com/quote/SBIN.NS",
    published_at: "2026-12-10T17:30:00+05:30",
    description:
      "Reserve Bank of India liquidity operations eased overnight money-market rates, aiding PSU and private banks.",
    category: "Economic events",
    sentiment: "Bullish",
    ai_impact_summary:
      "Lower funding costs support treasury gains and corporate credit off-take.",
  },
  {
    id: "in5",
    ticker: "ICICIBANK.NS",
    title: "SEBI Tightens Retail Derivatives Exposure Norms and Margin Reporting",
    source: "Regulatory Monitor India (Simulated)",
    author: "Compliance Bureau",
    url: "https://finance.yahoo.com/quote/ICICIBANK.NS",
    published_at: "2026-12-10T15:10:00+05:30",
    description:
      "Updated F&O contract lot and intraday monitoring guidelines aim to curb excessive retail speculation.",
    category: "Regulations",
    sentiment: "Neutral",
    ai_impact_summary:
      "Enhances market stability while modestly tempering retail derivatives turnover.",
  },
  {
    id: "in6",
    ticker: "INFY.NS",
    title: "Infosys Announces Multi-Year European Cloud & Topaz AI Modernization Deal",
    source: "Enterprise India (Simulated)",
    author: "IT Deals Desk",
    url: "https://finance.yahoo.com/quote/INFY.NS",
    published_at: "2026-12-10T10:40:00+05:30",
    description:
      "The five-year engagement consolidates legacy ERP workloads onto automated cloud platforms.",
    category: "Company announcements",
    sentiment: "Bullish",
    ai_impact_summary:
      "Adds TCV backlog visibility and supports European vertical utilization.",
  },
  {
    id: "in7",
    ticker: "RELIANCE.NS",
    title: "DII Inflows Offset Foreign Portfolio Outflows in Large-Cap NSE Benchmarks",
    source: "NSE Flow Tracker (Simulated)",
    author: "Institutional Flows Team",
    url: "https://finance.yahoo.com/quote/%5ENSEI",
    published_at: "2026-12-09T16:00:00+05:30",
    description:
      "Record domestic mutual fund SIP inflows continued absorbing FII selling pressure across NIFTY 50 heavyweights.",
    category: "Market trends",
    sentiment: "Neutral",
    ai_impact_summary:
      "Domestic SIP liquidity cushions index drawdowns during global risk-off sessions.",
  },
  {
    id: "in8",
    ticker: "HDFCBANK.NS",
    title: "RBI Releases Updated Digital Lending & Co-Lending Disclosure Framework",
    source: "Banking Regulation Watch (Simulated)",
    author: "BFSI Desk",
    url: "https://finance.yahoo.com/quote/HDFCBANK.NS/news",
    published_at: "2026-12-09T11:15:00+05:30",
    description:
      "Standardized APR and NBFC partnership disclosures strengthen borrower transparency across digital channels.",
    category: "Regulations",
    sentiment: "Neutral",
    ai_impact_summary:
      "Favors well-capitalized Tier-1 Indian banks with strong compliance stacks.",
  },
];

export const MOCK_WATCHLIST_INITIAL: WatchlistItem[] = [
  { id: 1, ticker: "RELIANCE.NS", company_name: "Reliance Industries Limited", added_at: "2026-12-01T10:00:00Z" },
  { id: 2, ticker: "TCS.NS", company_name: "Tata Consultancy Services Limited", added_at: "2026-12-02T10:00:00Z" },
  { id: 3, ticker: "HDFCBANK.NS", company_name: "HDFC Bank Limited", added_at: "2026-12-03T10:00:00Z" },
  { id: 4, ticker: "INFY.NS", company_name: "Infosys Limited", added_at: "2026-12-04T10:00:00Z" },
  { id: 5, ticker: "SBIN.NS", company_name: "State Bank of India", added_at: "2026-12-05T10:00:00Z" },
];

export const MOCK_PORTFOLIO_INITIAL: PortfolioHolding[] = [
  {
    id: "h-rel",
    ticker: "RELIANCE.NS",
    company_name: "Reliance Industries Limited",
    sector: "Energy & Conglomerate",
    shares: 80,
    avg_cost: 1185.0,
    current_price: 1284.7,
    day_change_pct: 0.46,
  },
  {
    id: "h-hdfc",
    ticker: "HDFCBANK.NS",
    company_name: "HDFC Bank Limited",
    sector: "Financial Services",
    shares: 150,
    avg_cost: 792.5,
    current_price: 867.65,
    day_change_pct: 1.6,
  },
  {
    id: "h-tcs",
    ticker: "TCS.NS",
    company_name: "Tata Consultancy Services Limited",
    sector: "Information Technology",
    shares: 35,
    avg_cost: 2810.0,
    current_price: 2646.6,
    day_change_pct: -0.88,
  },
  {
    id: "h-icici",
    ticker: "ICICIBANK.NS",
    company_name: "ICICI Bank Limited",
    sector: "Financial Services",
    shares: 70,
    avg_cost: 1410.0,
    current_price: 1674.0,
    day_change_pct: 0.84,
  },
  {
    id: "h-sbin",
    ticker: "SBIN.NS",
    company_name: "State Bank of India",
    sector: "Financial Services",
    shares: 110,
    avg_cost: 920.0,
    current_price: 1141.0,
    day_change_pct: 0.93,
  },
];

export function buildMockSentiment(ticker: string): SentimentAnalysisResponse {
  const stock = MOCK_STOCKS[ticker] ?? MOCK_STOCKS["RELIANCE.NS"];
  const relatedNews = MOCK_NEWS.filter((n) => n.ticker === stock.ticker);
  const score =
    stock.change_percent > 1.0
      ? 76
      : stock.change_percent > 0
      ? 64
      : stock.change_percent < -1.0
      ? 38
      : 48;
  const overall = score >= 58 ? "Bullish" : score <= 42 ? "Bearish" : "Neutral";

  return {
    ticker: stock.ticker,
    overall_sentiment: overall,
    sentiment_score: score,
    confidence: "High",
    executive_summary: `Simulated Indian Equity Synthesis: ${stock.company_name} (${stock.ticker}) reflects ${overall.toLowerCase()} NSE positioning driven by ${stock.sector} trends, ${stock.revenue_growth_pct}% top-line growth, and domestic institutional flows.`,
    bullish_drivers: [
      `Profitability with ${stock.profit_margin_pct}% net profit margin and ${stock.roe_pct}% ROE.`,
      `Domestic SIP inflows supporting ${stock.industry} leaders.`,
      `Resilient Indian balance-sheet fundamentals and market share.`,
    ],
    bearish_drivers: [
      `Valuation sensitivity at ${stock.pe_ratio ?? "N/A"}x trailing P/E if FII outflows persist.`,
      `Macro sensitivity to RBI rate trajectory and global demand cycles.`,
    ],
    headline_breakdown: (relatedNews.length > 0 ? relatedNews : MOCK_NEWS.slice(0, 3)).map(
      (n) => ({
        headline: n.title,
        sentiment: n.sentiment,
        impact_reason: n.ai_impact_summary,
      })
    ),
    mode: "mock",
  };
}

export function buildMockRisk(ticker: string): RiskAnalysisResponse {
  const stock = MOCK_STOCKS[ticker] ?? MOCK_STOCKS["RELIANCE.NS"];
  const beta = stock.beta ?? 1.0;
  const vol = Number((beta * 19.6).toFixed(2));
  const dd = Number((beta * 13.4).toFixed(2));
  const ret = stock.performance.find((p) => p.label === "1Y")?.returnPct ?? 12.0;
  const riskScore = Math.min(90, Math.max(22, Math.round(vol * 1.4 + (stock.pe_ratio || 20) * 0.4)));
  const level =
    riskScore >= 72
      ? "High"
      : riskScore >= 54
      ? "Elevated"
      : riskScore >= 36
      ? "Moderate"
      : "Low";

  return {
    ticker: stock.ticker,
    overall_risk_level: level,
    risk_score: riskScore,
    quantitative_metrics: {
      annualized_volatility_pct: vol,
      max_drawdown_pct: dd,
      period_return_pct: ret,
      beta,
    },
    summary: `Simulated Indian Market Risk Profile: ${stock.ticker} shows ${vol}% modeled 1Y annualized volatility with a ${dd}% peak-to-trough drawdown and NIFTY beta of ${beta}.`,
    risk_pillars: [
      {
        category: "Market & Volatility",
        severity: beta > 1.3 ? "High" : beta > 1.05 ? "Elevated" : "Moderate",
        explanation: `Beta of ${beta} relative to NIFTY 50 reflects sensitivity to FII/DII flow swings.`,
      },
      {
        category: "Valuation & Financial",
        severity: (stock.pe_ratio || 0) > 30 ? "Elevated" : "Moderate",
        explanation: `Trailing P/E of ${stock.pe_ratio ?? "N/A"}x requires consistent quarterly earnings execution.`,
      },
      {
        category: "Competitive & Industry",
        severity: "Moderate",
        explanation: `Competitive pricing and capex intensity in Indian ${stock.industry}.`,
      },
      {
        category: "Macro & Regulatory",
        severity: "Moderate",
        explanation: `Exposed to RBI monetary policy, INR/USD FX moves, and SEBI/sectoral guidelines.`,
      },
    ],
    key_watchpoints: [
      `Quarterly operating margin vs. ${stock.profit_margin_pct}% baseline`,
      `52-week NSE range positioning (₹${stock.week_52_low} – ₹${stock.week_52_high})`,
      `FII/DII institutional ownership and RBI policy updates`,
    ],
    mode: "mock",
  };
}
