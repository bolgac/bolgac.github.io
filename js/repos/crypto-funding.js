import { fetchJson } from "../core/api.js";
import { esc, toNum, fmtInt, fmtCompactUsd, fmtPrice } from "../core/utils.js";
import { mountTable } from "../ui/table.js";
import { state, resetTableState } from "../core/state.js";

export const config = {
  slug: "crypto-funding-rates-archive",
  navLabel: "Crypto Funding",
  title: "Crypto Funding Rates Archive",
  eyebrow: "Derivatives & Market Structure",
  accent: "amber",
  cadence: "Every 4h",
  rule: "Scheduled snapshot",
  sources: "Binance Futures · Bybit v5 · CoinGecko · Alternative.me",
  description: "Hourly and daily perpetual funding rates, open interest, mark prices, 24h volume, Fear & Greed, and BTC dominance across 13 assets from Binance and Bybit in parallel.",
  datasets: [
    { path: "data/market.json", label: "market.json", format: "JSON", primary: true },
    { path: "data/market.csv", label: "market.csv", format: "CSV", primary: true },
  ],
};

export async function load() {
  const payload = await fetchJson(config.slug, "data/market.json");
  const records = (payload.records || []).map((r) => ({
    ...r,
    exchange_primary: String(r.exchange || "").split("+")[0] || "—",
  }));
  return { updatedAt: payload.generated_at, records };
}

export function overviewPreview(data) {
  const sample = data.records.find((r) => r.granularity === "1h") || data.records[0] || {};
  const fg = toNum(sample.fear_greed_index);
  const dom = toNum(sample.btc_dominance);
  const btc = data.records.find((r) => r.symbol === "BTCUSDT" && r.exchange_primary === "binance" && r.granularity === "1h");
  const fr = btc ? toNum(btc.funding_rate_8h_pct) : null;
  return `
    <div class="mini-stat-pair">
      <div><div class="mini-label">Fear &amp; Greed</div><div class="mini-big">${fg !== null ? fg : "—"}</div></div>
      <div><div class="mini-label">BTC Dom.</div><div class="mini-big">${dom !== null ? dom.toFixed(1) + "%" : "—"}</div></div>
      <div><div class="mini-label">BTC Funding</div><div class="mini-big" style="color:${(fr || 0) >= 0 ? "var(--emerald)" : "var(--rose)"}">${fr !== null ? (fr > 0 ? "+" : "") + fr.toFixed(4) + "%" : "—"}</div></div>
    </div>
  `;
}

