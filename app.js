const GITHUB_USER = "bolgac";

const ARCHIVES = [
  {
    slug: "ai-provider-status-latency",
    name: "AI Provider Status & Latency",
    cadence: "Every 1 Hour",
    commitPolicy: "Diff-only (status, incidents, or latency threshold)",
    summary:
      "Hourly live health status, incident feed, and endpoint HTTP latency archive across OpenAI, Anthropic, Google Gemini, xAI, Mistral, DeepSeek, Groq, and OpenRouter.",
    architecture: [
      "Zero-dependency Python 3.11+ standard library collector (urllib, json, csv, xml.etree).",
      "Isolated per-provider fetch & reachability probes with explicit timeouts and SSL resilience.",
      "Material change detection prevents empty commits when no status or latency shift occurs."
    ],
    sources: "Statuspage v2 JSON APIs, Google Cloud incidents JSON, RSS feeds, and unauthenticated reachability probes.",
    cliCommand: "pip install ai-provider-status-latency && ai-status --only-issues",
    datasets: [
      {
        id: "status",
        label: "Provider Status",
        jsonPath: "data/status.json",
        csvPath: "data/status.csv",
        itemsKey: "providers",
        columns: ["provider", "name", "status", "is_available", "latency_ms", "incident_count", "checked_at"]
      },
      {
        id: "incidents",
        label: "Incidents",
        jsonPath: "data/incidents.json",
        csvPath: "data/incidents.csv",
        itemsKey: "incidents",
        columns: ["provider", "title", "status", "impact", "started_at", "resolved_at"]
      }
    ]
  },
  {
    slug: "ai-llm-pricing-tracker",
    name: "AI LLM Pricing Tracker",
    cadence: "Every 12 Hours",
    commitPolicy: "Diff-only (token price or context/output limit updates)",
    summary:
      "Normalized per-1M-token input and output API pricing, context lengths, and historical pricing diffs across leading foundation model providers.",
    architecture: [
      "Normalizes model pricing into consistent USD per 1M input/output tokens.",
      "Tracks schema-validated model records in JSON, minified JSON, and CSV formats.",
      "Publishes timestamped snapshots only when pricing or model limits change."
    ],
    sources: "OpenRouter public model catalog and provider pricing metadata.",
    cliCommand: "pip install ai-llm-pricing-tracker",
    datasets: [
      {
        id: "models",
        label: "Models & Token Pricing",
        jsonPath: "data/models.json",
        csvPath: "data/models.csv",
        itemsKey: "models",
        columns: ["provider", "model_id", "name", "input_price_per_1m", "output_price_per_1m", "context_length", "updated_at"]
      }
    ]
  },
  {
    slug: "crypto-funding-rates-archive",
    name: "Crypto Funding Rates Archive",
    cadence: "Every 4 Hours",
    commitPolicy: "Scheduled 4h snapshot",
    summary:
      "Multi-exchange perpetual futures funding rates, open interest, mark prices, 24h volume, Fear & Greed index, and BTC dominance across Binance and Bybit.",
    architecture: [
      "Parallel public market data collector covering 13 major crypto assets.",
      "Exports 1-hour and 1-day funding snapshots alongside macro market sentiment.",
      "Deterministic CSV and JSON outputs ready for pandas or backtesting pipelines."
    ],
    sources: "Binance Futures API, Bybit v5 Market API, Alternative.me Fear & Greed, CoinGecko Global.",
    cliCommand: "pip install crypto-funding-rates-archive",
    datasets: [
      {
        id: "funding_1h",
        label: "Funding Rates (1h)",
        jsonPath: "data/funding_1h.json",
        csvPath: "data/funding_1h.csv",
        itemsKey: "rates",
        columns: ["symbol", "exchange", "funding_rate", "annualized_rate", "mark_price", "open_interest", "timestamp"]
      },
      {
        id: "funding_1d",
        label: "Funding Rates (1d)",
        jsonPath: "data/funding_1d.json",
        csvPath: "data/funding_1d.csv",
        itemsKey: "rates",
        columns: ["symbol", "exchange", "funding_rate", "annualized_rate", "mark_price", "open_interest", "timestamp"]
      },
      {
        id: "market",
        label: "Market Overview",
        jsonPath: "data/market.json",
        csvPath: "data/market.csv",
        itemsKey: "markets",
        columns: null
      }
    ]
  },
  {
    slug: "defi-tvl-growth-archive",
    name: "DeFi TVL & Growth Archive",
    cadence: "Daily (24h)",
    commitPolicy: "Threshold-based daily update",
    summary:
      "Total Value Locked (TVL), 1-day and 7-day capital netflows, and growth rankings across 12 blockchain networks and the top 100 DeFi protocols.",
    architecture: [
      "Zero-dependency CLI & automated daily pipeline powered by DefiLlama public endpoints.",
      "Separates chain-level liquidity metrics from protocol-level TVL rankings.",
      "Filters noise via material TVL change thresholds before committing."
    ],
    sources: "DefiLlama public chains & protocols endpoints.",
    cliCommand: "pip install defi-tvl-growth-archive",
    datasets: [
      {
        id: "chains",
        label: "Blockchain Chains",
        jsonPath: "data/chains.json",
        csvPath: "data/chains.csv",
        itemsKey: "chains",
        columns: ["name", "tvl", "change_1d", "change_7d", "tokenSymbol"]
      },
      {
        id: "protocols",
        label: "Top 100 Protocols",
        jsonPath: "data/protocols.json",
        csvPath: "data/protocols.csv",
        itemsKey: "protocols",
        columns: ["name", "category", "chain", "tvl", "change_1d", "change_7d"]
      }
    ]
  }
];

