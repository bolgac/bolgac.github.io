const USER = "bolgac";

const REPOS = [
  {
    slug: "ai-llm-pricing-tracker",
    title: "AI LLM Pricing Tracker",
    cadence: "Every 12h",
    rule: "Diff-only updates",
    summary: "Normalized per-1M-token input/output API pricing across LLM providers.",
    sources: "OpenRouter public catalog & provider pricing metadata",
    jsonPath: "data/models.json",
    csvPath: "data/models.csv",
    itemsKey: "models",
    columns: ["provider", "model_id", "name", "input_price_per_1m", "output_price_per_1m", "context_length"],
    metricCandidates: ["input_price_per_1m", "prompt_price_per_1m", "input_price", "price_per_1m", "output_price_per_1m"],
    metricLabel: "Price ($ / 1M tokens)",
    labelKey: "name",
    secondaryLabelKey: "provider",
    showCheapestTop5: true
  },
  {
    slug: "ai-provider-status-latency",
    title: "AI Provider Status & Latency",
    cadence: "Every 1h",
    rule: "Diff-only updates",
    summary: "Live health status, active incidents, and real endpoint latency for 8 major AI/LLM providers.",
    sources: "Statuspage v2 JSON, Google Cloud incidents, RSS feeds, reachability probes",
    jsonPath: "data/status.json",
    csvPath: "data/status.csv",
    itemsKey: "providers",
    columns: ["provider", "name", "status", "is_available", "latency_ms", "incident_count", "active_incident_title", "checked_at"],
    metricCandidates: ["latency_ms", "incident_count"],
    metricLabel: "Latency (ms)",
    labelKey: "name",
    secondaryLabelKey: "status",
    showCheapestTop5: false
  },
  {
    slug: "crypto-funding-rates-archive",
    title: "Crypto Funding Rates Archive",
    cadence: "Every 4h",
    rule: "Scheduled snapshot",
    summary: "Perpetual funding rates, open interest, mark prices, and market sentiment across 13 assets.",
    sources: "Binance Futures, Bybit v5, Fear & Greed, CoinGecko",
    jsonPath: "data/market.json",
    csvPath: "data/market.csv",
    itemsKey: "records",
    columns: ["symbol", "exchange", "granularity", "funding_rate_8h_pct", "mark_price", "open_interest", "timestamp"],
    metricCandidates: ["open_interest", "mark_price", "funding_rate_8h_pct"],
    metricLabel: "Open Interest ($)",
    labelKey: "symbol",
    secondaryLabelKey: "exchange",
    showCheapestTop5: false
  },
  {
    slug: "defi-tvl-growth-archive",
    title: "DeFi TVL & Growth Archive",
    cadence: "Daily",
    rule: "Threshold update",
    summary: "TVL and 1d/7d growth metrics across chains and top DeFi protocols.",
    sources: "DefiLlama public endpoints",
    jsonPath: "data/chains.json",
    csvPath: "data/chains.csv",
    itemsKey: "chains",
    columns: ["name", "tvl", "change_1d", "change_7d", "tokenSymbol"],
    metricCandidates: ["tvl", "change_7d", "change_1d"],
    metricLabel: "TVL ($)",
    labelKey: "name",
    secondaryLabelKey: "tokenSymbol",
    showCheapestTop5: false
  }
];

const cache = new Map();
const state = {
  slug: "",
  query: "",
  sortKey: null,
  sortAsc: true,
  rows: [],
  columns: [],
  updatedAt: "—",
  selectedRowId: null,
  activeMetricKey: null
};

function rawUrl(slug, path) {
  return `https://raw.githubusercontent.com/${USER}/${slug}/main/${path}`;
}

function ghUrl(slug) {
  return `https://github.com/${USER}/${slug}`;
}

