/* ==========================================================================
   ByteArch — Open Data Observatory
   Zero-dependency static portal for @bolgac open data archives
   ========================================================================== */

"use strict";

const GITHUB_USER = "bolgac";

/* --------------------------------------------------------------------------
   Repository registry
   -------------------------------------------------------------------------- */

const REPOS = [
  {
    slug: "ai-provider-status-latency",
    title: "AI Provider Status & Latency",
    eyebrow: "Infrastructure Health",
    accent: "mint",
    cadence: "Every 1h",
    rule: "Diff-only updates",
    sources: "Statuspage v2 JSON · Google Cloud incidents · RSS feeds · reachability probes",
    description:
      "Live health status, active incidents, and measured API endpoint latency across 8 major AI/LLM providers — normalized into a single schema.",
    jsonPath: "data/status.json",
    csvPath: "data/status.csv",
    incidentsPath: "data/incidents.json",
    providerCount: 8,
  },
  {
    slug: "ai-llm-pricing-tracker",
    title: "AI LLM Pricing Tracker",
    eyebrow: "LLM Economics",
    accent: "sky",
    cadence: "Every 12h",
    rule: "Diff-only updates",
    sources: "OpenRouter public catalog & provider pricing metadata",
    description:
      "Normalized per-1M-token input, output, and cached-input API pricing across LLM providers, with context window and output limits.",
    jsonPath: "data/models.json",
    csvPath: "data/models.csv",
  },
  {
    slug: "crypto-funding-rates-archive",
    title: "Crypto Funding Rates Archive",
    eyebrow: "Derivatives & Market Structure",
    accent: "amber",
    cadence: "Every 4h",
    rule: "Scheduled snapshot",
    sources: "Binance Futures · Bybit v5 · CoinGecko · Alternative.me",
    description:
      "Hourly and daily perpetual funding rates, open interest, mark prices, 24h volume, Fear & Greed, and BTC dominance across 13 assets from Binance and Bybit in parallel.",
    jsonPath: "data/market.json",
    csvPath: "data/market.csv",
  },
  {
    slug: "defi-tvl-growth-archive",
    title: "DeFi TVL & Growth Archive",
    eyebrow: "On-chain Liquidity",
    accent: "violet",
    cadence: "Daily",
    rule: "Threshold update",
    sources: "DefiLlama public endpoints",
    description:
      "Total value locked and 1d/7d growth metrics across chains and the top 100 DeFi protocols, with category-level breakdowns.",
    jsonPath: "data/chains.json",
    csvPath: "data/chains.csv",
    extraPaths: {
      protocols: "data/protocols.json",
      summary: "data/summary.json",
    },
  },
];

/* --------------------------------------------------------------------------
   State & cache
   -------------------------------------------------------------------------- */

const cache = new Map();
const state = {
  route: "",
  repo: null,
  data: null,
  table: {
    query: "",
    sortKey: null,
    sortAsc: true,
    filter: null, // generic filter value (e.g. provider)
  },
  subview: null, // repo-specific sub-tab
  granularity: "1h", // crypto
};

/* --------------------------------------------------------------------------
   Utilities
   -------------------------------------------------------------------------- */

function esc(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function toNum(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const cleaned = v.replace(/[$,%\s,]/g, "");
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function fmtInt(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return Math.round(n).toLocaleString("en-US");
}

function fmtNum(n, digits = 2) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return n.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function fmtUsd(n, digits = 2) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return "$" + n.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function fmtCompactUsd(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  let out;
  if (abs >= 1e12) out = (n / 1e12).toFixed(2) + "T";
  else if (abs >= 1e9) out = (n / 1e9).toFixed(2) + "B";
  else if (abs >= 1e6) out = (n / 1e6).toFixed(2) + "M";
  else if (abs >= 1e3) out = (n / 1e3).toFixed(1) + "K";
  else out = n.toFixed(2);
  return "$" + out;
}

function fmtPct(n, digits = 2, signed = false) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const sign = signed && n > 0 ? "+" : "";
  return `${sign}${n.toFixed(digits)}%`;
}

function fmtPrice(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  if (n >= 100) return "$" + n.toFixed(2);
  if (n >= 1) return "$" + n.toFixed(4);
  return "$" + n.toFixed(6);
}

function relativeTime(iso) {
  if (!iso) return "—";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return iso;
  const diff = Math.max(0, Date.now() - t);
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

function rawUrl(slug, path) {
  return `https://raw.githubusercontent.com/${GITHUB_USER}/${slug}/main/${path}`;
}

function ghUrl(slug) {
  return `https://github.com/${GITHUB_USER}/${slug}`;
}

function debounce(fn, ms = 180) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

function toast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(window.__toastT);
  window.__toastT = setTimeout(() => el.classList.remove("show"), 2200);
}

function copyText(text, label = "Copied") {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => toast(label)).catch(() => toast("Copy failed"));
  } else {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); toast(label); } catch { toast("Copy failed"); }
    ta.remove();
  }
}

async function fetchJson(slug, path) {
  const key = `${slug}/${path}`;
  if (cache.has(key)) return cache.get(key);
  const res = await fetch(`${rawUrl(slug, path)}?t=${Math.floor(Date.now() / 60000)}`);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
  const data = await res.json();
  cache.set(key, data);
  return data;
}

/* --------------------------------------------------------------------------
   Drawer
   -------------------------------------------------------------------------- */

function openDrawer(title, html) {
  const d = document.getElementById("drawer");
  const bd = document.getElementById("drawer-backdrop");
  document.getElementById("drawer-title").textContent = title;
  document.getElementById("drawer-body").innerHTML = html;
  d.classList.add("open");
  d.setAttribute("aria-hidden", "false");
  bd.hidden = false;
}

function closeDrawer() {
  const d = document.getElementById("drawer");
  const bd = document.getElementById("drawer-backdrop");
  d.classList.remove("open");
  d.setAttribute("aria-hidden", "true");
  bd.hidden = true;
}

function renderKvList(obj) {
  const rows = Object.entries(obj)
    .map(([k, v]) => {
      const display = v === null || v === undefined ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v);
      return `<div class="kv-row"><span class="kv-k">${esc(k)}</span><span class="kv-v">${esc(display)}</span></div>`;
    })
    .join("");
  return `<div class="kv-list">${rows}</div>`;
}

/* --------------------------------------------------------------------------
   Navigation
   -------------------------------------------------------------------------- */

function renderNav() {
  const nav = document.getElementById("top-nav");
  const active = state.route;
  const items = [
    { href: "#/", label: "Overview", slug: "" },
    ...REPOS.map((r) => ({ href: `#/${r.slug}`, label: r.title, slug: r.slug })),
  ];
  nav.innerHTML = items
    .map((i) => `<a class="nav-link ${active === i.slug ? "active" : ""}" href="${i.href}">${esc(i.label)}</a>`)
    .join("");
}

/* --------------------------------------------------------------------------
   Overview page
   -------------------------------------------------------------------------- */

