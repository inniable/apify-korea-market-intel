# Korea Public Company & Market Intel (EN JSON) — KRX / KOSPI / KOSDAQ API

[![Run on Apify](https://apify.com/actor-badge?actor=solid_solifuge/korea-public-company-market-intel)](https://apify.com/solid_solifuge/korea-public-company-market-intel)

Real-time, **English-normalized JSON intelligence & Korean Stock Scraper / API** for South Korean public companies listed on **KRX (KOSPI & KOSDAQ)** — built for **AI Agents, MCP servers (Claude Desktop / Cursor), global equity researchers, and quantitative workflows**.

Most Korean stock data is locked behind Korean-language portals, inconsistent KRW units (`조`/`억`), or enterprise terminals. This Actor resolves **6-digit KRX codes**, **Yahoo symbols**, or **English/Korean company names** into clean English JSON with live **USD conversion**, **valuation multiples (PER/PBR/Dividend Yield)**, **foreign ownership %**, and **AI-ready executive summaries**.

---

## Key Features

- **Flexible Input Resolution:** Pass 6-digit KRX codes (`005930`, `000660`), Yahoo tickers (`005930.KS`, `247540.KQ`), or plain English/Korean company names (`Samsung Electronics`, `SK Hynix`, `Hyundai Motor`, `NAVER`, `삼성전자`).
- **Live KRW & USD Pricing:** Real-time share price, daily change, day high/low, trading volume, and automatic USD conversion via live `USD/KRW` FX rate.
- **Institutional Valuation & Alpha Signals:** Market Cap (KRW & Billion USD), PER, PBR, Dividend Yield %, and **Foreign Ownership %** (key institutional flow indicator in Korea).
- **Multi-Period Performance:** 1W, 1M, 3M, and YTD return percentages.
- **AI-Ready Executive Briefing (`aiSummaryEn`):** Concise English summary optimized for LLM/MCP context windows.

---

## Example Input

```json
{
  "queries": ["Samsung Electronics", "000660", "NAVER", "Hyundai Motor"],
  "includePerformance": true
}
```

## Example Output (JSON)

```json
{
  "krxCode": "005930",
  "market": "KOSPI",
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

## Connect via Apify MCP (Claude Desktop / Cursor)

```json
{
  "mcpServers": {
    "apify": {
      "url": "https://mcp.apify.com/?actors=solid_solifuge/korea-public-company-market-intel",
      "headers": {
        "Authorization": "Bearer YOUR_APIFY_API_TOKEN"
      }
    }
  }
}
```

Ask your AI agent: *"Compare Samsung Electronics and SK Hynix on PER, PBR, USD market cap, and foreign ownership %."*

---

## Use Cases

- **Global Equity & Emerging Markets Research:** Track KOSPI/KOSDAQ leaders in clean USD/English JSON without Korean portal parsing.
- **Supply Chain & Competitor Intelligence:** Monitor Korean semiconductor, EV battery, defense, and shipbuilding suppliers.
- **Automated Daily Market Briefings:** Schedule daily runs for Telegram/Slack/email Korea market digests.

---

## Pricing (Pay Per Event)

| Event | Price | Example Cost |
| --- | --- | --- |
| `company-intel-lookup` | **$0.02 / company** | **$20 per 1,000 companies** |

---

## FAQ

- **Does it support both KOSPI and KOSDAQ?** Yes, any 6-digit KRX code or company name across KOSPI and KOSDAQ.
- **Are KRW figures converted to USD automatically?** Yes, every run fetches the live `USD/KRW` rate and includes both KRW and USD fields.
