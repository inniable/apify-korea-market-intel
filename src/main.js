import { Actor, log } from 'apify';
import { lookupLocalDirectory } from './krxDirectory.js';

const USER_AGENT =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

async function fetchJson(url, headers = {}, timeoutMs = 12000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, {
            headers: {
                'User-Agent': USER_AGENT,
                Accept: 'application/json, text/plain, */*',
                ...headers,
            },
            signal: controller.signal,
        });
        if (!res.ok) {
            throw new Error(`HTTP ${res.status} for ${url}`);
        }
        return await res.json();
    } finally {
        clearTimeout(timer);
    }
}

function round(val, digits = 2) {
    if (val === null || val === undefined || Number.isNaN(Number(val))) return null;
    const p = 10 ** digits;
    return Math.round(Number(val) * p) / p;
}

function parseNumber(val) {
    if (val === null || val === undefined) return null;
    if (typeof val === 'number') return Number.isFinite(val) ? val : null;
    const cleaned = String(val).replace(/,/g, '').replace(/[^0-9.\-+]/g, '');
    if (!cleaned) return null;
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : null;
}

/**
 * Parse Korean market cap strings from Naver Finance (e.g., "354조 1,234억" or "12,345억") into KRW integer.
 */
function parseKoreanMarketCapToKrw(str) {
    if (!str) return null;
    const s = String(str).replace(/,/g, '').replace(/\s+/g, '');
    let totalEok = 0;
    const joMatch = s.match(/(\d+(?:\.\d+)?)조/);
    const eokMatch = s.match(/(\d+(?:\.\d+)?)억/);
    if (joMatch) totalEok += Number(joMatch[1]) * 10000;
    if (eokMatch) totalEok += Number(eokMatch[1]);
    if (totalEok > 0) return Math.round(totalEok * 100_000_000);
    const plain = parseNumber(s);
    return plain ? Math.round(plain) : null;
}

async function fetchUsdKrwRate() {
    try {
        const data = await fetchJson('https://query1.finance.yahoo.com/v8/finance/chart/KRW=X?range=5d&interval=1d');
        const meta = data?.chart?.result?.[0]?.meta;
        const rate = meta?.regularMarketPrice || meta?.previousClose;
        if (rate && rate > 800 && rate < 3000) return round(rate, 2);
    } catch (err) {
        log.warning(`USD/KRW Yahoo fetch failed: ${err.message}`);
    }
    return 1400.0; // safe fallback if FX endpoint temporarily unavailable
}

async function fetchYahooChart(symbol, range = '1y') {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d`;
    const data = await fetchJson(url);
    const result = data?.chart?.result?.[0];
    if (!result || !result.meta) return null;
    return result;
}

async function fetchNaverStock(code) {
    const headers = {
        Referer: `https://m.stock.naver.com/domestic/stock/${code}/total`,
        'Accept-Language': 'ko-KR,ko;q=0.9,en;q=0.8',
    };
    const [basicRes, integRes] = await Promise.allSettled([
        fetchJson(`https://m.stock.naver.com/api/stock/${code}/basic`, headers),
        fetchJson(`https://m.stock.naver.com/api/stock/${code}/integration`, headers),
    ]);

    return {
        basic: basicRes.status === 'fulfilled' ? basicRes.value : null,
        integration: integRes.status === 'fulfilled' ? integRes.value : null,
    };
}