const payloadCache = new Map();

const state = {
  slug: "",
  subTab: "data", // "data" | "overview" | "integration"
  datasetIdx: 0,
  query: "",
  sortKey: null,
  sortAsc: true,
  rows: [],
  columns: [],
  updatedAt: "—"
};

function rawFileUrl(slug, path) {
  return `https://raw.githubusercontent.com/${GITHUB_USER}/${slug}/main/${path}`;
}

function githubRepoUrl(slug) {
  return `https://github.com/${GITHUB_USER}/${slug}`;
}

function showToast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
}

async function copyText(text, label = "Copied to clipboard") {
  try {
    await navigator.clipboard.writeText(text);
    showToast(label);
  } catch {
    showToast("Copy failed — please copy manually");
  }
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function extractRows(payload, preferredKey) {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === "object") {
    if (preferredKey && Array.isArray(payload[preferredKey])) {
      return payload[preferredKey];
    }
    for (const key of Object.keys(payload)) {
      if (Array.isArray(payload[key])) return payload[key];
    }
    return [payload];
  }
  return [];
}

async function loadJson(slug, path) {
  const key = `${slug}/${path}`;
  if (payloadCache.has(key)) return payloadCache.get(key);
  const url = `${rawFileUrl(slug, path)}?t=${Math.floor(Date.now() / 60000)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  payloadCache.set(key, data);
  return data;
}

function renderTopNav() {
  const nav = document.getElementById("top-nav");
  if (!nav) return;
  const links = [
    { slug: "", label: "Overview" },
    ...ARCHIVES.map((a) => ({ slug: a.slug, label: a.slug }))
  ];
  nav.innerHTML = links
    .map(
      (l) => `
      <a class="nav-pill ${state.slug === l.slug ? "active" : ""}" href="#/${l.slug}">
        ${escapeHtml(l.label)}
      </a>
    `
    )
    .join("");
}

function formatCellValue(col, val) {
  if (val === null || val === undefined || val === "") return "—";
  if (typeof val === "boolean") {
    return val
      ? `<span class="dot dot-ok"></span>true`
      : `<span class="dot dot-err"></span>false`;
  }
  if (col === "status") {
    const lower = String(val).toLowerCase();
    const cls =
      lower === "operational" || lower === "resolved"
        ? "dot-ok"
        : lower.includes("degraded") || lower.includes("minor") || lower.includes("investigating")
        ? "dot-warn"
        : "dot-err";
    return `<span class="dot ${cls}"></span>${escapeHtml(val)}`;
  }
  if (typeof val === "number") {
    if (col.includes("price")) return `$${val.toLocaleString("en-US", { maximumFractionDigits: 4 })}`;
    if (col === "tvl") return `$${Math.round(val).toLocaleString("en-US")}`;
    if (col.includes("change_")) {
      const sign = val > 0 ? "+" : "";
      return `${sign}${val.toFixed(2)}%`;
    }
    return Number.isInteger(val)
      ? val.toLocaleString("en-US")
      : val.toLocaleString("en-US", { maximumFractionDigits: 6 });
  }
  if (Array.isArray(val)) return escapeHtml(val.join(", ") || "—");
  if (typeof val === "object") return escapeHtml(JSON.stringify(val));
  return escapeHtml(val);
}

async function renderHomeView() {
  const app = document.getElementById("app");
  app.innerHTML = `
    <section class="hero">
      <div class="hero-eyebrow">LIVE TELEMETRY &amp; OPEN DATASETS</div>
      <h1>ByteArch Open Data Archives</h1>
      <p>
        Automated, zero-dependency JSON &amp; CSV data pipelines tracking AI API health,
        LLM token pricing, perpetual crypto funding rates, and DeFi liquidity flows.
      </p>
    </section>

    <section class="kpi-grid" id="home-kpis">
      <div class="kpi-card">
        <div class="kpi-label">Active Archives</div>
        <div class="kpi-value">${ARCHIVES.length}</div>
        <div class="kpi-foot">Public GitHub repositories</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Total Tracked Records</div>
        <div class="kpi-value" id="kpi-total-records">Loading...</div>
        <div class="kpi-foot">Across primary JSON feeds</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">AI Provider Health</div>
        <div class="kpi-value" id="kpi-ai-health">Checking...</div>
        <div class="kpi-foot">Operational vs total endpoints</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Delivery Format</div>
        <div class="kpi-value">JSON / CSV</div>
        <div class="kpi-foot">Direct raw.githubusercontent.com</div>
      </div>
    </section>

    <section class="repo-grid">
      ${ARCHIVES.map(
        (repo) => `
        <article class="repo-card" id="card-${repo.slug}">
          <div>
            <div class="repo-card-head">
              <div class="repo-slug">${escapeHtml(repo.slug)}</div>
              <span class="badge">${escapeHtml(repo.cadence)}</span>
            </div>
            <p class="repo-summary">${escapeHtml(repo.summary)}</p>
          </div>
          <div>
            <div class="repo-stats">
              <div>
                <span>Primary Feed</span>
                <strong>${escapeHtml(repo.datasets[0].jsonPath)}</strong>
              </div>
              <div>
                <span>Records / Updated</span>
                <strong id="stat-${repo.slug}">Loading...</strong>
              </div>
            </div>
            <div class="card-actions">
              <a class="btn btn-primary" style="flex:1;" href="#/${repo.slug}">Open Archive</a>
              <a class="btn" href="${githubRepoUrl(repo.slug)}" target="_blank" rel="noopener">Repo</a>
            </div>
          </div>
        </article>
      `
      ).join("")}
    </section>
  `;

  let totalRecords = 0;
  await Promise.all(
    ARCHIVES.map(async (repo) => {
      const ds = repo.datasets[0];
      const statEl = document.getElementById(`stat-${repo.slug}`);
      try {
        const payload = await loadJson(repo.slug, ds.jsonPath);
        const rows = extractRows(payload, ds.itemsKey);
        totalRecords += rows.length;
        const ts = (payload.updated_at || payload.checked_at || payload.timestamp || "").slice(0, 10);
        if (statEl) statEl.textContent = `${rows.length} rows · ${ts || "live"}`;

        if (repo.slug === "ai-provider-status-latency") {
          const okCount = rows.filter((r) => r.status === "operational").length;
          const healthEl = document.getElementById("kpi-ai-health");
          if (healthEl) healthEl.textContent = `${okCount} / ${rows.length} OK`;
        }
      } catch {
        if (statEl) statEl.textContent = "Pending sync";
      }
    })
  );

  const totalEl = document.getElementById("kpi-total-records");
  if (totalEl) totalEl.textContent = totalRecords.toLocaleString("en-US");
}

async function renderArchiveView(repo) {
  const app = document.getElementById("app");
  const activeDs = repo.datasets[state.datasetIdx] || repo.datasets[0];
  const rawJson = rawFileUrl(repo.slug, activeDs.jsonPath);
  const rawCsv = rawFileUrl(repo.slug, activeDs.csvPath);

  app.innerHTML = `
    <section class="detail-banner">
      <a class="breadcrumb" href="#/">← Back to all archives</a>
      <div class="detail-top">
        <div>
          <h1>${escapeHtml(repo.slug)}</h1>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn" onclick="copyText('${rawJson}', 'Raw JSON URL copied')">Copy JSON URL</button>
          <a class="btn" href="${rawJson}" target="_blank" rel="noopener">Raw JSON</a>
          <a class="btn" href="${rawCsv}" target="_blank" rel="noopener">Raw CSV</a>
          <a class="btn btn-primary" href="${githubRepoUrl(repo.slug)}" target="_blank" rel="noopener">GitHub Repo</a>
        </div>
      </div>
      <p class="detail-lead">${escapeHtml(repo.summary)}</p>
      <div class="spec-grid">
        <div class="spec-item">
          <div class="k">Sync Cadence</div>
          <div class="v">${escapeHtml(repo.cadence)}</div>
        </div>
        <div class="spec-item">
          <div class="k">Commit Strategy</div>
          <div class="v">${escapeHtml(repo.commitPolicy)}</div>
        </div>
        <div class="spec-item">
          <div class="k">Data Sources</div>
          <div class="v">${escapeHtml(repo.sources)}</div>
        </div>
        <div class="spec-item">
          <div class="k">CLI Package</div>
          <div class="v"><code>${escapeHtml(repo.cliCommand)}</code></div>
        </div>
      </div>
    </section>

    <div class="view-tabs">
      <button class="nav-pill ${state.subTab === "data" ? "active" : ""}" onclick="setSubTab('data')">
        Live Dataset
      </button>
      <button class="nav-pill ${state.subTab === "overview" ? "active" : ""}" onclick="setSubTab('overview')">
        Overview &amp; Architecture
      </button>
      <button class="nav-pill ${state.subTab === "integration" ? "active" : ""}" onclick="setSubTab('integration')">
        Quick Integration
      </button>
    </div>

    <div id="subtab-content"></div>
  `;

  if (state.subTab === "overview") {
    renderOverviewSubTab(repo);
    return;
  }
  if (state.subTab === "integration") {
    renderIntegrationSubTab(repo, activeDs);
    return;
  }
  await renderDataSubTab(repo, activeDs);
}

function renderOverviewSubTab(repo) {
  const container = document.getElementById("subtab-content");
  container.innerHTML = `
    <div class="panel-box">
      <h3>Architecture &amp; Pipeline Design</h3>
      <ul>
        ${repo.architecture.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
      </ul>
    </div>
    <div class="panel-box">
      <h3>Available Output Files</h3>
      <ul>
        ${repo.datasets
          .map(
            (ds) => `
          <li>
            <strong>${escapeHtml(ds.label)}:</strong>
            <code>${escapeHtml(ds.jsonPath)}</code> · <code>${escapeHtml(ds.csvPath)}</code>
          </li>
        `
          )
          .join("")}
      </ul>
    </div>
  `;
}

function renderIntegrationSubTab(repo, activeDs) {
  const rawJson = rawFileUrl(repo.slug, activeDs.jsonPath);
  const pySnippet = `import json, urllib.request\n\nurl = "${rawJson}"\nwith urllib.request.urlopen(url, timeout=15) as resp:\n    payload = json.loads(resp.read().decode("utf-8"))\nprint("Updated at:", payload.get("updated_at"))\nprint("Items:", len(payload.get("${activeDs.itemsKey}", [])))`;
  const curlSnippet = `curl -sL "${rawJson}" | jq '.'`;

  const container = document.getElementById("subtab-content");
  container.innerHTML = `
    <div class="panel-box">
      <div class="code-header">
        <span>Python 3.11+ (Zero Dependencies)</span>
        <button class="btn btn-sm" onclick='copyText(${JSON.stringify(pySnippet)}, "Python snippet copied")'>Copy</button>
      </div>
      <pre class="code-block">${escapeHtml(pySnippet)}</pre>
    </div>

    <div class="panel-box">
      <div class="code-header">
        <span>cURL</span>
        <button class="btn btn-sm" onclick='copyText(${JSON.stringify(curlSnippet)}, "cURL command copied")'>Copy</button>
      </div>
      <pre class="code-block">${escapeHtml(curlSnippet)}</pre>
    </div>
  `;
}

async function renderDataSubTab(repo, activeDs) {
  const container = document.getElementById("subtab-content");
  container.innerHTML = `
    <div class="toolbar">
      <div class="dataset-tabs">
        ${repo.datasets
          .map(
            (ds, idx) => `
          <button class="nav-pill ${idx === state.datasetIdx ? "active" : ""}" onclick="setDataset(${idx})">
            ${escapeHtml(ds.label)}
          </button>
        `
          )
          .join("")}
      </div>
      <div class="toolbar-right">
        <input
          class="search-box"
          type="search"
          placeholder="Search records..."
          value="${escapeHtml(state.query)}"
          oninput="setQuery(this.value)"
        />
      </div>
    </div>

    <div class="table-meta" id="table-meta">Loading dataset...</div>
    <div class="table-container" id="table-wrap">
      <div class="empty-box">Fetching ${escapeHtml(activeDs.jsonPath)}...</div>
    </div>
  `;

  try {
    const payload = await loadJson(repo.slug, activeDs.jsonPath);
    const rows = extractRows(payload, activeDs.itemsKey);
    state.rows = rows;
    state.updatedAt = payload.updated_at || payload.checked_at || payload.timestamp || "N/A";
    state.columns =
      activeDs.columns && activeDs.columns.length
        ? activeDs.columns.filter((c) => rows.some((r) => r && c in r))
        : rows[0]
        ? Object.keys(rows[0])
        : [];
    renderDataTable();
  } catch (err) {
    document.getElementById("table-meta").textContent = "Dataset unavailable";
    document.getElementById("table-wrap").innerHTML = `
      <div class="empty-box">
        Could not fetch <strong>${escapeHtml(activeDs.jsonPath)}</strong> (${escapeHtml(err.message)}).<br/>
        Ensure the repository is public and the file has been pushed to <code>main</code>.
      </div>
    `;
  }
}

function renderDataTable() {
  const metaEl = document.getElementById("table-meta");
  const wrapEl = document.getElementById("table-wrap");
  if (!metaEl || !wrapEl) return;

  const q = state.query.trim().toLowerCase();
  let filtered = q
    ? state.rows.filter((row) => JSON.stringify(row).toLowerCase().includes(q))
    : [...state.rows];

  if (state.sortKey) {
    const key = state.sortKey;
    const dir = state.sortAsc ? 1 : -1;
    filtered.sort((a, b) => {
      const va = a?.[key];
      const vb = b?.[key];
      if (va === vb) return 0;
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      if (typeof va === "number" && typeof vb === "number") return (va - vb) * dir;
      return String(va).localeCompare(String(vb)) * dir;
    });
  }

  metaEl.innerHTML = `
    <span>Last updated: <strong>${escapeHtml(state.updatedAt)}</strong></span>
    <span>Showing ${filtered.length} of ${state.rows.length} records (click column headers to sort)</span>
  `;

  if (!filtered.length || !state.columns.length) {
    wrapEl.innerHTML = `<div class="empty-box">No matching records found.</div>`;
    return;
  }

  wrapEl.innerHTML = `
    <table>
      <thead>
        <tr>
          ${state.columns
            .map((col) => {
              const arrow = state.sortKey === col ? (state.sortAsc ? " ▲" : " ▼") : "";
              return `<th onclick="toggleSort('${escapeHtml(col)}')">${escapeHtml(col)}${arrow}</th>`;
            })
            .join("")}
        </tr>
      </thead>
      <tbody>
        ${filtered
          .slice(0, 250)
          .map(
            (row) => `
          <tr>
            ${state.columns.map((col) => `<td>${formatCellValue(col, row[col])}</td>`).join("")}
          </tr>
        `
          )
          .join("")}
      </tbody>
    </table>
  `;
}

function setSubTab(tab) {
  state.subTab = tab;
  const repo = ARCHIVES.find((a) => a.slug === state.slug);
  if (repo) renderArchiveView(repo);
}

function setDataset(idx) {
  state.datasetIdx = idx;
  state.query = "";
  state.sortKey = null;
  const repo = ARCHIVES.find((a) => a.slug === state.slug);
  if (repo) renderArchiveView(repo);
}

function setQuery(val) {
  state.query = val;
  renderDataTable();
}

function toggleSort(col) {
  if (state.sortKey === col) {
    state.sortAsc = !state.sortAsc;
  } else {
    state.sortKey = col;
    state.sortAsc = true;
  }
  renderDataTable();
}

function handleRoute() {
  const slug = window.location.hash.replace(/^#\/?/, "").split("?")[0].trim();
  const repo = ARCHIVES.find((a) => a.slug === slug);
  state.slug = repo ? repo.slug : "";
  state.subTab = "data";
  state.datasetIdx = 0;
  state.query = "";
  state.sortKey = null;

  renderTopNav();
  if (repo) {
    renderArchiveView(repo);
  } else {
    renderHomeView();
  }
}

window.addEventListener("hashchange", handleRoute);
handleRoute();
