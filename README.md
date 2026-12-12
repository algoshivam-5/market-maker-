# MarketMind AI — Indian Stock Market Research Platform (NSE / BSE)

MarketMind AI is a full-stack FinTech & College Capstone project for **Indian Equity Research (NSE / BSE, INR ₹)**. It combines live Indian market data (`yfinance`), Indian financial news (`NewsAPI` + `yfinance`), technical indicators (`SMA 20`, `SMA 50`, `RSI 14`), grounded OpenAI structured research & multi-turn chat, and SQLite persistence.

---

## 1. Architecture Overview

```text
+-----------------------------------+        HTTP / JSON (/api/*)        +------------------------------------------+
|      React + TypeScript UI        | <--------------------------------> |           FastAPI Backend                |
|  - Vite + Tailwind CSS            |                                    |  - Pydantic v2 Input/Output Validation   |
|  - Recharts (SMA20/50, P&L, Pie)  |                                    |  - Sliding-Window IP Rate Limiter        |
|  - 6 Routed Terminal Pages        |                                    |  - Secret-Redacting Logging Middleware   |
|  - Demo Mode vs Live Backend Mode |                                    |  - SQLAlchemy + SQLite (5 Tables)        |
+-----------------------------------+                                    |  - MarketDataService (yfinance + cache)  |
                                                                         |  - NewsService (NewsAPI/yf + cache)      |
                                                                         |  - AIService & ChatService (OpenAI)      |
                                                                         +------------------------------------------+
```

---

## 2. Folder Structure

```text
marketmind-ai/
├── backend/
│   ├── app/
│   │   ├── api/
│   │   │   ├── router.py
│   │   │   └── routes/          # health, market, stocks, news, ai, watchlist
│   │   ├── core/                # config, database, exceptions, logging, rate_limiter
│   │   ├── models/              # Watchlist, SavedStock, NewsArticleRecord, AIAnalysisRecord, ChatConversation, ChatMessage
│   │   ├── prompts/             # Separate .txt prompt templates + loader.py
│   │   ├── schemas/             # Pydantic v2 request/response & LLM structured schemas
│   │   ├── services/            # market_data_service, news_service, ai_service, chat_service, context_builder
│   │   └── main.py
│   ├── tests/                   # pytest suite (endpoints, market data, news, AI, chat, security)
│   ├── .env.example
│   ├── Dockerfile
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── layout/          # TerminalLayout (sidebar, mobile drawer, macro tape)
│   │   │   └── ui/              # Panel, StatTile, PriceDeltaBadge, SentimentBadge, DataModeBadge
│   │   ├── context/             # AppContext (settings, watchlist, portfolio, chat history)
│   │   ├── data/                # Explicitly labeled simulated demo dataset
│   │   ├── pages/               # Dashboard, StockResearch, NewsIntelligence, AIAssistant, Portfolio, Settings
│   │   ├── services/            # api.ts
│   │   ├── types/               # market.ts
│   │   └── utils/               # format.ts
│   ├── .env.example
│   ├── Dockerfile
│   ├── nginx.conf
│   ├── vercel.json
│   └── package.json
├── docker-compose.yml
├── .gitignore
└── README.md
```

---

## 3. API Endpoints (`/api`)

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | API liveness, SQLite connectivity, key readiness |
| `GET` | `/api/market/overview` | Live Indian benchmark indices (`^NSEI`, `^BSESN`, `^NSEBANK`, `^CNXIT`, `^INDIAVIX`) |
| `GET` | `/api/stocks/search?q=` | Indian NSE/BSE equity search via `yfinance.Search` |
| `GET` | `/api/stocks/{symbol}` | NSE/BSE quote (`RELIANCE.NS`, `TCS.NS`, `INFY.BO`), `price_status`, fundamentals, `SMA20`, `SMA50`, `RSI14` |
| `GET` | `/api/stocks/{symbol}/history` | Historical OHLCV + `sma_20`, `sma_50`, `rsi_14` |
| `GET` | `/api/news` | Paginated, deduplicated, 6-category market news with `from_date`/`to_date` |
| `GET` | `/api/news/{symbol}` | Company/ticker news feed persisted to SQLite |
| `POST` | `/api/ai/analyze` | Grounded OpenAI structured analysis (persisted to `ai_analyses`) |
| `POST` | `/api/ai/chat` | Multi-turn research chatbot with SQLite history & source citations |
| `GET` | `/api/ai/conversations` | List saved ticker conversations |
| `DELETE` | `/api/ai/conversations/{id}` | Delete conversation history |
| `GET/POST` | `/api/watchlists` | Watchlist management (`watchlists` + `saved_stocks`) |