async function resolveQueryToTarget(rawQuery) {
    const q = String(rawQuery || '').trim();
    if (!q) return null;

    // 1. Check curated directory first
    const local = lookupLocalDirectory(q);
    if (local) {
        return {
            code: local.code,
            exchange: local.exchange,
            yahooSymbol: `${local.code}.${local.exchange === 'KOSDAQ' ? 'KQ' : 'KS'}`,
            nameEn: local.nameEn,
            nameKo: local.nameKo,
            sectorEn: local.sectorEn,
        };
    }

    // 2. Direct 6-digit code (with optional .KS/.KQ)
    const codeMatch = q.toUpperCase().match(/^(\d{6})(?:\.(KS|KQ))?$/);
    if (codeMatch) {
        const code = codeMatch[1];
        const explicitSuffix = codeMatch[2];
        const naver = await fetchNaverStock(code);
        const exchangeCode = naver.basic?.stockExchangeType?.name || naver.basic?.stockExchangeName || '';
        const isKosdaq = explicitSuffix === 'KQ' || /KOSDAQ|코스닥/i.test(exchangeCode);
        const suffix = isKosdaq ? 'KQ' : 'KS';
        return {
            code,
            exchange: isKosdaq ? 'KOSDAQ' : 'KOSPI',
            yahooSymbol: `${code}.${suffix}`,
            nameEn: naver.basic?.stockNameEng || naver.basic?.stockName || code,
            nameKo: naver.basic?.stockName || null,
            sectorEn: null,
            prefetchedNaver: naver,
        };
    }

    // 3. Fallback: live Yahoo Finance search filtered to Korean exchanges (.KS / .KQ)
    try {
        const searchData = await fetchJson(
            `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=8&newsCount=0`,
        );
        const krQuote = (searchData?.quotes || []).find(
            (item) => typeof item.symbol === 'string' && /^\d{6}\.(KS|KQ)$/i.test(item.symbol),
        );
        if (krQuote) {
            const [code, suffix] = krQuote.symbol.toUpperCase().split('.');
            return {
                code,
                exchange: suffix === 'KQ' ? 'KOSDAQ' : 'KOSPI',
                yahooSymbol: `${code}.${suffix}`,
                nameEn: krQuote.longname || krQuote.shortname || code,
                nameKo: null,
                sectorEn: krQuote.sectorDisp || krQuote.sector || null,
            };
        }
    } catch (err) {
        log.warning(`Yahoo search fallback failed for "${q}": ${err.message}`);
    }

    return null;
}

function extractNaverMetrics(naver) {
    const basic = naver?.basic || {};
    const integ = naver?.integration || {};
    const totalInfos = Array.isArray(integ.totalInfos) ? integ.totalInfos : [];

    const byCode = {};
    for (const info of totalInfos) {
        if (info?.code) byCode[info.code] = info.value;
    }

    const marketCapKrw = parseKoreanMarketCapToKrw(byCode.marketValue || basic.marketValue);
    const per = parseNumber(byCode.per);
    const pbr = parseNumber(byCode.pbr);
    const epsKrw = parseNumber(byCode.eps);
    const bpsKrw = parseNumber(byCode.bps);
    const dividendYieldPct = parseNumber(byCode.dividendYieldRatio);
    const foreignOwnershipPct = parseNumber(byCode.foreignRate);
    const high52wKrw = parseNumber(byCode.highPriceOf52Weeks);
    const low52wKrw = parseNumber(byCode.lowPriceOf52Weeks);
    const consensusTargetKrw = parseNumber(integ?.consensusInfo?.priceTargetMean);
    const consensusRating = parseNumber(integ?.consensusInfo?.recommMean);

    return {
        stockNameKo: basic.stockName || null,
        stockNameEng: basic.stockNameEng || null,
        marketStatus: basic.marketStatus || null,
        closePriceKrw: parseNumber(basic.closePrice),
        changeKrw: parseNumber(basic.compareToPreviousClosePrice),
        changePct: parseNumber(basic.fluctuationsRatio),
        marketCapKrw,
        per: round(per, 2),
        pbr: round(pbr, 2),
        epsKrw: epsKrw ? Math.round(epsKrw) : null,
        bpsKrw: bpsKrw ? Math.round(bpsKrw) : null,
        dividendYieldPct: round(dividendYieldPct, 2),
        foreignOwnershipPct: round(foreignOwnershipPct, 2),
        high52wKrw: high52wKrw ? Math.round(high52wKrw) : null,
        low52wKrw: low52wKrw ? Math.round(low52wKrw) : null,
        consensusTargetKrw: consensusTargetKrw ? Math.round(consensusTargetKrw) : null,
        consensusRating: round(consensusRating, 2),
    };
}