async function renderOverview() {
  const app = document.getElementById("app");
  app.innerHTML = `
    <section class="hero">
      <div class="hero-grid">
        <div>
          <div class="hero-kicker">Automated Open Data</div>
          <h1>Live infrastructure &amp; market data, <em>normalized and versioned</em>.</h1>
          <p>Four independent archives — AI provider health, LLM pricing, crypto funding rates, and DeFi liquidity — refreshed on schedule and published as raw JSON &amp; CSV you can fetch from anywhere.</p>
        </div>
        <div class="hero-side" id="hero-side">
          <div class="hero-stat"><div class="k">Archives</div><div class="v">${REPOS.length}</div><div class="s">Independent pipelines</div></div>
          <div class="hero-stat"><div class="k">AI Providers</div><div class="v" id="hs-ai">…</div><div class="s">operational / total</div></div>
          <div class="hero-stat"><div class="k">LLM Models</div><div class="v" id="hs-models">…</div><div class="s">priced per 1M tokens</div></div>
          <div class="hero-stat"><div class="k">DeFi TVL</div><div class="v" id="hs-tvl">…</div><div class="s">across tracked chains</div></div>
        </div>
      </div>
    </section>

    <section class="repo-grid" id="repo-grid">
      ${REPOS.map((r) => `
        <article class="repo-card" data-accent="${r.accent}">
          <div class="repo-card-head">
            <div>
              <div class="repo-eyebrow">${esc(r.eyebrow)}</div>
              <h2>${esc(r.title)}</h2>
              <p class="repo-desc">${esc(r.description)}</p>
            </div>
            <span class="tag">${esc(r.cadence)}</span>
          </div>
          <div class="repo-preview" id="preview-${r.slug}">
            <div class="empty-state" style="padding:18px">Loading preview…</div>
          </div>
          <div class="repo-card-foot">
            <span class="repo-updated" id="updated-${r.slug}">…</span>
            <a class="btn btn-primary btn-sm" href="#/${r.slug}">Explore archive →</a>
          </div>
        </article>
      `).join("")}
    </section>

    <section class="panel" style="margin-top:22px">
      <div class="panel-head">
        <div>
          <div class="panel-title">Raw Data Endpoints</div>
          <div class="panel-sub">Fetch any feed directly — no keys, no auth, no rate limits from our side</div>
        </div>
      </div>
      <div class="table-card" style="max-height:none">
        <table class="data-table">
          <thead>
            <tr><th>Archive</th><th>Dataset</th><th>Format</th><th>Endpoint</th><th></th></tr>
          </thead>
          <tbody>
            ${REPOS.flatMap((r) => {
              const rows = [
                { ds: r.jsonPath.split("/").pop(), fmt: "JSON", url: rawUrl(r.slug, r.jsonPath) },
                { ds: r.csvPath.split("/").pop(), fmt: "CSV", url: rawUrl(r.slug, r.csvPath) },
              ];
              if (r.incidentsPath) {
                rows.push({ ds: r.incidentsPath.split("/").pop(), fmt: "JSON", url: rawUrl(r.slug, r.incidentsPath) });
              }
              if (r.extraPaths) {
                Object.values(r.extraPaths).forEach((p) => {
                  rows.push({ ds: p.split("/").pop(), fmt: "JSON", url: rawUrl(r.slug, p) });
                });
              }
              return rows.map((row) => `
                <tr onclick="copyText('${esc(row.url)}', 'URL copied')">
                  <td style="color:var(--text);font-weight:500">${esc(r.title)}</td>
                  <td><code style="font-family:var(--mono);font-size:0.75rem">${esc(row.ds)}</code></td>
                  <td><span class="pill ${row.fmt === "JSON" ? "pill-accent" : "pill-mint"}">${row.fmt}</span></td>
                  <td style="font-family:var(--mono);font-size:0.72rem;color:var(--muted);max-width:420px;overflow:hidden;text-overflow:ellipsis">${esc(row.url)}</td>
                  <td><span class="pill pill-muted">copy</span></td>
                </tr>
              `).join("");
            }).join("")}
          </tbody>
        </table>
      </div>
    </section>
  `;

  // Load previews in parallel
  await Promise.all(REPOS.map(async (r) => {
    const previewEl = document.getElementById(`preview-${r.slug}`);
    const updatedEl = document.getElementById(`updated-${r.slug}`);
    try {
      const data = await loadRepoData(r);
      state[`__cache_${r.slug}`] = data;
      if (previewEl) previewEl.innerHTML = renderRepoPreview(r, data);
      if (updatedEl) updatedEl.textContent = `Updated ${relativeTime(data.updatedAt)}`;
      updateHeroStats(r, data);
    } catch (err) {
      if (previewEl) previewEl.innerHTML = `<div class="empty-state" style="padding:16px">Preview unavailable (${esc(err.message)})</div>`;
      if (updatedEl) updatedEl.textContent = "Unavailable";
    }
  }));
}

function updateHeroStats(repo, data) {
  if (repo.slug === "ai-provider-status-latency") {
    const el = document.getElementById("hs-ai");
    if (el) {
      const ok = data.providers.filter((p) => String(p.status).toLowerCase() === "operational").length;
      el.textContent = `${ok}/${data.providers.length}`;
    }
  }
  if (repo.slug === "ai-llm-pricing-tracker") {
    const el = document.getElementById("hs-models");
    if (el) el.textContent = fmtInt(data.models.length);
  }
  if (repo.slug === "defi-tvl-growth-archive") {
    const el = document.getElementById("hs-tvl");
    if (el) {
      const total = data.chains.reduce((s, c) => s + (toNum(c.tvl_usd) || 0), 0);
      el.textContent = fmtCompactUsd(total);
    }
  }
}

/* --------------------------------------------------------------------------
   Repo data loaders (normalize into consistent shape)
   -------------------------------------------------------------------------- */

async function loadRepoData(repo) {
  if (repo.slug === "ai-provider-status-latency") {
    const [status, incidents] = await Promise.all([
      fetchJson(repo.slug, repo.jsonPath),
      fetchJson(repo.slug, repo.incidentsPath),
    ]);
    return {
      updatedAt: status.updated_at || status.checked_at,
      providers: status.providers || [],
      incidents: incidents.incidents || [],
    };
  }

  if (repo.slug === "ai-llm-pricing-tracker") {
    const payload = await fetchJson(repo.slug, repo.jsonPath);
    return {
      updatedAt: payload.updated_at,
      models: payload.models || [],
    };
  }

  if (repo.slug === "crypto-funding-rates-archive") {
    const payload = await fetchJson(repo.slug, repo.jsonPath);
    const records = (payload.records || []).map((r) => ({
      ...r,
      exchange_primary: String(r.exchange || "").split("+")[0] || "—",
    }));
    return {
      updatedAt: payload.generated_at,
      records,
    };
  }

  if (repo.slug === "defi-tvl-growth-archive") {
    const [chains, protocols, summary] = await Promise.all([
      fetchJson(repo.slug, repo.jsonPath),
      fetchJson(repo.slug, repo.extraPaths.protocols),
      fetchJson(repo.slug, repo.extraPaths.summary),
    ]);
    return {
      updatedAt: (chains.chains && chains.chains[0] && chains.chains[0].updated_at) || new Date().toISOString(),
      chains: chains.chains || [],
      protocols: protocols.protocols || [],
      categories: summary.category_breakdown || [],
    };
  }

  throw new Error("Unknown repository");
}

/* --------------------------------------------------------------------------
   Overview mini previews
   -------------------------------------------------------------------------- */

