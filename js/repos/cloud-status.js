import { fetchJson } from "../core/api.js";
import { esc, toNum, fmtInt, relativeTime, statusDotClass } from "../core/utils.js";
import { mountTable } from "../ui/table.js";
import { openDrawer, renderKvList } from "../ui/drawer.js";
import { state } from "../core/state.js";

export const config = {
  slug: "cloud-status-outage-tracker",
  navLabel: "Cloud Status",
  title: "Cloud Provider Status & Outage Tracker",
  eyebrow: "Cloud Infrastructure",
  accent: "rose",
  cadence: "Every 1h",
  rule: "Diff-only updates",
  sources: "Statuspage v2 JSON · HTTP probe",
  description: "Live status, component health, active incidents, and check latency across 5 cloud infrastructure & developer platform providers: Cloudflare, GitHub, Vercel, Supabase, and Hetzner.",
  datasets: [
    { path: "data/status.json", label: "status.json", format: "JSON", primary: true },
    { path: "data/status.csv", label: "status.csv", format: "CSV", primary: true },
    { path: "data/status.min.json", label: "status.min.json", format: "JSON" },
    { path: "data/incidents.json", label: "incidents.json", format: "JSON" },
    { path: "data/incidents.csv", label: "incidents.csv", format: "CSV" },
  ],
};

export async function load() {
  const [status, incidents] = await Promise.all([
    fetchJson(config.slug, "data/status.json"),
    fetchJson(config.slug, "data/incidents.json"),
  ]);
  return {
    updatedAt: status.updated_at || status.checked_at,
    providers: status.providers || [],
    incidents: incidents.incidents || [],
  };
}

export function overviewPreview(data) {
  const sev = { operational: 0, maintenance: 1, degraded_performance: 2, partial_outage: 3, major_outage: 4, unknown: 5 };
  const sorted = [...data.providers].sort((a, b) => {
    const sa = sev[String(a.status).toLowerCase()] ?? 5;
    const sb = sev[String(b.status).toLowerCase()] ?? 5;
    if (sa !== sb) return sa - sb;
    return (toNum(a.latency_ms) ?? 1e9) - (toNum(b.latency_ms) ?? 1e9);
  });
  const maxLat = Math.max(...sorted.map((p) => toNum(p.latency_ms) || 1), 1);
  return sorted.map((p) => {
    const lat = toNum(p.latency_ms);
    const pct = lat !== null ? Math.max(4, Math.round((lat / maxLat) * 100)) : 0;
    return `
      <div class="mini-status-row">
        <span class="status-dot ${statusDotClass(p.status)}"></span>
        <span class="name">${esc(p.name || p.provider)}</span>
        <span class="bar"><div style="width:${pct}%"></div></span>
        <span class="val">${lat !== null ? lat.toFixed(0) + "ms" : "n/a"}</span>
      </div>
    `;
  }).join("");
}