function computePerformance(chartResult, currentPrice) {
    const timestamps = chartResult?.timestamp || [];
    const quote = chartResult?.indicators?.quote?.[0] || {};
    const closes = quote.close || [];
    const opens = quote.open || [];
    const highs = quote.high || [];
    const lows = quote.low || [];
    const volumes = quote.volume || [];

    const bars = [];
    for (let i = 0; i < timestamps.length; i++) {
        if (closes[i] !== null && closes[i] !== undefined) {
            bars.push({
                date: new Date(timestamps[i] * 1000).toISOString().slice(0, 10),
                open: round(opens[i], 0),
                high: round(highs[i], 0),
                low: round(lows[i], 0),
                close: round(closes[i], 0),
                volume: volumes[i] || 0,
            });
        }
    }

    const calcReturn = (lookbackBars) => {
        if (!currentPrice || bars.length <= lookbackBars) return null;
        const past = bars[bars.length - 1 - lookbackBars]?.close;
        if (!past) return null;
        return round(((currentPrice - past) / past) * 100, 2);
    };

    const currentYear = new Date().getUTCFullYear().toString();
    const ytdBar = bars.find((b) => b.date.startsWith(currentYear));
    const returnYtdPct =
        currentPrice && ytdBar?.close ? round(((currentPrice - ytdBar.close) / ytdBar.close) * 100, 2) : null;

    const validHighs = bars.map((b) => b.high).filter((v) => v !== null);
    const validLows = bars.map((b) => b.low).filter((v) => v !== null);
    const high52w = validHighs.length ? Math.max(...validHighs) : null;
    const low52w = validLows.length ? Math.min(...validLows) : null;

    return {
        return1wPct: calcReturn(5),
        return1mPct: calcReturn(21),
        return3mPct: calcReturn(63),
        returnYtdPct,
        high52wKrw: high52w,
        low52wKrw: low52w,
        pctFrom52wHigh: currentPrice && high52w ? round(((currentPrice - high52w) / high52w) * 100, 2) : null,
        recentOhlcv: bars.slice(-10),
    };
}

function buildAiSummary(record) {
    const name = record.companyNameEn || record.krxCode;
    const pricePart = record.pricing.priceKrw
        ? `KRW ${record.pricing.priceKrw.toLocaleString('en-US')}` +
          (record.pricing.priceUsd ? ` ($${record.pricing.priceUsd.toFixed(2)} USD)` : '')
        : 'N/A';
    const chgPart =
        record.pricing.changePct !== null
            ? ` (${record.pricing.changePct >= 0 ? '+' : ''}${record.pricing.changePct}% 1D)`
            : '';
    const mcapPart = record.valuation.marketCapBillionUsd
        ? `Market Cap $${record.valuation.marketCapBillionUsd}B`
        : record.valuation.marketCapKrw
          ? `Market Cap KRW ${(record.valuation.marketCapKrw / 1e12).toFixed(2)}T`
          : null;
    const valBits = [
        mcapPart,
        record.valuation.per !== null ? `PER ${record.valuation.per}x` : null,
        record.valuation.pbr !== null ? `PBR ${record.valuation.pbr}x` : null,
        record.valuation.foreignOwnershipPct !== null
            ? `Foreign Ownership ${record.valuation.foreignOwnershipPct}%`
            : null,
    ].filter(Boolean);

    const perfBits = [
        record.performance.return1mPct !== null
            ? `1M ${record.performance.return1mPct >= 0 ? '+' : ''}${record.performance.return1mPct}%`
            : null,
        record.performance.returnYtdPct !== null
            ? `YTD ${record.performance.returnYtdPct >= 0 ? '+' : ''}${record.performance.returnYtdPct}%`
            : null,
    ].filter(Boolean);

    return `${name} (${record.exchange}: ${record.krxCode}) trades at ${pricePart}${chgPart}. ${
        valBits.length ? `${valBits.join(' | ')}. ` : ''
    }${perfBits.length ? `Performance: ${perfBits.join(', ')}.` : ''}`.trim();
}