function renderRepoPreview(repo, data) {
  if (repo.slug === "ai-provider-status-latency") {
    const top = [...data.providers]
      .sort((a, b) => (toNum(b.latency_ms) || 0) - (toNum(a.latency_ms) || 0))
      .slice(0, 4);
    const maxLat = Math.max(...top.map((p) => toNum(p.latency_ms) || 1), 1);
    return top.map((p) => {
      const lat = toNum(p.latency_ms) || 0;
      const dot = statusDotClass(p.status);
      return `
        <div class="mini-status-row">
          <span class="status-dot ${dot}"></span>
          <span class="name">${esc(p.name)}</span>
          <span class="bar"><div style="width:${Math.max(4, Math.round((lat / maxLat) * 100))}%"></div></span>
          <span class="val">${lat.toFixed(0)}ms</span>
        </div>
      `;
    }).join("");
  }

  if (repo.slug === "ai-llm-pricing-tracker") {
    const cheapest = [...data.models]
      .filter((m) => toNum(m.input_price_per_1m) !== null)
      .sort((a, b) => toNum(a.input_price_per_1m) - toNum(b.input_price_per_1m))
      .slice(0, 3);
    return cheapest.map((m) => `
      <div class="mini-model-row">
        <span class="m">${esc(m.provider)} / ${esc(m.model)}</span>
        <span class="p">${fmtPrice(toNum(m.input_price_per_1m))}</span>
      </div>
    `).join("");
  }

  if (repo.slug === "crypto-funding-rates-archive") {
    const sample = data.records.find((r) => r.granularity === "1h") || data.records[0] || {};
    const fg = toNum(sample.fear_greed_index);
    const dom = toNum(sample.btc_dominance);
    const btc = data.records.find((r) => r.symbol === "BTCUSDT" && r.exchange_primary === "binance" && r.granularity === "1h");
    const fr = btc ? toNum(btc.funding_rate_8h_pct) : null;
    return `
      <div class="mini-stat-pair">
        <div>
          <div class="mini-label">Fear &amp; Greed</div>
          <div class="mini-big">${fg !== null ? fg : "—"}</div>
        </div>
        <div>
          <div class="mini-label">BTC Dominance</div>
          <div class="mini-big">${dom !== null ? dom.toFixed(1) + "%" : "—"}</div>
        </div>
        <div>
          <div class="mini-label">BTC 8h Funding</div>
          <div class="mini-big" style="color:${(fr || 0) >= 0 ? "var(--emerald)" : "var(--rose)"}">${fr !== null ? (fr > 0 ? "+" : "") + fr.toFixed(4) + "%" : "—"}</div>
        </div>
      </div>
    `;
  }

  if (repo.slug === "defi-tvl-growth-archive") {
    const top = [...data.chains]
      .filter((c) => toNum(c.tvl_usd) !== null)
      .sort((a, b) => toNum(b.tvl_usd) - toNum(a.tvl_usd))
      .slice(0, 3);
    const maxTvl = Math.max(...top.map((c) => toNum(c.tvl_usd)), 1);
    return top.map((c) => {
      const tvl = toNum(c.tvl_usd);
      const chg = toNum(c.change_1d_pct);
      return `
        <div class="mini-status-row">
          <span class="name">${esc(c.name)}</span>
          <span class="bar"><div style="width:${Math.max(4, Math.round((tvl / maxTvl) * 100))}%;background:linear-gradient(90deg,rgba(167,139,250,0.35),var(--violet))"></div></span>
          <span class="val">${fmtCompactUsd(tvl)}</span>
          <span class="chg ${(chg || 0) >= 0 ? "pos" : "neg"}" style="margin-left:6px">${chg !== null ? (chg > 0 ? "+" : "") + chg.toFixed(1) + "%" : "—"}</span>
        </div>
      `;
    }).join("");
  }

  return "";
}

/* --------------------------------------------------------------------------
   Status helper
   -------------------------------------------------------------------------- */

function statusDotClass(status) {
  const s = String(status || "").toLowerCase();
  if (s === "operational") return "ok";
  if (s === "degraded_performance" || s === "maintenance") return "warn";
  if (s === "unknown") return "muted";
  return "err";
}

function statusPillClass(status) {
  const s = String(status || "").toLowerCase();
  if (s === "operational") return "pill-ok";
  if (s === "degraded_performance" || s === "maintenance") return "pill-warn";
  if (s === "unknown") return "pill-muted";
  return "pill-err";
}

/* --------------------------------------------------------------------------
   Repo view shell
   -------------------------------------------------------------------------- */

async function renderRepo(slug) {
  const repo = REPOS.find((r) => r.slug === slug);
  if (!repo) { window.location.hash = "#/"; return; }

  const app = document.getElementById("app");
  app.innerHTML = `
    <div class="detail-head" data-accent="${repo.accent}">
      <a class="back-link" href="#/">← All archives</a>
      <div class="detail-title-row">
        <div>
          <div class="repo-eyebrow" style="color:var(--accent)">${esc(repo.eyebrow)}</div>
          <h1>${esc(repo.title)}</h1>
          <div class="detail-slug">${esc(repo.slug)}</div>
        </div>
        <div class="detail-actions">
          <button class="btn btn-sm" id="btn-copy-json">Copy JSON URL</button>
          <a class="btn btn-sm" href="${rawUrl(repo.slug, repo.jsonPath)}" target="_blank" rel="noopener">Raw JSON</a>
          <a class="btn btn-sm" href="${rawUrl(repo.slug, repo.csvPath)}" target="_blank" rel="noopener">Raw CSV</a>
          <a class="btn btn-primary btn-sm" href="${ghUrl(repo.slug)}" target="_blank" rel="noopener">GitHub</a>
        </div>
      </div>
      <p class="detail-desc">${esc(repo.description)}</p>
      <div class="detail-meta">
        <div class="detail-meta-item"><span class="k">Cadence</span><span class="v">${esc(repo.cadence)}</span></div>
        <div class="detail-meta-item"><span class="k">Commit rule</span><span class="v">${esc(repo.rule)}</span></div>
        <div class="detail-meta-item"><span class="k">Sources</span><span class="v">${esc(repo.sources)}</span></div>
        <div class="detail-meta-item"><span class="k">Last update</span><span class="v" id="repo-updated">…</span></div>
      </div>
    </div>
    <div id="repo-body">
      <div class="boot"><div class="boot-spinner"></div><p>Loading ${esc(repo.title)} dataset…</p></div>
    </div>
  `;

  document.getElementById("btn-copy-json").addEventListener("click", () => {
    copyText(rawUrl(repo.slug, repo.jsonPath), "JSON URL copied");
  });

  try {
    const data = await loadRepoData(repo);
    state.data = data;
    const upd = document.getElementById("repo-updated");
    if (upd) upd.textContent = `${relativeTime(data.updatedAt)} · ${data.updatedAt || "—"}`;

    const body = document.getElementById("repo-body");
    body.innerHTML = renderRepoBody(repo, data);
    bindRepoEvents(repo, data);
  } catch (err) {
    document.getElementById("repo-body").innerHTML = `
      <div class="panel"><div class="empty-state">Failed to load dataset: ${esc(err.message)}</div></div>
    `;
  }
}

/* --------------------------------------------------------------------------
   Repo body renderers
   -------------------------------------------------------------------------- */

function renderRepoBody(repo, data) {
  if (repo.slug === "ai-provider-status-latency") return renderAiStatusBody(repo, data);
  if (repo.slug === "ai-llm-pricing-tracker") return renderPricingBody(repo, data);
  if (repo.slug === "crypto-funding-rates-archive") return renderCryptoBody(repo, data);
  if (repo.slug === "defi-tvl-growth-archive") return renderDefiBody(repo, data);
  return `<div class="panel"><div class="empty-state">Unsupported repository.</div></div>`;
}

/* --------------------------------------------------------------------------
   1) AI Provider Status & Latency
   -------------------------------------------------------------------------- */