Swagger UI is served at `http://localhost:8000/docs`.

---

## 4. Environment Variables

### Backend (`backend/.env` — copy from `backend/.env.example`)
| Variable | Default | Description |
| :--- | :--- | :--- |
| `OPENAI_API_KEY` | `""` | Required for `/api/ai/analyze` and `/api/ai/chat` (returns `503` if unset) |
| `OPENAI_MODEL` | `gpt-4o-mini` | OpenAI chat model supporting Structured Outputs |
| `NEWS_API_KEY` | `""` | Optional NewsAPI key (falls back to `yfinance` feeds if omitted) |
| `DATABASE_URL` | `sqlite:///./marketmind.db` | SQLAlchemy database connection URI |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Allowed frontend origins |
| `RATE_LIMIT_ENABLED` | `true` | Enables sliding-window IP rate limiting |
| `RATE_LIMIT_PER_MINUTE` | `120` | General `/api/*` limit per IP per minute |
| `AI_RATE_LIMIT_PER_MINUTE` | `30` | `/api/ai/*` limit per IP per minute |

### Frontend (`frontend/.env` — copy from `frontend/.env.example`)
| Variable | Default | Description |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | `http://localhost:8000/api` | FastAPI base URL (never store secret API keys in `VITE_*`) |

---

## 5. College Project & Viva Setup Guide

- **Offline / No-Key Demo Mode**: Starts out-of-the-box with simulated Indian NSE data (`RELIANCE.NS`, `TCS.NS`, `HDFCBANK.NS`, `INFY.NS`, `ICICIBANK.NS`, `SBIN.NS`) clearly labeled `SIMULATED DEMO DATA` in INR (`₹`).
- **Live NSE/BSE Data (Free, Zero API Keys)**: `yfinance` fetches real NSE/BSE prices, NIFTY 50 / SENSEX indices, SMA/RSI indicators, and Yahoo Finance India news without any paid key.
- **Live AI Features (Personal Key in `.env`)**: Only `OPENAI_API_KEY` (and optional free `NEWS_API_KEY`) goes into `backend/.env`—never commit `.env` to GitHub.

### Backend
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Add OPENAI_API_KEY (and optional NEWS_API_KEY) to backend/.env
uvicorn app.main:app --reload --port 8000
```

### Frontend
```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```
Open `http://localhost:5173`. By default the UI starts in **Simulated Demo Data** mode; switch **Market & AI Data Provider** to **Live Backend API (FastAPI)** under `/settings` to query your running backend.

---

## 6. Running Tests
```bash
# Backend pytest suite
cd backend
./.venv/bin/pytest -v

# Frontend TypeScript check & production build
cd frontend
npm run build
```

---

## 7. Deployment

### Docker Compose (Full Stack)
```bash
cp backend/.env.example backend/.env
# Set OPENAI_API_KEY in backend/.env
docker compose up --build -d
```
- Frontend: `http://localhost:3000` (Nginx proxies `/api/*` to `backend:8000`)
- Backend: `http://localhost:8000/api/health`

### Cloud Split (Vercel + Render/Railway/Fly)
- Deploy `backend/` using `backend/Dockerfile` and configure `OPENAI_API_KEY`, `NEWS_API_KEY`, and `CORS_ORIGINS=https://your-frontend.vercel.app`.
- Deploy `frontend/` to Vercel (SPA routes handled by `frontend/vercel.json`) with `VITE_API_BASE_URL=https://your-backend-domain/api`.