async function buildMarketOverview(fxUsdKrw) {
    const [kospiRes, kosdaqRes] = await Promise.allSettled([
        fetchYahooChart('^KS11', '5d'),
        fetchYahooChart('^KQ11', '5d'),
    ]);

    const parseIdx = (res) => {
        if (res.status !== 'fulfilled' || !res.value?.meta) return null;
        const m = res.value.meta;
        const closes = (res.value?.indicators?.quote?.[0]?.close || []).filter((v) => v !== null && v !== undefined);
        const price = round(m.regularMarketPrice ?? closes[closes.length - 1], 2);
        const prev = round(closes.length >= 2 ? closes[closes.length - 2] : (m.previousClose || m.chartPreviousClose), 2);
        const chg = price && prev ? round(price - prev, 2) : null;
        const chgPct = chg !== null && prev ? round((chg / prev) * 100, 2) : null;
        return { level: price, previousClose: prev, change: chg, changePct: chgPct };
    };

    return {
        recordType: 'korea_market_overview',
        fetchedAtUtc: new Date().toISOString(),
        kospi: parseIdx(kospiRes),
        kosdaq: parseIdx(kosdaqRes),
        fxUsdKrw,
        sources: {
            kospi: 'https://finance.yahoo.com/quote/%5EKS11',
            kosdaq: 'https://finance.yahoo.com/quote/%5EKQ11',
            fxUsdKrw: 'https://finance.yahoo.com/quote/KRW=X',
        },
    };
}

await Actor.init();