function renderAiStatusBody(repo, data) {
  const providers = data.providers || [];
  const incidents = data.incidents || [];

  const operational = providers.filter((p) => String(p.status).toLowerCase() === "operational").length;
  const activeIncidents = incidents.filter((i) => String(i.status).toLowerCase() !== "resolved");
  const latencies = providers.map((p) => toNum(p.latency_ms)).filter((v) => v !== null);
  const avgLatency = latencies.length ? latencies.reduce((s, v) => s + v, 0) / latencies.length : null;
  const maxLatency = latencies.length ? Math.max(...latencies) : 1;
  const slowest = [...providers].filter((p) => toNum(p.latency_ms) !== null)
    .sort((a, b) => toNum(b.latency_ms) - toNum(a.latency_ms))[0];

  const sortedHealth = [...providers].sort((a, b) => {
    const sev = { operational: 0, maintenance: 1, degraded_performance: 2, partial_outage: 3, major_outage: 4, unknown: 5 };
    const sa = sev[String(a.status).toLowerCase()] ?? 5;
    const sb = sev[String(b.status).toLowerCase()] ?? 5;
    if (sa !== sb) return sa - sb;
    return (toNum(a.latency_ms) ?? 1e9) - (toNum(b.latency_ms) ?? 1e9);
  });

  const latencySorted = [...providers]
    .filter((p) => toNum(p.latency_ms) !== null)
    .sort((a, b) => toNum(a.latency_ms) - toNum(b.latency_ms));

  return `
    <div class="kpi-strip">
      <div class="kpi-card">
        <div class="k">Operational</div>
        <div class="v">${operational} / ${providers.length}</div>
        <div class="s">providers healthy</div>
      </div>
      <div class="kpi-card">
        <div class="k">Avg latency</div>
        <div class="v">${avgLatency !== null ? avgLatency.toFixed(0) + " ms" : "—"}</div>
        <div class="s">probe RTT</div>
      </div>
      <div class="kpi-card">
        <div class="k">Active incidents</div>
        <div class="v">${fmtInt(activeIncidents.length)}</div>
        <div class="s">unresolved across providers</div>
      </div>
      <div class="kpi-card">
        <div class="k">Slowest probe</div>
        <div class="v">${slowest ? fmtInt(toNum(slowest.latency_ms)) + " ms" : "—"}</div>
        <div class="s">${slowest ? esc(slowest.name) : "—"}</div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <div class="panel-title">Provider Health Board</div>
          <div class="panel-sub">Live status, latency, and active incident count per provider</div>
        </div>
      </div>
      <div class="health-grid">
        ${sortedHealth.map((p) => {
          const lat = toNum(p.latency_ms);
          const pct = lat !== null ? Math.max(4, Math.round((lat / maxLatency) * 100)) : 0;
          const inc = toNum(p.incident_count) || 0;
          return `
            <div class="health-tile" data-action="provider-detail" data-provider="${esc(p.provider)}">
              <div class="health-top">
                <div class="health-name">
                  <span class="status-dot ${statusDotClass(p.status)}"></span>
                  <span>${esc(p.name || p.provider)}</span>
                </div>
                <div class="health-latency">${lat !== null ? lat.toFixed(0) : "—"}<span>ms</span></div>
              </div>
              <div class="health-bar"><div style="width:${pct}%"></div></div>
              <div class="health-foot">
                <span class="health-status-text">${esc(p.status || "unknown")}</span>
                ${inc > 0 ? `<span class="health-incident-badge">${inc} incident${inc === 1 ? "" : "s"}</span>` : ""}
              </div>
            </div>
          `;
        }).join("")}
      </div>
    </div>

    <div class="two-col">
      <div class="panel">
        <div class="panel-head">
          <div>
            <div class="panel-title">Latency Ranking</div>
            <div class="panel-sub">Fastest → slowest probe</div>
          </div>
        </div>
        <div class="spectrum">
          ${latencySorted.map((p) => {
            const lat = toNum(p.latency_ms);
            const pct = Math.max(4, Math.round((lat / maxLatency) * 100));
            return `
              <div class="spectrum-row">
                <div class="spectrum-main">
                  <div class="spectrum-top">
                    <span class="spectrum-name">${esc(p.name)}</span>
                    <span class="spectrum-sub">${esc(p.status)}</span>
                  </div>
                  <div class="spectrum-track"><div style="width:${pct}%"></div></div>
                </div>
                <div class="spectrum-val">${lat.toFixed(2)} ms</div>
              </div>
            `;
          }).join("")}
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <div>
            <div class="panel-title">Incident Feed</div>
            <div class="panel-sub">Unresolved incidents · click any row for details</div>
          </div>
          <div class="panel-tools">
            <select class="select" id="incident-provider-filter">
              <option value="">All providers</option>
              ${[...new Set(incidents.map((i) => i.provider))].map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join("")}
            </select>
          </div>
        </div>
        <div class="table-card" style="max-height:340px" id="incident-feed-wrap">
          ${renderIncidentFeedRows(activeIncidents)}
        </div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <div class="panel-title">All Incidents</div>
          <div class="panel-sub">${fmtInt(incidents.length)} total records · searchable &amp; sortable</div>
        </div>
        <div class="panel-tools">
          <button class="btn btn-sm" id="btn-download-csv">Download CSV</button>
        </div>
      </div>
      <div class="toolbar">
        <div class="toolbar-left">
          <div class="search-box">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
            <input type="search" id="table-search" placeholder="Filter incidents…" />
          </div>
          <select class="select" id="table-status-filter">
            <option value="">All statuses</option>
            <option value="investigating">investigating</option>
            <option value="resolved">resolved</option>
          </select>
        </div>
        <div class="toolbar-meta" id="table-meta"></div>
      </div>
      <div class="table-card" id="main-table-wrap"></div>
    </div>
  `;
}