function esc(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function jsArg(v) {
  return esc(JSON.stringify(String(v)));
}

function toNum(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const cleaned = v.replace(/[$,%\s]/g, "");
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function detectMetricKey(repo, rows) {
  if (state.activeMetricKey) return state.activeMetricKey;
  for (const cand of repo.metricCandidates || []) {
    if (rows.some((r) => toNum(r?.[cand]) !== null)) {
      return cand;
    }
  }
  if (rows[0]) {
    for (const key of Object.keys(rows[0])) {
      if (toNum(rows[0][key]) !== null) return key;
    }
  }
  return repo.metricCandidates?.[0] || "value";
}

function toast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(window.__t);
  window.__t = setTimeout(() => el.classList.remove("show"), 2000);
}

function copyVal(text, msg = "Copied") {
  navigator.clipboard?.writeText(text).then(() => toast(msg)).catch(() => toast("Copy failed"));
}

async function fetchJson(slug, path) {
  const key = `${slug}/${path}`;
  if (cache.has(key)) return cache.get(key);
  const res = await fetch(`${rawUrl(slug, path)}?t=${Math.floor(Date.now() / 60000)}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  cache.set(key, data);
  return data;
}

function extractRows(payload, key) {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === "object") {
    if (key && Array.isArray(payload[key])) return payload[key];
    for (const k of Object.keys(payload)) {
      if (Array.isArray(payload[k])) return payload[k];
    }
    return [payload];
  }
  return [];
}

function rowId(row, idx) {
  if (!row || typeof row !== "object") return String(idx);
  if (row.model_id) return String(row.model_id);
  if (row.id) return String(row.id);
  if (row.provider && row.name) return `${row.provider}:${row.name}`;
  if (row.provider) return String(row.provider);
  if (row.symbol) {
    return [row.symbol, row.exchange, row.granularity].filter(Boolean).join(":");
  }
  if (row.name) return String(row.name);
  return String(idx);
}

function fmtMetric(metricKey, val) {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  if (metricKey.includes("price")) return `$${val.toFixed(4)}`;
  if (["tvl", "mark_price", "open_interest", "volume_24h_usd"].includes(metricKey)) {
    return `$${val.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  }
  if (metricKey.includes("latency")) return `${val.toFixed(2)} ms`;
  if (metricKey.endsWith("funding_rate_8h_pct")) return `${val.toFixed(4)}%`;
  if (metricKey.includes("funding_rate")) return val.toFixed(6);
  if (metricKey.includes("change_")) {
    return `${val > 0 ? "+" : ""}${val.toFixed(2)}%`;
  }
  if (metricKey.includes("incident_count") || metricKey.includes("context_length")) {
    return Math.round(val).toLocaleString("en-US");
  }
  return val.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function fmtCell(col, val) {
  if (val === null || val === undefined || val === "") return "—";
  if (typeof val === "boolean") {
    return `<span class="dot ${val ? "dot-ok" : "dot-err"}"></span>${val}`;
  }
  if (col === "status") {
    const s = String(val).toLowerCase();
    let cls = "dot-err";
    if (s === "operational") cls = "dot-ok";
    else if (s === "degraded_performance" || s === "maintenance") cls = "dot-warn";
    else if (s === "unknown") cls = "dot-muted";
    return `<span class="dot ${cls}"></span>${esc(val)}`;
  }
  const num = toNum(val);
  if (num !== null) {
    if (col.includes("price") && col.includes("_per_1m")) return `$${num.toFixed(4)}`;
    if (["tvl", "mark_price", "open_interest", "volume_24h_usd"].includes(col)) {
      return `$${num.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
    }
    if (col.includes("change_")) return `${num > 0 ? "+" : ""}${num.toFixed(2)}%`;
    if (col === "funding_rate_8h_pct") return `${num.toFixed(4)}%`;
    if (col === "latency_ms") return `${num.toFixed(2)} ms`;
    if (col === "btc_dominance") return `${num.toFixed(2)}%`;
    return Number.isInteger(num)
      ? num.toLocaleString("en-US")
      : num.toLocaleString("en-US", { maximumFractionDigits: 4 });
  }
  if (Array.isArray(val)) return esc(val.join(", ") || "—");
  return esc(val);
}

function renderNav() {
  const nav = document.getElementById("top-nav");
  const items = [{ slug: "", label: "Overview" }, ...REPOS.map((r) => ({ slug: r.slug, label: r.slug }))];
  nav.innerHTML = items
    .map((i) => `<a class="nav-link ${state.slug === i.slug ? "active" : ""}" href="#/${i.slug}">${esc(i.label)}</a>`)
    .join("");
}

async function renderHome() {
  const app = document.getElementById("app");
  app.innerHTML = `
    <section class="hero">
      <h1>Open Data Archives</h1>
      <p>Automated JSON &amp; CSV feeds for LLM pricing, AI provider health, crypto funding rates, and DeFi liquidity.</p>
    </section>

    <section class="kpi-row">
      <div class="kpi">
        <div class="label">Repositories</div>
        <div class="value">${REPOS.length}</div>
        <div class="sub">Automated pipelines</div>
      </div>
      <div class="kpi">
        <div class="label">Total Rows</div>
        <div class="value" id="kpi-rows">...</div>
        <div class="sub">Primary feeds combined</div>
      </div>
      <div class="kpi">
        <div class="label">AI Status</div>
        <div class="value" id="kpi-ai">...</div>
        <div class="sub">Operational endpoints</div>
      </div>
    </section>

    <section class="cards">
      ${REPOS.map(
        (r) => `
        <article class="card">
          <div>
            <div class="card-top">
              <div class="card-title">${esc(r.slug)}</div>
              <span class="tag">${esc(r.cadence)}</span>
            </div>
            <p>${esc(r.summary)}</p>
          </div>
          <div class="card-foot">
            <span id="meta-${r.slug}">Loading...</span>
            <div class="actions">
              <a class="btn btn-sm btn-outline" href="${ghUrl(r.slug)}" target="_blank" rel="noopener">GitHub</a>
              <a class="btn btn-primary btn-sm" href="#/${r.slug}">Explore</a>
            </div>
          </div>
        </article>
      `
      ).join("")}
    </section>
  `;

  let total = 0;
  await Promise.all(
    REPOS.map(async (r) => {
      const el = document.getElementById(`meta-${r.slug}`);
      try {
        const data = await fetchJson(r.slug, r.jsonPath);
        const rows = extractRows(data, r.itemsKey);
        total += rows.length;
        if (el) el.textContent = `${rows.length} records`;
        if (r.slug === "ai-provider-status-latency") {
          const ok = rows.filter((x) => String(x.status || "").toLowerCase() === "operational").length;
          const aiEl = document.getElementById("kpi-ai");
          if (aiEl) aiEl.textContent = `${ok}/${rows.length} OK`;
        }
      } catch {
        if (el) el.textContent = "Pending";
        if (r.slug === "ai-provider-status-latency") {
          const aiEl = document.getElementById("kpi-ai");
          if (aiEl) aiEl.textContent = "n/a";
        }
      }
    })
  );
  const rowsEl = document.getElementById("kpi-rows");
  if (rowsEl) rowsEl.textContent = total.toLocaleString("en-US");
}

function getCheapest5(rows, metricKey) {
  return [...rows]
    .map((r) => ({ row: r, val: toNum(r?.[metricKey]) }))
    .filter((x) => x.val !== null && x.val >= 0)
    .sort((a, b) => a.val - b.val)
    .slice(0, 5)
    .map((x) => x.row);
}

function buildBarChartHtml(repo, rows, selectedId, metricKey) {
  const scored = rows
    .map((r, idx) => ({ r, id: rowId(r, idx), val: toNum(r?.[metricKey]) }))
    .filter((x) => x.val !== null);

  if (!scored.length) {
    return `<div class="empty">No numeric values found for <code>${esc(metricKey)}</code>.</div>`;
  }

  const chosen =
    scored.find((x) => x.id === selectedId) ||
    [...scored].sort((a, b) => Math.abs(a.val) - Math.abs(b.val))[0];

  const chosenSec = chosen.r?.[repo.secondaryLabelKey];
  const peers = scored
    .filter((x) => x.id !== chosen.id)
    .sort((a, b) => {
      const aSame = chosenSec && a.r?.[repo.secondaryLabelKey] === chosenSec ? 0 : 1;
      const bSame = chosenSec && b.r?.[repo.secondaryLabelKey] === chosenSec ? 0 : 1;
      if (aSame !== bSame) return aSame - bSame;
      return Math.abs(a.val - chosen.val) - Math.abs(b.val - chosen.val);
    })
    .slice(0, 5);

  const items = [chosen, ...peers];
  const maxAbs = Math.max(...items.map((x) => Math.abs(x.val)), 0.0001);

  return `
    <div style="display:flex; flex-direction:column; gap:10px;">
      ${items
        .map((item) => {
          const pct = Math.max(3, Math.min(100, Math.round((Math.abs(item.val) / maxAbs) * 100)));
          const isSelected = item.id === chosen.id;
          const label = String(
            item.r?.[repo.labelKey] || item.r?.model_id || item.r?.provider || item.r?.symbol || item.id
          );
          const subParts = [];
          if (repo.secondaryLabelKey && item.r?.[repo.secondaryLabelKey]) {
            subParts.push(item.r[repo.secondaryLabelKey]);
          }
          if (item.r?.granularity) subParts.push(item.r.granularity);
          const sub = subParts.length ? ` · ${subParts.join(" · ")}` : "";
          const barColor = isSelected ? "var(--accent)" : "#3b4d6b";

          return `
            <div onclick="selectRow(${jsArg(item.id)})" style="cursor:pointer;">
              <div style="display:flex; justify-content:space-between; gap:8px; font-size:0.78rem; margin-bottom:4px;">
                <span style="color:${isSelected ? "var(--text)" : "var(--muted)"}; font-family:var(--mono); font-weight:${isSelected ? "600" : "400"}; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                  ${esc(label)}<span style="color:var(--subtle);">${esc(sub)}</span>
                </span>
                <span style="font-family:var(--mono); color:${isSelected ? "var(--accent)" : "var(--text)"}; white-space:nowrap;">
                  ${esc(fmtMetric(metricKey, item.val))}
                </span>
              </div>
              <div style="height:10px; background:var(--bg); border:1px solid var(--border); border-radius:999px; overflow:hidden;">
                <div style="width:${pct}%; height:100%; background:${barColor}; border-radius:999px; transition:width 0.2s ease;"></div>
              </div>
            </div>
          `;
        })
        .join("")}
    </div>
  `;
}

function renderInsights(repo) {
  const wrap = document.getElementById("insights-area");
  if (!wrap) return;

  const metricKey = detectMetricKey(repo, state.rows);
  const cheapest5 = repo.showCheapestTop5 ? getCheapest5(state.rows, metricKey) : [];
  const entries = state.rows.map((r, i) => ({ r, id: rowId(r, i) }));

  const chosenEntry =
    entries.find((x) => x.id === state.selectedRowId) ||
    (cheapest5[0] ? { r: cheapest5[0], id: rowId(cheapest5[0], 0) } : null) ||
    entries[0] ||
    null;

  if (chosenEntry && !state.selectedRowId) {
    state.selectedRowId = chosenEntry.id;
  }

  const focusName =
    chosenEntry?.r?.[repo.labelKey] ||
    chosenEntry?.r?.model_id ||
    chosenEntry?.r?.provider ||
    chosenEntry?.r?.symbol ||
    "—";
  const chosenVal = chosenEntry ? toNum(chosenEntry.r?.[metricKey]) : null;

  const leftPanel = repo.showCheapestTop5
    ? `
      <div class="panel">
        <div class="panel-header">
          <span class="panel-title">Cheapest 5 Models</span>
          <span class="panel-sub">${esc(metricKey)}</span>
        </div>
        <table class="mini-table">
          <thead>
            <tr>
              <th>Model</th>
              <th>Provider</th>
              <th>Price</th>
            </tr>
          </thead>
          <tbody>
            ${cheapest5
              .map((m) => {
                const id = rowId(m, 0);
                const sel = id === state.selectedRowId ? "selected" : "";
                const pVal = toNum(m?.[metricKey]);
                return `
                  <tr class="${sel}" onclick="selectRow(${jsArg(id)})">
                    <td style="font-family:var(--mono);">${esc(String(m.name || m.model_id || "").slice(0, 24))}</td>
                    <td>${esc(m.provider || "—")}</td>
                    <td style="font-family:var(--mono);">${esc(fmtMetric(metricKey, pVal))}</td>
                  </tr>
                `;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    `
    : `
      <div class="panel">
        <div class="panel-header">
          <span class="panel-title">Selected Comparison</span>
          <span class="panel-sub">${esc(metricKey)}</span>
        </div>
        <p style="font-size:0.84rem; color:var(--muted); margin-bottom:10px;">
          Click any row in the main table below to compare that item against peers on <strong>${esc(metricKey)}</strong>.
        </p>
        <div class="meta-strip" style="grid-template-columns:1fr;">
          <div class="meta-cell">
            <div class="k">Active Item</div>
            <div class="v" style="font-family:var(--mono);">${esc(focusName)}</div>
          </div>
          <div class="meta-cell">
            <div class="k">${esc(metricKey)}</div>
            <div class="v" style="font-family:var(--mono);">${esc(fmtMetric(metricKey, chosenVal))}</div>
          </div>
        </div>
      </div>
    `;

  wrap.innerHTML = `
    <div class="insights-grid">
      ${leftPanel}
      <div class="panel">
        <div class="panel-header">
          <span class="panel-title">Comparison Chart (${esc(metricKey)})</span>
          <span class="panel-sub">${esc(String(focusName).slice(0, 24))}</span>
        </div>
        ${buildBarChartHtml(repo, state.rows, state.selectedRowId, metricKey)}
      </div>
    </div>
  `;
}

function renderMainTable(repo) {
  const meta = document.getElementById("table-meta");
  const wrap = document.getElementById("table-wrap");
  if (!meta || !wrap) return;

  const q = state.query.trim().toLowerCase();
  let list = q ? state.rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q)) : [...state.rows];

  if (state.sortKey) {
    const k = state.sortKey;
    const dir = state.sortAsc ? 1 : -1;
    list.sort((a, b) => {
      const va = a?.[k];
      const vb = b?.[k];
      if (va === vb) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      const na = toNum(va);
      const nb = toNum(vb);
      if (na !== null && nb !== null) return (na - nb) * dir;
      return String(va).localeCompare(String(vb)) * dir;
    });
  }

  if (meta) {
    meta.textContent = `Updated: ${state.updatedAt} · ${list.length} / ${state.rows.length} rows`;
  }

  if (!list.length || !state.columns.length) {
    wrap.innerHTML = `<div class="empty">No matching rows.</div>`;
    return;
  }

  wrap.innerHTML = `
    <table class="data-table">
      <thead>
        <tr>
          ${state.columns
            .map((c) => {
              const mark = state.sortKey === c ? (state.sortAsc ? " ↑" : " ↓") : "";
              return `<th onclick="sortBy(${jsArg(c)})">${esc(c)}${mark}</th>`;
            })
            .join("")}
        </tr>
      </thead>
      <tbody>
        ${list
          .slice(0, 200)
          .map((row, i) => {
            const id = rowId(row, i);
            const sel = id === state.selectedRowId ? "selected" : "";
            return `
              <tr class="${sel}" onclick="selectRow(${jsArg(id)})">
                ${state.columns.map((c) => `<td>${fmtCell(c, row[c])}</td>`).join("")}
              </tr>
            `;
          })
          .join("")}
      </tbody>
    </table>
  `;
}

async function renderRepo(repo) {
  const app = document.getElementById("app");
  const jsonLink = rawUrl(repo.slug, repo.jsonPath);
  const csvLink = rawUrl(repo.slug, repo.csvPath);

  app.innerHTML = `
    <section class="detail-head">
      <a class="back" href="#/">← All archives</a>
      <div class="title-bar">
        <div>
          <h1>${esc(repo.title || repo.slug)}</h1>
          <div class="repo-slug">${esc(repo.slug)}</div>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn btn-sm" onclick="copyVal(${jsArg(jsonLink)}, 'JSON URL copied')">Copy JSON URL</button>
          <a class="btn btn-sm" href="${jsonLink}" target="_blank" rel="noopener">Raw JSON</a>
          <a class="btn btn-sm" href="${csvLink}" target="_blank" rel="noopener">Raw CSV</a>
          <a class="btn btn-primary btn-sm" href="${ghUrl(repo.slug)}" target="_blank" rel="noopener">GitHub</a>
        </div>
      </div>
      <p class="lead">${esc(repo.summary)}</p>
      <div class="meta-strip">
        <div class="meta-cell"><div class="k">Cadence</div><div class="v">${esc(repo.cadence)}</div></div>
        <div class="meta-cell"><div class="k">Commit Rule</div><div class="v">${esc(repo.rule)}</div></div>
        <div class="meta-cell"><div class="k">Sources</div><div class="v">${esc(repo.sources)}</div></div>
      </div>
    </section>

    <div id="insights-area"></div>

    <div class="toolbar">
      <div class="table-meta" id="table-meta">Loading...</div>
      <input class="search" type="search" placeholder="Filter rows..." value="${esc(state.query)}" oninput="onSearch(this.value)" />
    </div>

    <div class="table-card" id="table-wrap">
      <div class="empty">Loading ${esc(repo.jsonPath)}...</div>
    </div>

    <section class="panel" style="margin-top:18px;">
      <div class="panel-header">
        <span class="panel-title">Quick Fetch (Python)</span>
        <button class="btn btn-sm" onclick="copyVal(${jsArg("curl -sL " + jsonLink)}, 'cURL copied')">Copy cURL</button>
      </div>
      <pre class="snippet">import json, urllib.request
data = json.loads(urllib.request.urlopen("${esc(jsonLink)}", timeout=15).read().decode())
print(data.get("updated_at"), len(data.get("${esc(repo.itemsKey)}", [])))</pre>
    </section>
  `;

  try {
    const payload = await fetchJson(repo.slug, repo.jsonPath);
    const rows = extractRows(payload, repo.itemsKey);
    state.rows = rows;
    state.updatedAt =
      payload.updated_at || payload.checked_at || payload.generated_at || payload.timestamp || "N/A";
    state.columns = repo.columns.filter((c) => rows.some((r) => r && c in r));
    if (!state.columns.length && rows[0]) state.columns = Object.keys(rows[0]).slice(0, 7);

    const metricKey = detectMetricKey(repo, rows);
    if (!state.selectedRowId && rows.length) {
      const defaultItem = repo.showCheapestTop5 ? getCheapest5(rows, metricKey)[0] || rows[0] : rows[0];
      state.selectedRowId = rowId(defaultItem, 0);
    }

    renderInsights(repo);
    renderMainTable(repo);
  } catch (err) {
    document.getElementById("table-wrap").innerHTML = `<div class="empty">Failed to load ${esc(repo.jsonPath)} (${esc(err.message)})</div>`;
  }
}

function selectRow(id) {
  state.selectedRowId = id;
  const repo = REPOS.find((r) => r.slug === state.slug);
  if (!repo) return;
  renderInsights(repo);
  renderMainTable(repo);
}

function onSearch(val) {
  state.query = val;
  const repo = REPOS.find((r) => r.slug === state.slug);
  if (repo) renderMainTable(repo);
}

function sortBy(col) {
  if (state.sortKey === col) state.sortAsc = !state.sortAsc;
  else {
    state.sortKey = col;
    state.sortAsc = true;
  }
  const repo = REPOS.find((r) => r.slug === state.slug);
  if (repo) renderMainTable(repo);
}

function route() {
  const slug = window.location.hash.replace(/^#\/?/, "").split("?")[0].trim();
  const repo = REPOS.find((r) => r.slug === slug);
  state.slug = repo ? repo.slug : "";
  state.query = "";
  state.sortKey = null;
  state.sortAsc = true;
  state.selectedRowId = null;
  state.activeMetricKey = null;

  renderNav();
  if (repo) renderRepo(repo);
  else renderHome();
}

window.addEventListener("hashchange", route);
route();
