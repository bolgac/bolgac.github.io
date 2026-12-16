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
    metricKey: "input_price_per_1m",
    metricLabel: "Input Price ($ / 1M tokens)",
    labelKey: "name",
    secondaryLabelKey: "provider",
    showCheapestTop5: true
  },
  {
    slug: "ai-provider-status-latency",
    title: "AI Provider Status & Latency",
    cadence: "Every 1h",
    rule: "Diff-only updates",
    summary: "Live health status, incident feed, and HTTP response latency for AI providers.",
    sources: "Statuspage v2 JSON, Google Cloud incidents, RSS feeds, reachability probes",
    jsonPath: "data/status.json",
    csvPath: "data/status.csv",
    itemsKey: "providers",
    columns: ["provider", "name", "status", "is_available", "latency_ms", "incident_count", "checked_at"],
    metricKey: "latency_ms",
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
    summary: "Perpetual funding rates, open interest, mark prices, and market sentiment.",
    sources: "Binance Futures, Bybit v5, Fear & Greed, CoinGecko",
    jsonPath: "data/funding_1h.json",
    csvPath: "data/funding_1h.csv",
    itemsKey: "rates",
    columns: ["symbol", "exchange", "funding_rate", "mark_price", "open_interest", "timestamp"],
    metricKey: "mark_price",
    metricLabel: "Mark Price ($)",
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
    metricKey: "tvl",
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
  selectedRowId: null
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
  return row.model_id || row.provider || row.symbol || row.name || String(idx);
}

function fmtCell(col, val) {
  if (val === null || val === undefined || val === "") return "—";
  if (typeof val === "boolean") {
    return `<span class="dot ${val ? "dot-ok" : "dot-err"}"></span>${val}`;
  }
  if (col === "status") {
    const s = String(val).toLowerCase();
    const cls = s === "operational" ? "dot-ok" : s.includes("degraded") ? "dot-warn" : "dot-err";
    return `<span class="dot ${cls}"></span>${esc(val)}`;
  }
  if (typeof val === "number") {
    if (col.includes("price")) return `$${val.toFixed(4)}`;
    if (col === "tvl") return `$${Math.round(val).toLocaleString("en-US")}`;
    if (col.includes("change_")) return `${val > 0 ? "+" : ""}${val.toFixed(2)}%`;
    return Number.isInteger(val) ? val.toLocaleString("en-US") : val.toLocaleString("en-US", { maximumFractionDigits: 4 });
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
            <a class="btn btn-primary btn-sm" href="#/${r.slug}">Explore</a>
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
          const ok = rows.filter((x) => x.status === "operational").length;
          const aiEl = document.getElementById("kpi-ai");
          if (aiEl) aiEl.textContent = `${ok}/${rows.length} OK`;
        }
      } catch {
        if (el) el.textContent = "Pending";
      }
    })
  );
  const rowsEl = document.getElementById("kpi-rows");
  if (rowsEl) rowsEl.textContent = total.toLocaleString("en-US");
}

function getCheapest5(rows) {
  return [...rows]
    .filter((r) => typeof r.input_price_per_1m === "number" && r.input_price_per_1m >= 0)
    .sort((a, b) => a.input_price_per_1m - b.input_price_per_1m)
    .slice(0, 5);
}

function buildComparisonSvg(repo, rows, selectedId) {
  const mKey = repo.metricKey;
  const numericRows = rows
    .map((r, idx) => ({ r, id: rowId(r, idx), val: Number(r[mKey]) }))
    .filter((x) => Number.isFinite(x.val) && x.val > 0);

  if (!numericRows.length) {
    return `<div class="empty">No numeric data available for comparison chart.</div>`;
  }

  const chosen = numericRows.find((x) => x.id === selectedId) || [...numericRows].sort((a, b) => a.val - b.val)[0];
  const chosenProvider = chosen.r[repo.secondaryLabelKey];

  // Compare selected item + peers (either same provider or top/cheapest peers)
  const peers = numericRows
    .filter((x) => x.id !== chosen.id)
    .sort((a, b) => {
      const aSame = chosenProvider && a.r[repo.secondaryLabelKey] === chosenProvider ? 0 : 1;
      const bSame = chosenProvider && b.r[repo.secondaryLabelKey] === chosenProvider ? 0 : 1;
      if (aSame !== bSame) return aSame - bSame;
      return Math.abs(a.val - chosen.val) - Math.abs(b.val - chosen.val);
    })
    .slice(0, 5);

  const items = [chosen, ...peers];
  const maxVal = Math.max(...items.map((x) => x.val), 1);

  const rowH = 34;
  const height = items.length * rowH + 12;
  const width = 560;
  const labelW = 175;
  const barMaxW = width - labelW - 95;

  const bars = items
    .map((item, i) => {
      const y = i * rowH + 6;
      const barW = Math.max(4, Math.round((item.val / maxVal) * barMaxW));
      const isSelected = item.id === chosen.id;
      const fill = isSelected ? "#60a5fa" : "#334155";
      const labelText = String(item.r[repo.labelKey] || item.id).slice(0, 24);
      const valText = mKey.includes("price") ? `$${item.val.toFixed(4)}` : item.val.toLocaleString("en-US", { maximumFractionDigits: 2 });

      return `
        <g transform="translate(0, ${y})">
          <text x="0" y="16" fill="${isSelected ? "#eef2f7" : "#94a3b8"}" font-size="11" font-family="monospace">${esc(labelText)}</text>
          <rect x="${labelW}" y="4" width="${barW}" height="18" rx="4" fill="${fill}" />
          <text x="${labelW + barW + 8}" y="17" fill="#cbd5e1" font-size="11" font-family="monospace">${esc(valText)}</text>
        </g>
      `;
    })
    .join("");

  return `
    <svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img" aria-label="Comparison chart">
      ${bars}
    </svg>
  `;
}