try {
    const input = (await Actor.getInput()) || {};
    const queries = Array.isArray(input.queries) && input.queries.length > 0 ? input.queries : ['005930', '000660', '035420'];
    const includeHistory = input.includeHistory !== false;
    const includeUsdConversion = input.includeUsdConversion !== false;
    const includeMarketOverview = Boolean(input.includeMarketOverview);

    const fxUsdKrw = includeUsdConversion ? await fetchUsdKrwRate() : null;
    log.info(`Starting Korea Public Company & Market Intel for ${queries.length} querie(s). USD/KRW=${fxUsdKrw ?? 'disabled'}`);

    if (includeMarketOverview) {
        const overview = await buildMarketOverview(fxUsdKrw);
        await Actor.pushData(overview);
    }

    for (const rawQuery of queries) {
        try {
            const target = await resolveQueryToTarget(rawQuery);
            if (!target) {
                await Actor.pushData({
                    recordType: 'company_intel',
                    query: rawQuery,
                    status: 'NOT_FOUND',
                    error: `Could not resolve "${rawQuery}" to a Korean public company (KOSPI/KOSDAQ). Try a 6-digit KRX code such as 005930.`,
                    fetchedAtUtc: new Date().toISOString(),
                });
                continue;
            }

            const [yahooChart, naverData] = await Promise.all([
                fetchYahooChart(target.yahooSymbol, includeHistory ? '1y' : '5d').catch((err) => {
                    log.warning(`Yahoo chart failed for ${target.yahooSymbol}: ${err.message}`);
                    return null;
                }),
                target.prefetchedNaver ? Promise.resolve(target.prefetchedNaver) : fetchNaverStock(target.code),
            ]);

            const yMeta = yahooChart?.meta || {};
            const nMetrics = extractNaverMetrics(naverData);

            const priceKrw = Math.round(yMeta.regularMarketPrice || nMetrics.closePriceKrw || 0) || null;
            const perf = computePerformance(yahooChart, priceKrw);
            const prevBarClose = perf.recentOhlcv.length >= 2 ? perf.recentOhlcv[perf.recentOhlcv.length - 2].close : null;
            const prevCloseKrw =
                priceKrw && nMetrics.changeKrw !== null
                    ? Math.round(priceKrw - nMetrics.changeKrw)
                    : prevBarClose || Math.round(yMeta.previousClose || 0) || null;
            const changeKrw =
                nMetrics.changeKrw !== null
                    ? Math.round(nMetrics.changeKrw)
                    : priceKrw && prevCloseKrw
                      ? priceKrw - prevCloseKrw
                      : null;
            const changePct =
                nMetrics.changePct !== null
                    ? round(nMetrics.changePct, 2)
                    : changeKrw !== null && prevCloseKrw
                      ? round((changeKrw / prevCloseKrw) * 100, 2)
                      : null;

            const high52wKrw = nMetrics.high52wKrw || perf.high52wKrw;
            const low52wKrw = nMetrics.low52wKrw || perf.low52wKrw;

            const marketCapKrw = nMetrics.marketCapKrw;
            const marketCapUsd = marketCapKrw && fxUsdKrw ? Math.round(marketCapKrw / fxUsdKrw) : null;
            const marketCapBillionUsd = marketCapUsd ? round(marketCapUsd / 1e9, 2) : null;
            const priceUsd = priceKrw && fxUsdKrw ? round(priceKrw / fxUsdKrw, 2) : null;

            const companyNameEn =
                target.nameEn || yMeta.longName || yMeta.shortName || nMetrics.stockNameEng || target.code;

            const record = {
                recordType: 'company_intel',
                query: rawQuery,
                status: 'OK',
                krxCode: target.code,
                yahooSymbol: target.yahooSymbol,
                exchange: target.exchange,
                companyNameEn,
                companyNameKo: target.nameKo || nMetrics.stockNameKo || null,
                sectorEn: target.sectorEn || null,
                marketStatus: nMetrics.marketStatus || (yMeta.marketState ?? null),
                pricing: {
                    currency: 'KRW',
                    priceKrw,
                    changeKrw,
                    changePct,
                    previousCloseKrw: prevCloseKrw,
                    dayHighKrw: yMeta.regularMarketDayHigh ? Math.round(yMeta.regularMarketDayHigh) : null,
                    dayLowKrw: yMeta.regularMarketDayLow ? Math.round(yMeta.regularMarketDayLow) : null,
                    volume: yMeta.regularMarketVolume ?? null,
                    priceUsd,
                    fxUsdKrw,
                },
                valuation: {
                    marketCapKrw,
                    marketCapUsd,
                    marketCapBillionUsd,
                    per: nMetrics.per,
                    pbr: nMetrics.pbr,
                    epsKrw: nMetrics.epsKrw,
                    bpsKrw: nMetrics.bpsKrw,
                    dividendYieldPct: nMetrics.dividendYieldPct,
                    foreignOwnershipPct: nMetrics.foreignOwnershipPct,
                    consensusTargetKrw: nMetrics.consensusTargetKrw,
                    consensusTargetUsd:
                        nMetrics.consensusTargetKrw && fxUsdKrw
                            ? round(nMetrics.consensusTargetKrw / fxUsdKrw, 2)
                            : null,
                },
                performance: {
                    return1wPct: perf.return1wPct,
                    return1mPct: perf.return1mPct,
                    return3mPct: perf.return3mPct,
                    returnYtdPct: perf.returnYtdPct,
                    high52wKrw,
                    low52wKrw,
                    pctFrom52wHigh:
                        priceKrw && high52wKrw ? round(((priceKrw - high52wKrw) / high52wKrw) * 100, 2) : null,
                },
                ...(includeHistory ? { recentOhlcv: perf.recentOhlcv } : {}),
                aiSummaryEn: '',
                sources: {
                    krxNaver: `https://finance.naver.com/item/main.naver?code=${target.code}`,
                    yahooFinance: `https://finance.yahoo.com/quote/${target.yahooSymbol}`,
                },
                fetchedAtUtc: new Date().toISOString(),
            };

            record.aiSummaryEn = buildAiSummary(record);

            await Actor.pushData(record);

            // Pay-per-event monetization hook ($0.02 per company lookup in Apify Store)
            try {
                if (typeof Actor.charge === 'function') {
                    await Actor.charge({ eventName: 'company-intel-lookup', count: 1 });
                }
            } catch (chargeErr) {
                log.debug(`Actor.charge skipped (local/non-PPE mode): ${chargeErr.message}`);
            }

            log.info(`Fetched ${record.companyNameEn} (${record.krxCode}): KRW ${record.pricing.priceKrw}`);
        } catch (err) {
            log.error(`Failed processing "${rawQuery}": ${err.message}`);
            await Actor.pushData({
                recordType: 'company_intel',
                query: rawQuery,
                status: 'ERROR',
                error: err.message,
                fetchedAtUtc: new Date().toISOString(),
            });
        }
    }
} finally {
    await Actor.exit();
}