export function detailBody(data) {
  const gran = state.granularity || "1h";
  const filtered = (data.records || []).filter((r) => r.granularity === gran);
  const sample = filtered[0] || data.records[0] || {};
  const fg = toNum(sample.fear_greed_index);
  const dom = toNum(sample.btc_dominance);

  const withRate = filtered.map((r) => ({ ...r, rate: toNum(r.funding_rate_8h_pct) })).filter((r) => r.rate !== null);
  const positive = [...withRate].filter((r) => r.rate > 0).sort((a, b) => b.rate - a.rate).slice(0, 5);
  const negative = [...withRate].filter((r) => r.rate < 0).sort((a, b) => a.rate - b.rate).slice(0, 5);
  const extremes = [...positive, ...negative].sort((a, b) => b.rate - a.rate);
  const maxAbs = Math.max(...extremes.map((r) => Math.abs(r.rate)), 0.0001);

  const oiSorted = [...filtered].filter((r) => toNum(r.open_interest) !== null)
    .sort((a, b) => toNum(b.open_interest) - toNum(a.open_interest)).slice(0, 8);
  const maxOi = Math.max(...oiSorted.map((r) => toNum(r.open_interest)), 1);
  const totalVol = filtered.reduce((s, r) => s + (toNum(r.volume_24h_usd) || 0), 0);

  let fgLabel = "—";
  if (fg !== null) fgLabel = fg >= 60 ? "Greed" : fg >= 40 ? "Neutral" : fg >= 25 ? "Fear" : "Extreme Fear";

  return `
    <div class="kpi-strip">
      <div class="kpi-card"><div class="k">Fear &amp; Greed</div><div class="v">${fg !== null ? fg : "—"}</div><div class="s">${esc(fgLabel)}</div></div>
      <div class="kpi-card"><div class="k">BTC Dominance</div><div class="v">${dom !== null ? dom.toFixed(2) + "%" : "—"}</div><div class="s">market cap share</div></div>
      <div class="kpi-card"><div class="k">Tracked rows</div><div class="v">${fmtInt(filtered.length)}</div><div class="s">${gran} granularity</div></div>
      <div class="kpi-card"><div class="k">24h volume</div><div class="v">${fmtCompactUsd(totalVol)}</div><div class="s">sum of tracked pairs</div></div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div><div class="panel-title">Funding Rate Extremes</div><div class="panel-sub">Top positive &amp; negative 8h-equivalent funding rates · ${gran} snapshot</div></div>
        <div class="panel-tools">
          <div class="segmented" id="granularity-toggle">
            <button class="${gran === "1h" ? "active" : ""}" data-gran="1h">1h</button>
            <button class="${gran === "1d" ? "active" : ""}" data-gran="1d">1d</button>
          </div>
        </div>
      </div>
      <div class="funding-list">
        ${extremes.map((r) => {
          const pct = Math.min(50, Math.max(2, Math.round((Math.abs(r.rate) / maxAbs) * 50)));
          const isPos = r.rate >= 0;
          return `
            <div class="funding-row">
              <div class="funding-symbol">${esc(r.symbol)}</div>
              <div class="funding-exch">${esc(r.exchange_primary)}</div>
              <div class="funding-track"><div class="funding-bar ${isPos ? "pos" : "neg"}" style="${isPos ? "left:50%" : "right:50%"};width:${pct}%"></div></div>
              <div class="funding-val ${isPos ? "pos" : "neg"}">${isPos ? "+" : ""}${r.rate.toFixed(4)}%</div>
            </div>
          `;
        }).join("")}
      </div>
    </div>

    <div class="two-col">
      <div class="panel">
        <div class="panel-head"><div><div class="panel-title">Market Sentiment</div><div class="panel-sub">Fear &amp; Greed index (0–100) &amp; BTC dominance</div></div></div>
        <div class="fg-wrap">
          <div><div class="fg-number">${fg !== null ? fg : "—"}</div><div class="fg-label">${esc(fgLabel)}</div></div>
          <div class="fg-bar"><div class="fg-marker" style="left:${fg !== null ? Math.max(0, Math.min(100, fg)) : 50}%"></div></div>
        </div>
        <div style="margin-top:18px">
          <div class="mini-label" style="margin-bottom:6px">BTC Dominance</div>
          <div class="health-bar" style="height:8px"><div style="width:${dom !== null ? Math.min(100, dom) : 0}%"></div></div>
          <div style="display:flex;justify-content:space-between;margin-top:5px;font-family:var(--mono);font-size:0.74rem;color:var(--muted)"><span>BTC</span><span>${dom !== null ? dom.toFixed(2) + "%" : "—"}</span></div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><div><div class="panel-title">Top Open Interest</div><div class="panel-sub">Highest open interest contracts · ${gran}</div></div></div>
        <div class="spectrum">
          ${oiSorted.map((r) => {
            const oi = toNum(r.open_interest);
            const pct = Math.max(4, Math.round((oi / maxOi) * 100));
            return `
              <div class="spectrum-row">
                <div class="spectrum-main">
                  <div class="spectrum-top"><span class="spectrum-name">${esc(r.symbol)}</span><span class="spectrum-sub">${esc(r.exchange_primary)}</span></div>
                  <div class="spectrum-track"><div style="width:${pct}%"></div></div>
                </div>
                <div class="spectrum-val">${fmtCompactUsd(oi)}</div>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div><div class="panel-title">Market Records</div><div class="panel-sub">${fmtInt(filtered.length)} rows · ${gran} granularity · binance &amp; bybit</div></div>
        <div class="panel-tools"><button class="btn btn-sm" id="btn-download-csv">Download CSV</button></div>
      </div>
      <div class="toolbar">
        <div class="toolbar-left">
          <div class="search-box">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
            <input type="search" id="table-search" placeholder="Filter by symbol…" />
          </div>
          <select class="select" id="table-filter-exchange">
            <option value="">All exchanges</option>
            <option value="binance">Binance</option>
            <option value="bybit">Bybit</option>
          </select>
        </div>
        <div class="toolbar-meta" id="table-meta"></div>
      </div>
      <div class="table-card" id="main-table-wrap"></div>
    </div>
  `;
}

export function bindDetail(root, data, ctx) {
  root.querySelector("#granularity-toggle")?.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-gran]");
    if (!btn) return;
    state.granularity = btn.dataset.gran;
    resetTableState();
    ctx.rerenderBody();
  });
  mountTable({ config: tableConfig(data), tableState: state.table });
}

export function tableConfig(data) {
  const gran = state.granularity || "1h";
  const base = (data.records || []).filter((r) => r.granularity === gran);
  return {
    rows: base,
    rowId: (r, i) => `${r.symbol}-${r.exchange_primary}-${i}`,
    columns: [
      { key: "symbol", label: "symbol" },
      { key: "exchange_primary", label: "exchange" },
      { key: "funding_rate_8h_pct", label: "funding_rate_8h_pct" },
      { key: "mark_price", label: "mark_price" },
      { key: "open_interest", label: "open_interest" },
      { key: "volume_24h_usd", label: "volume_24h_usd" },
    ],
    format: (key, val) => {
      if (key === "symbol") return `<span style="font-family:var(--mono);font-weight:600">${esc(val)}</span>`;
      if (key === "exchange_primary") return `<span class="pill ${val === "binance" ? "pill-warn" : "pill-violet"}">${esc(val)}</span>`;
      if (key === "funding_rate_8h_pct") {
        const n = toNum(val);
        return `<span style="font-family:var(--mono);color:${(n || 0) >= 0 ? "var(--emerald)" : "var(--rose)"}">${n !== null ? (n > 0 ? "+" : "") + n.toFixed(4) + "%" : "—"}</span>`;
      }
      if (key === "mark_price") return `<span style="font-family:var(--mono)">${fmtPrice(toNum(val))}</span>`;
      if (key.includes("open_interest") || key.includes("volume")) return `<span style="font-family:var(--mono)">${fmtCompactUsd(toNum(val))}</span>`;
      return esc(val);
    },
    filters: [
      { id: "exchange", label: "All exchanges", apply: (rows, val) => rows.filter((r) => r.exchange_primary === val) },
    ],
    csvName: `market-${gran}.csv`,
    rowDetail: (row) => row,
  };
}