function renderIncidentFeedRows(incidents, providerFilter = "", query = "") {
  let list = incidents;
  if (providerFilter) list = list.filter((i) => i.provider === providerFilter);
  if (query) {
    const q = query.toLowerCase();
    list = list.filter((i) => JSON.stringify(i).toLowerCase().includes(q));
  }
  list = list.slice(0, 24);
  if (!list.length) return `<div class="empty-state">No active incidents.</div>`;
  return `
    <table class="data-table">
      <thead><tr><th>Provider</th><th>Impact</th><th>Title</th><th>Started</th></tr></thead>
      <tbody>
        ${list.map((i) => `
          <tr data-action="incident-detail" data-id="${esc(i.id)}">
            <td><span class="pill pill-accent">${esc(i.provider)}</span></td>
            <td><span class="pill ${i.impact === "critical" ? "pill-err" : i.impact === "major" ? "pill-err" : i.impact === "minor" ? "pill-warn" : "pill-muted"}">${esc(i.impact)}</span></td>
            <td style="max-width:260px;overflow:hidden;text-overflow:ellipsis">${esc(i.title)}</td>
            <td style="font-family:var(--mono);font-size:0.72rem;color:var(--muted)">${relativeTime(i.started_at)}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

/* --------------------------------------------------------------------------
   2) AI LLM Pricing Tracker
   -------------------------------------------------------------------------- */

function renderPricingBody(repo, data) {
  const models = data.models || [];
  const providers = [...new Set(models.map((m) => m.provider))].sort();

  const inputVals = models.map((m) => toNum(m.input_price_per_1m)).filter((v) => v !== null).sort((a, b) => a - b);
  const medianInput = inputVals.length ? inputVals[Math.floor(inputVals.length / 2)] : null;
  const cheapest = [...models].filter((m) => toNum(m.input_price_per_1m) !== null)
    .sort((a, b) => toNum(a.input_price_per_1m) - toNum(b.input_price_per_1m));

  const topCheap = cheapest.slice(0, 10);
  const maxPrice = Math.max(...topCheap.map((m) => toNum(m.input_price_per_1m)), 0.001);

  const byProvider = providers.map((p) => {
    const list = models.filter((m) => m.provider === p);
    const ins = list.map((m) => toNum(m.input_price_per_1m)).filter((v) => v !== null);
    const outs = list.map((m) => toNum(m.output_price_per_1m)).filter((v) => v !== null);
    const avgIn = ins.length ? ins.reduce((s, v) => s + v, 0) / ins.length : null;
    const avgOut = outs.length ? outs.reduce((s, v) => s + v, 0) / outs.length : null;
    return { provider: p, count: list.length, avgIn, avgOut };
  }).sort((a, b) => b.count - a.count);

  return `
    <div class="kpi-strip">
      <div class="kpi-card">
        <div class="k">Models tracked</div>
        <div class="v">${fmtInt(models.length)}</div>
        <div class="s">across ${providers.length} providers</div>
      </div>
      <div class="kpi-card">
        <div class="k">Cheapest input</div>
        <div class="v">${cheapest[0] ? fmtPrice(toNum(cheapest[0].input_price_per_1m)) : "—"}</div>
        <div class="s">${cheapest[0] ? esc(cheapest[0].provider + " / " + cheapest[0].model) : "—"}</div>
      </div>
      <div class="kpi-card">
        <div class="k">Median input</div>
        <div class="v">${medianInput !== null ? fmtPrice(medianInput) : "—"}</div>
        <div class="s">per 1M tokens</div>
      </div>
      <div class="kpi-card">
        <div class="k">Highest input</div>
        <div class="v">${inputVals.length ? fmtPrice(inputVals[inputVals.length - 1]) : "—"}</div>
        <div class="s">most expensive tier</div>
      </div>
    </div>

    <div class="two-col">
      <div class="panel">
        <div class="panel-head">
          <div>
            <div class="panel-title">Price Spectrum</div>
            <div class="panel-sub">10 most affordable models · input price per 1M tokens</div>
          </div>
        </div>
        <div class="spectrum">
          ${topCheap.map((m) => {
            const price = toNum(m.input_price_per_1m);
            const pct = Math.max(4, Math.round((price / maxPrice) * 100));
            return `
              <div class="spectrum-row">
                <div class="spectrum-main">
                  <div class="spectrum-top">
                    <span class="spectrum-name">${esc(m.provider)} / ${esc(m.model)}</span>
                    <span class="spectrum-sub">${m.context_window ? fmtInt(m.context_window) + " ctx" : ""}</span>
                  </div>
                  <div class="spectrum-track"><div style="width:${pct}%"></div></div>
                </div>
                <div class="spectrum-val">${fmtPrice(price)}</div>
              </div>
            `;
          }).join("")}
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <div>
            <div class="panel-title">Provider Breakdown</div>
            <div class="panel-sub">Model count &amp; average pricing by provider</div>
          </div>
        </div>
        <div class="table-card" style="max-height:none">
          <table class="data-table">
            <thead><tr><th>Provider</th><th>Models</th><th>Avg input</th><th>Avg output</th></tr></thead>
            <tbody>
              ${byProvider.map((p) => `
                <tr>
                  <td style="color:var(--text);font-weight:500">${esc(p.provider)}</td>
                  <td>${fmtInt(p.count)}</td>
                  <td style="font-family:var(--mono)">${p.avgIn !== null ? fmtPrice(p.avgIn) : "—"}</td>
                  <td style="font-family:var(--mono)">${p.avgOut !== null ? fmtPrice(p.avgOut) : "—"}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <div class="panel-title">All Models</div>
          <div class="panel-sub">${fmtInt(models.length)} models · filter by provider, search, and sort</div>
        </div>
        <div class="panel-tools">
          <button class="btn btn-sm" id="btn-download-csv">Download CSV</button>
        </div>
      </div>
      <div class="toolbar">
        <div class="toolbar-left">
          <div class="search-box">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
            <input type="search" id="table-search" placeholder="Filter models…" />
          </div>
          <select class="select" id="table-provider-filter">
            <option value="">All providers</option>
            ${providers.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join("")}
          </select>
        </div>
        <div class="toolbar-meta" id="table-meta"></div>
      </div>
      <div class="table-card" id="main-table-wrap"></div>
    </div>
  `;
}

/* --------------------------------------------------------------------------
   3) Crypto Funding Rates Archive
   -------------------------------------------------------------------------- */

function renderCryptoBody(repo, data) {
  const records = data.records || [];
  const gran = state.granularity || "1h";
  const filtered = records.filter((r) => r.granularity === gran);
  const sample = filtered[0] || records[0] || {};

  const fg = toNum(sample.fear_greed_index);
  const dom = toNum(sample.btc_dominance);

  const withRate = filtered
    .map((r) => ({ ...r, rate: toNum(r.funding_rate_8h_pct) }))
    .filter((r) => r.rate !== null);

  const positive = [...withRate].filter((r) => r.rate > 0).sort((a, b) => b.rate - a.rate).slice(0, 5);
  const negative = [...withRate].filter((r) => r.rate < 0).sort((a, b) => a.rate - b.rate).slice(0, 5);
  const extremes = [...positive, ...negative].sort((a, b) => b.rate - a.rate);
  const maxAbs = Math.max(...extremes.map((r) => Math.abs(r.rate)), 0.0001);

  const oiSorted = [...filtered]
    .filter((r) => toNum(r.open_interest) !== null)
    .sort((a, b) => toNum(b.open_interest) - toNum(a.open_interest))
    .slice(0, 8);
  const maxOi = Math.max(...oiSorted.map((r) => toNum(r.open_interest)), 1);

  const totalVol = filtered.reduce((s, r) => s + (toNum(r.volume_24h_usd) || 0), 0);

  let fgLabel = "—";
  if (fg !== null) fgLabel = fg >= 60 ? "Greed" : fg >= 40 ? "Neutral" : fg >= 25 ? "Fear" : "Extreme Fear";

  return `
    <div class="kpi-strip">
      <div class="kpi-card">
        <div class="k">Fear &amp; Greed</div>
        <div class="v">${fg !== null ? fg : "—"}</div>
        <div class="s">${esc(fgLabel)}</div>
      </div>
      <div class="kpi-card">
        <div class="k">BTC Dominance</div>
        <div class="v">${dom !== null ? dom.toFixed(2) + "%" : "—"}</div>
        <div class="s">market cap share</div>
      </div>
      <div class="kpi-card">
        <div class="k">Tracked rows</div>
        <div class="v">${fmtInt(filtered.length)}</div>
        <div class="s">${gran} granularity</div>
      </div>
      <div class="kpi-card">
        <div class="k">24h volume</div>
        <div class="v">${fmtCompactUsd(totalVol)}</div>
        <div class="s">sum of tracked pairs</div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <div class="panel-title">Funding Rate Extremes</div>
          <div class="panel-sub">Top positive &amp; negative 8h-equivalent funding rates · ${gran} snapshot</div>
        </div>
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
              <div class="funding-track">
                <div class="funding-bar ${isPos ? "pos" : "neg"}" style="${isPos ? "left:50%" : "right:50%"};width:${pct}%"></div>
              </div>
              <div class="funding-val ${isPos ? "pos" : "neg"}">${isPos ? "+" : ""}${r.rate.toFixed(4)}%</div>
            </div>
          `;
        }).join("")}
      </div>
    </div>

    <div class="two-col">
      <div class="panel">
        <div class="panel-head">
          <div>
            <div class="panel-title">Market Sentiment</div>
            <div class="panel-sub">Fear &amp; Greed index (0–100) &amp; BTC dominance</div>
          </div>
        </div>
        <div class="fg-wrap">
          <div>
            <div class="fg-number">${fg !== null ? fg : "—"}</div>
            <div class="fg-label">${esc(fgLabel)}</div>
          </div>
          <div class="fg-bar">
            <div class="fg-marker" style="left:${fg !== null ? Math.max(0, Math.min(100, fg)) : 50}%"></div>
          </div>
        </div>
        <div style="margin-top:18px">
          <div class="mini-label" style="margin-bottom:6px">BTC Dominance</div>
          <div class="health-bar" style="height:8px">
            <div style="width:${dom !== null ? Math.min(100, dom) : 0}%"></div>
          </div>
          <div style="display:flex;justify-content:space-between;margin-top:5px;font-family:var(--mono);font-size:0.74rem;color:var(--muted)">
            <span>BTC</span><span>${dom !== null ? dom.toFixed(2) + "%" : "—"}</span>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <div>
            <div class="panel-title">Top Open Interest</div>
            <div class="panel-sub">Highest open interest contracts · ${gran}</div>
          </div>
        </div>
        <div class="spectrum">
          ${oiSorted.map((r) => {
            const oi = toNum(r.open_interest);
            const pct = Math.max(4, Math.round((oi / maxOi) * 100));
            return `
              <div class="spectrum-row">
                <div class="spectrum-main">
                  <div class="spectrum-top">
                    <span class="spectrum-name">${esc(r.symbol)}</span>
                    <span class="spectrum-sub">${esc(r.exchange_primary)}</span>
                  </div>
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
        <div>
          <div class="panel-title">Market Records</div>
          <div class="panel-sub">${fmtInt(filtered.length)} rows · ${gran} granularity · binance &amp; bybit</div>
        </div>
        <div class="panel-tools">
          <button class="btn btn-sm" id="btn-download-csv">Download CSV</button>
        </div>
      </div>
      <div class="toolbar">
        <div class="toolbar-left">
          <div class="search-box">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
            <input type="search" id="table-search" placeholder="Filter by symbol…" />
          </div>
          <select class="select" id="table-exchange-filter">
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

/* --------------------------------------------------------------------------
   4) DeFi TVL & Growth Archive
   -------------------------------------------------------------------------- */

function renderDefiBody(repo, data) {
  const sub = state.subview || "chains";
  const chains = data.chains || [];
  const protocols = data.protocols || [];
  const categories = data.categories || [];

  const totalChainTvl = chains.reduce((s, c) => s + (toNum(c.tvl_usd) || 0), 0);
  const topChain = [...chains].sort((a, b) => (toNum(b.tvl_usd) || 0) - (toNum(a.tvl_usd) || 0))[0];
  const topProtocol = [...protocols].sort((a, b) => (toNum(b.tvl_usd) || 0) - (toNum(a.tvl_usd) || 0))[0];
  const chg7 = chains.map((c) => toNum(c.change_7d_pct)).filter((v) => v !== null);
  const avg7d = chg7.length ? chg7.reduce((s, v) => s + v, 0) / chg7.length : null;

  const topChains = [...chains]
    .filter((c) => toNum(c.tvl_usd) !== null)
    .sort((a, b) => toNum(b.tvl_usd) - toNum(a.tvl_usd))
    .slice(0, 10);
  const maxChainTvl = Math.max(...topChains.map((c) => toNum(c.tvl_usd)), 1);

  const topProtocols = [...protocols]
    .filter((p) => toNum(p.tvl_usd) !== null)
    .sort((a, b) => toNum(b.tvl_usd) - toNum(a.tvl_usd))
    .slice(0, 10);
  const maxProtoTvl = Math.max(...topProtocols.map((p) => toNum(p.tvl_usd)), 1);

  const sortedCategories = [...categories].sort((a, b) => (toNum(b.tvl_usd) || 0) - (toNum(a.tvl_usd) || 0));
  const maxCatTvl = Math.max(...sortedCategories.map((c) => toNum(c.tvl_usd)), 1);

  return `
    <div class="kpi-strip">
      <div class="kpi-card">
        <div class="k">Total chain TVL</div>
        <div class="v">${fmtCompactUsd(totalChainTvl)}</div>
        <div class="s">${chains.length} chains tracked</div>
      </div>
      <div class="kpi-card">
        <div class="k">Top chain</div>
        <div class="v">${topChain ? esc(topChain.name) : "—"}</div>
        <div class="s">${topChain ? fmtCompactUsd(toNum(topChain.tvl_usd)) : "—"}</div>
      </div>
      <div class="kpi-card">
        <div class="k">Top protocol</div>
        <div class="v">${topProtocol ? esc(topProtocol.name) : "—"}</div>
        <div class="s">${topProtocol ? fmtCompactUsd(toNum(topProtocol.tvl_usd)) : "—"}</div>
      </div>
      <div class="kpi-card">
        <div class="k">Avg 7d change</div>
        <div class="v" style="color:${(avg7d || 0) >= 0 ? "var(--emerald)" : "var(--rose)"}">${avg7d !== null ? (avg7d > 0 ? "+" : "") + avg7d.toFixed(2) + "%" : "—"}</div>
        <div class="s">across chains</div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <div class="panel-title">Explore</div>
          <div class="panel-sub">Chains · Protocols · Category breakdown</div>
        </div>
        <div class="segmented" id="defi-subview-toggle">
          <button class="${sub === "chains" ? "active" : ""}" data-subview="chains">Chains</button>
          <button class="${sub === "protocols" ? "active" : ""}" data-subview="protocols">Protocols</button>
          <button class="${sub === "categories" ? "active" : ""}" data-subview="categories">Categories</button>
        </div>
      </div>

      ${sub === "chains" ? `
        <div class="spectrum">
          ${topChains.map((c, idx) => {
            const tvl = toNum(c.tvl_usd);
            const pct = Math.max(4, Math.round((tvl / maxChainTvl) * 100));
            const c1 = toNum(c.change_1d_pct);
            const c7 = toNum(c.change_7d_pct);
            return `
              <div class="tvl-row">
                <div class="tvl-main">
                  <div class="tvl-top">
                    <span class="tvl-name"><span class="tvl-rank">#${idx + 1}</span>${esc(c.name)}</span>
                    <span class="spectrum-sub">${c.dominance_pct !== undefined ? (toNum(c.dominance_pct) || 0).toFixed(1) + "% dom" : ""}</span>
                  </div>
                  <div class="tvl-track"><div style="width:${pct}%"></div></div>
                </div>
                <div class="tvl-right">
                  <div class="tvl-amount">${fmtCompactUsd(tvl)}</div>
                  <div class="tvl-changes">
                    ${c1 !== null ? `<span class="chg ${c1 >= 0 ? "pos" : "neg"}">${c1 >= 0 ? "+" : ""}${c1.toFixed(1)}% 1d</span>` : ""}
                    ${c7 !== null ? `<span class="chg ${c7 >= 0 ? "pos" : "neg"}">${c7 >= 0 ? "+" : ""}${c7.toFixed(1)}% 7d</span>` : ""}
                  </div>
                </div>
              </div>
            `;
          }).join("")}
        </div>
      ` : sub === "protocols" ? `
        <div class="spectrum">
          ${topProtocols.map((p, idx) => {
            const tvl = toNum(p.tvl_usd);
            const pct = Math.max(4, Math.round((tvl / maxProtoTvl) * 100));
            const c1 = toNum(p.change_1d_pct);
            const c7 = toNum(p.change_7d_pct);
            return `
              <div class="tvl-row">
                <div class="tvl-main">
                  <div class="tvl-top">
                    <span class="tvl-name"><span class="tvl-rank">#${idx + 1}</span>${esc(p.name)}</span>
                    <span class="spectrum-sub">${esc(p.category || "")}</span>
                  </div>
                  <div class="tvl-track"><div style="width:${pct}%"></div></div>
                </div>
                <div class="tvl-right">
                  <div class="tvl-amount">${fmtCompactUsd(tvl)}</div>
                  <div class="tvl-changes">
                    ${c1 !== null ? `<span class="chg ${c1 >= 0 ? "pos" : "neg"}">${c1 >= 0 ? "+" : ""}${c1.toFixed(1)}% 1d</span>` : ""}
                    ${c7 !== null ? `<span class="chg ${c7 >= 0 ? "pos" : "neg"}">${c7 >= 0 ? "+" : ""}${c7.toFixed(1)}% 7d</span>` : ""}
                  </div>
                </div>
              </div>
            `;
          }).join("")}
        </div>
      ` : `
        <div class="spectrum">
          ${sortedCategories.map((c, idx) => {
            const tvl = toNum(c.tvl_usd);
            const pct = Math.max(4, Math.round((tvl / maxCatTvl) * 100));
            const c1 = toNum(c.change_1d_pct);
            return `
              <div class="tvl-row">
                <div class="tvl-main">
                  <div class="tvl-top">
                    <span class="tvl-name"><span class="tvl-rank">#${idx + 1}</span>${esc(c.category)}</span>
                    <span class="spectrum-sub">${c.dominance_pct !== undefined ? (toNum(c.dominance_pct) || 0).toFixed(1) + "% dom" : ""}</span>
                  </div>
                  <div class="tvl-track"><div style="width:${pct}%"></div></div>
                </div>
                <div class="tvl-right">
                  <div class="tvl-amount">${fmtCompactUsd(tvl)}</div>
                  <div class="tvl-changes">
                    ${c1 !== null ? `<span class="chg ${c1 >= 0 ? "pos" : "neg"}">${c1 >= 0 ? "+" : ""}${c1.toFixed(1)}% 1d</span>` : ""}
                  </div>
                </div>
              </div>
            `;
          }).join("")}
        </div>
      `}
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <div class="panel-title">Dataset Table</div>
          <div class="panel-sub" id="defi-table-sub">${sub === "chains" ? "All chains" : sub === "protocols" ? "Top 100 protocols" : "Category breakdown"}</div>
        </div>
        <div class="panel-tools">
          <button class="btn btn-sm" id="btn-download-csv">Download CSV</button>
        </div>
      </div>
      <div class="toolbar">
        <div class="toolbar-left">
          <div class="search-box">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
            <input type="search" id="table-search" placeholder="Filter…" />
          </div>
          ${sub === "protocols" ? `
            <select class="select" id="table-category-filter">
              <option value="">All categories</option>
              ${[...new Set(protocols.map((p) => p.category).filter(Boolean))].sort().map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}
            </select>
          ` : ""}
        </div>
        <div class="toolbar-meta" id="table-meta"></div>
      </div>
      <div class="table-card" id="main-table-wrap"></div>
    </div>
  `;
}

/* --------------------------------------------------------------------------
   Generic table renderer per repo
   -------------------------------------------------------------------------- */

function getTableConfig(repo, data) {
  if (repo.slug === "ai-provider-status-latency") {
    return {
      rows: data.incidents || [],
      idKey: (r, i) => r.id || `inc-${i}`,
      columns: [
        { key: "provider", label: "provider" },
        { key: "title", label: "title" },
        { key: "status", label: "status" },
        { key: "impact", label: "impact" },
        { key: "started_at", label: "started_at" },
        { key: "resolved_at", label: "resolved_at" },
      ],
      format: (key, val, row) => {
        if (key === "provider") return `<span class="pill pill-accent">${esc(val)}</span>`;
        if (key === "status") return `<span class="pill ${val === "resolved" ? "pill-ok" : "pill-warn"}">${esc(val)}</span>`;
        if (key === "impact") return `<span class="pill ${val === "critical" || val === "major" ? "pill-err" : val === "minor" ? "pill-warn" : "pill-muted"}">${esc(val)}</span>`;
        if (key === "title") return esc(String(val || "").slice(0, 80));
        if (key.endsWith("_at")) return `<span style="font-family:var(--mono);font-size:0.73rem;color:var(--muted)">${val ? esc(val) : "—"}</span>`;
        return esc(val);
      },
      filterFn: (rows, f) => {
        if (!f.provider) return rows;
        return rows.filter((r) => r.provider === f.provider);
      },
      csvName: "incidents.csv",
    };
  }

  if (repo.slug === "ai-llm-pricing-tracker") {
    return {
      rows: data.models || [],
      idKey: (r, i) => r.id || `m-${i}`,
      columns: [
        { key: "provider", label: "provider" },
        { key: "model", label: "model" },
        { key: "context_window", label: "context_window" },
        { key: "input_price_per_1m", label: "input_price_per_1m" },
        { key: "output_price_per_1m", label: "output_price_per_1m" },
        { key: "cached_input_price_per_1m", label: "cached_input_price_per_1m" },
      ],
      format: (key, val) => {
        if (key === "provider") return `<span class="pill pill-accent">${esc(val)}</span>`;
        if (key === "model") return `<span style="font-family:var(--mono)">${esc(val)}</span>`;
        if (key === "context_window") return `<span style="font-family:var(--mono)">${fmtInt(toNum(val))}</span>`;
        if (key.includes("price")) return `<span style="font-family:var(--mono)">${fmtPrice(toNum(val))}</span>`;
        return esc(val);
      },
      filterFn: (rows, f) => {
        if (!f.provider) return rows;
        return rows.filter((r) => r.provider === f.provider);
      },
      csvName: "models.csv",
    };
  }

  if (repo.slug === "crypto-funding-rates-archive") {
    const gran = state.granularity || "1h";
    const base = (data.records || []).filter((r) => r.granularity === gran);
    return {
      rows: base,
      idKey: (r, i) => `${r.symbol}-${r.exchange_primary}-${i}`,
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
      filterFn: (rows, f) => {
        if (!f.exchange) return rows;
        return rows.filter((r) => r.exchange_primary === f.exchange);
      },
      csvName: `market-${gran}.csv`,
    };
  }

  if (repo.slug === "defi-tvl-growth-archive") {
    const sub = state.subview || "chains";
    if (sub === "protocols") {
      return {
        rows: data.protocols || [],
        idKey: (r, i) => r.protocol || `p-${i}`,
        columns: [
          { key: "name", label: "name" },
          { key: "category", label: "category" },
          { key: "tvl_usd", label: "tvl_usd" },
          { key: "change_1d_pct", label: "change_1d_pct" },
          { key: "change_7d_pct", label: "change_7d_pct" },
          { key: "primary_chain", label: "primary_chain" },
        ],
        format: (key, val) => {
          if (key === "name") return `<span style="font-family:var(--mono);font-weight:600">${esc(val)}</span>`;
          if (key === "category") return `<span class="pill pill-violet">${esc(val)}</span>`;
          if (key === "tvl_usd") return `<span style="font-family:var(--mono)">${fmtCompactUsd(toNum(val))}</span>`;
          if (key.includes("change_")) {
            const n = toNum(val);
            return `<span class="chg ${(n || 0) >= 0 ? "pos" : "neg"}">${n !== null ? (n > 0 ? "+" : "") + n.toFixed(2) + "%" : "—"}</span>`;
          }
          return esc(val);
        },
        filterFn: (rows, f) => {
          if (!f.category) return rows;
          return rows.filter((r) => r.category === f.category);
        },
        csvName: "protocols.csv",
      };
    }
    if (sub === "categories") {
      return {
        rows: data.categories || [],
        idKey: (r, i) => r.category || `c-${i}`,
        columns: [
          { key: "category", label: "category" },
          { key: "tvl_usd", label: "tvl_usd" },
          { key: "dominance_pct", label: "dominance_pct" },
          { key: "change_1d_pct", label: "change_1d_pct" },
        ],
        format: (key, val) => {
          if (key === "category") return `<span style="font-family:var(--mono);font-weight:600">${esc(val)}</span>`;
          if (key === "tvl_usd") return `<span style="font-family:var(--mono)">${fmtCompactUsd(toNum(val))}</span>`;
          if (key === "dominance_pct") return `<span style="font-family:var(--mono)">${fmtNum(toNum(val), 2)}%</span>`;
          if (key.includes("change_")) {
            const n = toNum(val);
            return `<span class="chg ${(n || 0) >= 0 ? "pos" : "neg"}">${n !== null ? (n > 0 ? "+" : "") + n.toFixed(2) + "%" : "—"}</span>`;
          }
          return esc(val);
        },
        filterFn: (rows) => rows,
        csvName: "categories.csv",
      };
    }
    return {
      rows: data.chains || [],
      idKey: (r, i) => r.chain || `ch-${i}`,
      columns: [
        { key: "name", label: "name" },
        { key: "tvl_usd", label: "tvl_usd" },
        { key: "change_1d_pct", label: "change_1d_pct" },
        { key: "change_7d_pct", label: "change_7d_pct" },
        { key: "dominance_pct", label: "dominance_pct" },
      ],
      format: (key, val) => {
        if (key === "name") return `<span style="font-family:var(--mono);font-weight:600">${esc(val)}</span>`;
        if (key === "tvl_usd") return `<span style="font-family:var(--mono)">${fmtCompactUsd(toNum(val))}</span>`;
        if (key.includes("change_")) {
          const n = toNum(val);
          return `<span class="chg ${(n || 0) >= 0 ? "pos" : "neg"}">${n !== null ? (n > 0 ? "+" : "") + n.toFixed(2) + "%" : "—"}</span>`;
        }
        if (key === "dominance_pct") return `<span style="font-family:var(--mono)">${fmtNum(toNum(val), 2)}%</span>`;
        return esc(val);
      },
      filterFn: (rows) => rows,
      csvName: "chains.csv",
    };
  }

  return { rows: [], columns: [], format: (k, v) => esc(v), filterFn: (r) => r, csvName: "data.csv" };
}

function renderMainTable(repo, data) {
  const cfg = getTableConfig(repo, data);
  const wrap = document.getElementById("main-table-wrap");
  const meta = document.getElementById("table-meta");
  if (!wrap) return;

  const q = state.table.query.trim().toLowerCase();
  let rows = cfg.filterFn(cfg.rows, state.table.filter || {});

  if (q) {
    rows = rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q));
  }

  if (state.table.sortKey) {
    const k = state.table.sortKey;
    const dir = state.table.sortAsc ? 1 : -1;
    rows = [...rows].sort((a, b) => {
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

  if (meta) meta.textContent = `${rows.length} / ${cfg.rows.length} rows`;

  if (!rows.length) {
    wrap.innerHTML = `<div class="empty-state">No matching rows.</div>`;
    return;
  }

  wrap.innerHTML = `
    <table class="data-table">
      <thead>
        <tr>
          ${cfg.columns.map((c) => {
            const active = state.table.sortKey === c.key;
            const ind = active ? (state.table.sortAsc ? "↑" : "↓") : "";
            return `<th data-sort="${esc(c.key)}">${esc(c.label)}${active ? ` <span class="sort-ind">${ind}</span>` : ""}</th>`;
          }).join("")}
        </tr>
      </thead>
      <tbody>
        ${rows.slice(0, 300).map((row, i) => {
          const id = cfg.idKey(row, i);
          return `
            <tr data-action="row-detail" data-row-id="${esc(id)}">
              ${cfg.columns.map((c) => `<td>${cfg.format(c.key, row[c.key], row)}</td>`).join("")}
            </tr>
          `;
        }).join("")}
      </tbody>
    </table>
  `;
}

/* --------------------------------------------------------------------------
   Event binding per repo
   -------------------------------------------------------------------------- */

function bindRepoEvents(repo, data) {
  // Initial table render
  renderMainTable(repo, data);

  // Search input
  const search = document.getElementById("table-search");
  if (search) {
    search.addEventListener("input", debounce((e) => {
      state.table.query = e.target.value || "";
      renderMainTable(repo, data);
    }, 120));
  }

  // Provider filter (pricing / incidents)
  const providerFilter = document.getElementById("table-provider-filter");
  if (providerFilter) {
    providerFilter.addEventListener("change", (e) => {
      state.table.filter = { ...(state.table.filter || {}), provider: e.target.value };
      renderMainTable(repo, data);
    });
  }

  // Status filter (incidents)
  const statusFilter = document.getElementById("table-status-filter");
  if (statusFilter) {
    statusFilter.addEventListener("change", (e) => {
      state.table.filter = { ...(state.table.filter || {}), status: e.target.value };
      renderMainTable(repo, data);
    });
  }

  // Exchange filter (crypto)
  const exchangeFilter = document.getElementById("table-exchange-filter");
  if (exchangeFilter) {
    exchangeFilter.addEventListener("change", (e) => {
      state.table.filter = { ...(state.table.filter || {}), exchange: e.target.value };
      renderMainTable(repo, data);
    });
  }

  // Category filter (defi protocols)
  const categoryFilter = document.getElementById("table-category-filter");
  if (categoryFilter) {
    categoryFilter.addEventListener("change", (e) => {
      state.table.filter = { ...(state.table.filter || {}), category: e.target.value };
      renderMainTable(repo, data);
    });
  }

  // Incident provider filter (AI status feed)
  const incFilter = document.getElementById("incident-provider-filter");
  if (incFilter) {
    incFilter.addEventListener("change", (e) => {
      const feed = document.getElementById("incident-feed-wrap");
      if (feed) {
        const active = (data.incidents || []).filter((i) => String(i.status).toLowerCase() !== "resolved");
        feed.innerHTML = renderIncidentFeedRows(active, e.target.value);
      }
    });
  }

  // Granularity toggle (crypto)
  const granToggle = document.getElementById("granularity-toggle");
  if (granToggle) {
    granToggle.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-gran]");
      if (!btn) return;
      state.granularity = btn.dataset.gran;
      state.table.sortKey = null;
      state.table.query = "";
      state.table.filter = null;
      document.getElementById("repo-body").innerHTML = renderRepoBody(repo, data);
      bindRepoEvents(repo, data);
    });
  }

  // DeFi subview toggle
  const defiToggle = document.getElementById("defi-subview-toggle");
  if (defiToggle) {
    defiToggle.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-subview]");
      if (!btn) return;
      state.subview = btn.dataset.subview;
      state.table.sortKey = null;
      state.table.query = "";
      state.table.filter = null;
      document.getElementById("repo-body").innerHTML = renderRepoBody(repo, data);
      bindRepoEvents(repo, data);
    });
  }

  // Sort headers (event delegation)
  const tableWrap = document.getElementById("main-table-wrap");
  if (tableWrap) {
    tableWrap.addEventListener("click", (e) => {
      const th = e.target.closest("th[data-sort]");
      if (th) {
        const key = th.dataset.sort;
        if (state.table.sortKey === key) state.table.sortAsc = !state.table.sortAsc;
        else {
          state.table.sortKey = key;
          state.table.sortAsc = true;
        }
        renderMainTable(repo, data);
        return;
      }
      const tr = e.target.closest("tr[data-action='row-detail']");
      if (tr) {
        const id = tr.dataset.rowId;
        const cfg = getTableConfig(repo, data);
        const row = cfg.rows.find((r, i) => cfg.idKey(r, i) === id);
        if (row) openDrawer("Record details", renderKvList(row));
      }
    });
  }

  // Provider tile click (health board)
  const repoBody = document.getElementById("repo-body");
  if (repoBody) {
    repoBody.addEventListener("click", (e) => {
      const tile = e.target.closest("[data-action='provider-detail']");
      if (tile) {
        const slug = tile.dataset.provider;
        const p = (data.providers || []).find((x) => x.provider === slug);
        if (p) openDrawer(p.name || p.provider, renderKvList(p));
      }
      const incRow = e.target.closest("[data-action='incident-detail']");
      if (incRow) {
        const id = incRow.dataset.id;
        const inc = (data.incidents || []).find((x) => x.id === id);
        if (inc) openDrawer("Incident details", renderKvList(inc));
      }
    });
  }

  // CSV download
  const dl = document.getElementById("btn-download-csv");
  if (dl) {
    dl.addEventListener("click", () => {
      const cfg = getTableConfig(repo, data);
      downloadCsv(cfg.rows, cfg.columns.map((c) => c.key), cfg.csvName);
    });
  }
}