function renderInsights(repo) {
  const wrap = document.getElementById("insights-area");
  if (!wrap) return;

  const cheapest5 = repo.showCheapestTop5 ? getCheapest5(state.rows) : [];
  const chosenItem =
    state.rows.map((r, i) => ({ r, id: rowId(r, i) })).find((x) => x.id === state.selectedRowId)?.r ||
    (cheapest5[0] || state.rows[0]);

  const focusName = chosenItem ? (chosenItem[repo.labelKey] || chosenItem.model_id || chosenItem.provider || "") : "—";

  const leftPanel = repo.showCheapestTop5
    ? `
      <div class="panel">
        <div class="panel-header">
          <span class="panel-title">Cheapest 5 Models (Input / 1M)</span>
          <span class="panel-sub">Click row to compare</span>
        </div>
        <table class="mini-table">
          <thead>
            <tr>
              <th>Model</th>
              <th>Provider</th>
              <th>Input</th>
              <th>Output</th>
            </tr>
          </thead>
          <tbody>
            ${cheapest5
              .map((m, idx) => {
                const id = rowId(m, idx);
                const sel = id === state.selectedRowId ? "selected" : "";
                return `
                  <tr class="${sel}" onclick="selectRow('${esc(id)}')">
                    <td>${esc(String(m.name || m.model_id || "").slice(0, 26))}</td>
                    <td>${esc(m.provider || "—")}</td>
                    <td>$${Number(m.input_price_per_1m).toFixed(4)}</td>
                    <td>${typeof m.output_price_per_1m === "number" ? "$" + m.output_price_per_1m.toFixed(4) : "—"}</td>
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
          <span class="panel-title">Selected Record</span>
          <span class="panel-sub">${esc(repo.rule)}</span>
        </div>
        <p style="font-size:0.86rem; color:var(--muted); margin-bottom:10px;">
          Click any row in the dataset table below to compare <strong>${esc(repo.metricLabel)}</strong> against nearby entries.
        </p>
        <div class="meta-cell">
          <div class="k">Focused Item</div>
          <div class="v" style="font-family:var(--mono);">${esc(focusName)}</div>
        </div>
      </div>
    `;

  wrap.innerHTML = `
    <div class="insights-grid">
      ${leftPanel}
      <div class="panel">
        <div class="panel-header">
          <span class="panel-title">${esc(repo.metricLabel)} Comparison</span>
          <span class="panel-sub">Focus: ${esc(String(focusName).slice(0, 22))}</span>
        </div>
        ${buildComparisonSvg(repo, state.rows, state.selectedRowId)}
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
      if (typeof va === "number" && typeof vb === "number") return (va - vb) * dir;
      return String(va).localeCompare(String(vb)) * dir;
    });
  }

  meta.textContent = `Updated: ${state.updatedAt} · ${list.length} / ${state.rows.length} rows`;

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
              return `<th onclick="sortBy('${esc(c)}')">${esc(c)}${mark}</th>`;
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
              <tr class="${sel}" onclick="selectRow('${esc(id)}')">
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
        <h1>${esc(repo.slug)}</h1>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn btn-sm" onclick="copyVal('${jsonLink}', 'JSON URL copied')">Copy JSON URL</button>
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
        <button class="btn btn-sm" onclick="copyVal('curl -sL ${jsonLink}', 'cURL copied')">Copy cURL</button>
      </div>
      <pre class="snippet">import json, urllib.request
data = json.loads(urllib.request.urlopen("${jsonLink}", timeout=15).read().decode())
print(data.get("updated_at"), len(data.get("${repo.itemsKey}", [])))</pre>
    </section>
  `;

  try {
    const payload = await fetchJson(repo.slug, repo.jsonPath);
    const rows = extractRows(payload, repo.itemsKey);
    state.rows = rows;
    state.updatedAt = payload.updated_at || payload.checked_at || payload.timestamp || "N/A";
    state.columns = repo.columns.filter((c) => rows.some((r) => r && c in r));
    if (!state.columns.length && rows[0]) state.columns = Object.keys(rows[0]).slice(0, 7);

    if (!state.selectedRowId && rows.length) {
      const defaultItem = repo.showCheapestTop5 ? getCheapest5(rows)[0] || rows[0] : rows[0];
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

  renderNav();
  if (repo) renderRepo(repo);
  else renderHome();
}

window.addEventListener("hashchange", route);
route();