export function detailBody(data) {
  const providers = data.providers || [];
  const incidents = data.incidents || [];
  const operational = providers.filter((p) => String(p.status).toLowerCase() === "operational").length;
  const activeIncidents = incidents.filter((i) => String(i.status).toLowerCase() !== "resolved");
  const latencies = providers.map((p) => toNum(p.latency_ms)).filter((v) => v !== null);
  const avgLatency = latencies.length ? latencies.reduce((s, v) => s + v, 0) / latencies.length : null;
  const maxLatency = latencies.length ? Math.max(...latencies) : 1;
  const slowest = [...providers].filter((p) => toNum(p.latency_ms) !== null)
    .sort((a, b) => toNum(b.latency_ms) - toNum(a.latency_ms))[0];

  const sev = { operational: 0, maintenance: 1, degraded_performance: 2, partial_outage: 3, major_outage: 4, unknown: 5 };
  const sortedHealth = [...providers].sort((a, b) => {
    const sa = sev[String(a.status).toLowerCase()] ?? 5;
    const sb = sev[String(b.status).toLowerCase()] ?? 5;
    if (sa !== sb) return sa - sb;
    return (toNum(a.latency_ms) ?? 1e9) - (toNum(b.latency_ms) ?? 1e9);
  });

  const latencySorted = [...providers].filter((p) => toNum(p.latency_ms) !== null)
    .sort((a, b) => toNum(a.latency_ms) - toNum(b.latency_ms));

  const providersList = [...new Set(incidents.map((i) => i.provider))].sort();

  return `
    <div class="kpi-strip">
      <div class="kpi-card"><div class="k">Operational</div><div class="v">${operational} / ${providers.length}</div><div class="s">providers healthy</div></div>
      <div class="kpi-card"><div class="k">Avg latency</div><div class="v">${avgLatency !== null ? avgLatency.toFixed(0) + " ms" : "—"}</div><div class="s">check RTT</div></div>
      <div class="kpi-card"><div class="k">Active incidents</div><div class="v">${fmtInt(activeIncidents.length)}</div><div class="s">unresolved across providers</div></div>
      <div class="kpi-card"><div class="k">Slowest check</div><div class="v">${slowest ? fmtInt(toNum(slowest.latency_ms)) + " ms" : "—"}</div><div class="s">${slowest ? esc(slowest.name) : "—"}</div></div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div><div class="panel-title">Provider Health Board</div><div class="panel-sub">Live status, latency, and active incident count per provider</div></div>
      </div>
      <div class="health-grid" id="health-grid">
        ${sortedHealth.map((p) => {
          const lat = toNum(p.latency_ms);
          const pct = lat !== null ? Math.max(4, Math.round((lat / maxLatency) * 100)) : 0;
          const inc = toNum(p.incident_count) || 0;
          return `
            <div class="health-tile" data-provider="${esc(p.provider)}">
              <div class="health-top">
                <div class="health-name"><span class="status-dot ${statusDotClass(p.status)}"></span><span>${esc(p.name || p.provider)}</span></div>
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
        <div class="panel-head"><div><div class="panel-title">Latency Ranking</div><div class="panel-sub">Fastest → slowest check</div></div></div>
        <div class="spectrum">
          ${latencySorted.map((p) => {
            const lat = toNum(p.latency_ms);
            const pct = Math.max(4, Math.round((lat / maxLatency) * 100));
            return `
              <div class="spectrum-row">
                <div class="spectrum-main">
                  <div class="spectrum-top"><span class="spectrum-name">${esc(p.name)}</span><span class="spectrum-sub">${esc(p.status)}</span></div>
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
          <div><div class="panel-title">Incident Feed</div><div class="panel-sub">Unresolved incidents · click any row for details</div></div>
          <div class="panel-tools">
            <select class="select" id="incident-provider-filter">
              <option value="">All providers</option>
              ${providersList.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join("")}
            </select>
          </div>
        </div>
        <div class="table-card" style="max-height:340px" id="incident-feed-wrap">${renderIncidentRows(activeIncidents)}</div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div><div class="panel-title">All Incidents</div><div class="panel-sub">${fmtInt(incidents.length)} total records · searchable &amp; sortable</div></div>
        <div class="panel-tools"><button class="btn btn-sm" id="btn-download-csv">Download CSV</button></div>
      </div>
      <div class="toolbar">
        <div class="toolbar-left">
          <div class="search-box">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
            <input type="search" id="table-search" placeholder="Filter incidents…" />
          </div>
          <select class="select" id="table-filter-provider">
            <option value="">All providers</option>
            ${providersList.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join("")}
          </select>
          <select class="select" id="table-filter-status">
            <option value="">All statuses</option>
            <option value="investigating">investigating</option>
            <option value="identified">identified</option>
            <option value="monitoring">monitoring</option>
            <option value="resolved">resolved</option>
          </select>
        </div>
        <div class="toolbar-meta" id="table-meta"></div>
      </div>
      <div class="table-card" id="main-table-wrap"></div>
    </div>
  `;
}

function renderIncidentRows(incidents, providerFilter = "") {
  let list = incidents;
  if (providerFilter) list = list.filter((i) => i.provider === providerFilter);
  list = list.slice(0, 24);
  if (!list.length) return `<div class="empty-state">No active incidents.</div>`;
  return `
    <table class="data-table">
      <thead><tr><th>Provider</th><th>Impact</th><th>Title</th><th>Started</th></tr></thead>
      <tbody>
        ${list.map((i) => `
          <tr data-incident-id="${esc(i.id)}">
            <td><span class="pill pill-accent">${esc(i.provider)}</span></td>
            <td><span class="pill ${i.impact === "critical" || i.impact === "major" ? "pill-err" : i.impact === "minor" ? "pill-warn" : "pill-muted"}">${esc(i.impact)}</span></td>
            <td style="max-width:260px;overflow:hidden;text-overflow:ellipsis">${esc(i.title)}</td>
            <td style="font-family:var(--mono);font-size:0.72rem;color:var(--muted)">${relativeTime(i.started_at)}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

export function bindDetail(root, data) {
  root.querySelector("#health-grid")?.addEventListener("click", (e) => {
    const tile = e.target.closest(".health-tile");
    if (!tile) return;
    const p = (data.providers || []).find((x) => x.provider === tile.dataset.provider);
    if (p) openDrawer(p.name || p.provider, renderKvList(p));
  });

  const feedFilter = root.querySelector("#incident-provider-filter");
  feedFilter?.addEventListener("change", (e) => {
    const feed = root.querySelector("#incident-feed-wrap");
    const active = (data.incidents || []).filter((i) => String(i.status).toLowerCase() !== "resolved");
    if (feed) feed.innerHTML = renderIncidentRows(active, e.target.value);
  });

  root.querySelector("#incident-feed-wrap")?.addEventListener("click", (e) => {
    const tr = e.target.closest("tr[data-incident-id]");
    if (!tr) return;
    const inc = (data.incidents || []).find((x) => x.id === tr.dataset.incidentId);
    if (inc) openDrawer("Incident details", renderKvList(inc));
  });

  mountTable({ config: tableConfig(data), tableState: state.table });
}

export function tableConfig(data) {
  const incidents = data.incidents || [];
  return {
    rows: incidents,
    rowId: (r, i) => r.id || `inc-${i}`,
    columns: [
      { key: "provider", label: "provider" },
      { key: "title", label: "title" },
      { key: "status", label: "status" },
      { key: "impact", label: "impact" },
      { key: "affected_components", label: "affected_components" },
      { key: "started_at", label: "started_at" },
      { key: "resolved_at", label: "resolved_at" },
    ],
    format: (key, val) => {
      if (key === "provider") return `<span class="pill pill-accent">${esc(val)}</span>`;
      if (key === "status") return `<span class="pill ${val === "resolved" ? "pill-ok" : "pill-warn"}">${esc(val)}</span>`;
      if (key === "impact") return `<span class="pill ${val === "critical" || val === "major" ? "pill-err" : val === "minor" ? "pill-warn" : "pill-muted"}">${esc(val)}</span>`;
      if (key === "title") return esc(String(val || "").slice(0, 80));
      if (key === "affected_components") {
        const arr = Array.isArray(val) ? val : [];
        return arr.length
          ? arr.map((c) => `<span class="pill pill-muted" style="margin-right:4px">${esc(c)}</span>`).join("")
          : "—";
      }
      if (key.endsWith("_at")) return `<span style="font-family:var(--mono);font-size:0.73rem;color:var(--muted)">${val ? esc(val) : "—"}</span>`;
      return esc(val);
    },
    filters: [
      { id: "provider", label: "All providers", apply: (rows, val) => rows.filter((r) => r.provider === val) },
      { id: "status", label: "All statuses", apply: (rows, val) => rows.filter((r) => r.status === val) },
    ],
    csvName: "incidents.csv",
    rowDetail: (row) => row,
  };
}

export function overviewStats(data) {
  const el = document.getElementById("hs-cloud");
  if (!el) return;
  const ok = data.providers.filter((p) => String(p.status).toLowerCase() === "operational").length;
  el.textContent = `${ok}/${data.providers.length}`;
}