/* --------------------------------------------------------------------------
   CSV export (client-side)
   -------------------------------------------------------------------------- */

function downloadCsv(rows, columns, filename) {
  if (!rows || !rows.length) { toast("No rows to export"); return; }
  const escCsv = (v) => {
    if (v === null || v === undefined) return "";
    if (Array.isArray(v)) v = v.join("|");
    const s = String(v);
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const lines = [columns.join(",")];
  for (const row of rows) {
    lines.push(columns.map((c) => escCsv(row[c])).join(","));
  }
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  toast(`Downloaded ${filename}`);
}

/* --------------------------------------------------------------------------
   Router
   -------------------------------------------------------------------------- */

function route() {
  const hash = window.location.hash.replace(/^#\/?/, "").split("?")[0].trim();
  state.route = hash;
  state.table.query = "";
  state.table.sortKey = null;
  state.table.sortAsc = true;
  state.table.filter = null;
  state.subview = null;
  state.granularity = "1h";

  renderNav();

  if (!hash) {
    state.repo = null;
    state.data = null;
    renderOverview();
  } else {
    const repo = REPOS.find((r) => r.slug === hash);
    if (!repo) { window.location.hash = "#/"; return; }
    state.repo = repo;
    renderRepo(repo.slug);
  }
}

window.addEventListener("hashchange", route);
window.addEventListener("DOMContentLoaded", () => {
  document.getElementById("drawer-close").addEventListener("click", closeDrawer);
  document.getElementById("drawer-backdrop").addEventListener("click", closeDrawer);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDrawer(); });

  // Expose copyText globally for inline onclick in overview endpoint table
  window.copyText = copyText;

  route();
});