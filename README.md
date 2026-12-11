# Korea Public Company & Market Intel (EN JSON)

Real-time, **English-normalized JSON intelligence** for South Korean public companies listed on **KOSPI & KOSDAQ** — built for **AI Agents, MCP servers, global equity researchers, and quantitative workflows**.

Most Korean stock data is locked behind Korean-language portals, inconsistent KRW units (`조`/`억`), or enterprise terminals. This Actor resolves **6-digit KRX codes**, **Yahoo symbols**, or **English/Korean company names** into clean, deterministic English JSON with live **USD conversion**, **valuation multiples**, **foreign ownership %**, and **AI-ready executive summaries**.

---

## Key Features

- **Flexible Input Resolution:** Pass 6-digit KRX codes (`005930`, `000660`), Yahoo tickers (`005930.KS`, `247540.KQ`), or plain English/Korean company names (`Samsung Electronics`, `SK Hynix`, `Hyundai Motor`, `NAVER`, `삼성전자`).
- **Live KRW & USD Pricing:** Real-time share price, daily change, day high/low, trading volume, and automatic USD conversion via live `USD/KRW` FX rate.
- **Institutional Valuation & Alpha Signals:** Market Cap (KRW & Billion USD), PER, PBR, EPS, BPS, Dividend Yield %, Analyst Consensus Target Price, and **Foreign Ownership Ratio (%)** — one of the most closely watched institutional signals in the Korean equity market.
- **Performance & OHLCV History:** 1W / 1M / 3M / YTD returns, 52-week high/low, distance from 52W high, and optional last 10 trading days of OHLCV bars.
- **Optional Korea Macro Snapshot:** Enable `includeMarketOverview` to also retrieve live **KOSPI (`^KS11`)**, **KOSDAQ (`^KQ11`)**, and **USD/KRW** index levels.
- **AI Agent & MCP Ready:** Every record includes `aiSummaryEn` — a concise, factual English briefing ready for direct LLM context injection.
- **Zero API Keys Required & Ultra-Fast:** Lightweight serverless Node.js execution (~1–2 seconds per ticker, no headless browser overhead).

---

## Example Input

```json
{
  "queries": ["005930", "SK Hynix", "NAVER", "247540.KQ"],
  "includeHistory": true,
  "includeUsdConversion": true,
  "includeMarketOverview": true
}
```

## Example Output (EN JSON)

```json
{
  "recordType": "company_intel",
  "query": "005930",
  "status": "OK",
  "krxCode": "005930",
  "yahooSymbol": "005930.KS",
  "exchange": "KOSPI",
  "companyNameEn": "Samsung Electronics",
  "companyNameKo": "삼성전자",
  "sectorEn": "Semiconductors & Electronics",
  "pricing": {
    "currency": "KRW",
    "priceKrw": 58400,
    "changeKrw": 900,
    "changePct": 1.57,
    "priceUsd": 41.71,
    "fxUsdKrw": 1400.12
  },
  "valuation": {
    "marketCapBillionUsd": 248.92,
    "per": 11.84,
    "pbr": 1.09,
    "dividendYieldPct": 2.47,
    "foreignOwnershipPct": 51.32
  },
  "performance": {
    "return1wPct": 2.1,
    "return1mPct": 5.4,
    "return3mPct": -4.2,
    "returnYtdPct": 12.6
  },
  "aiSummaryEn": "Samsung Electronics (KOSPI: 005930) trades at KRW 58,400 ($41.71 USD) (+1.57% 1D). Market Cap $248.92B | PER 11.84x | PBR 1.09x | Foreign Ownership 51.32%."
}
```

---

## Pricing (Pay Per Event)
- **`company-intel-lookup`**: `$0.02` per company lookup (`$20 / 1,000 companies`).
- Ideal for on-demand AI agent tool calls, MCP integrations, and scheduled daily market briefings.
