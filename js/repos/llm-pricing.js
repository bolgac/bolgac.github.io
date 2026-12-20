import { fetchJson } from "../core/api.js";
import { esc, toNum, fmtInt, fmtPrice } from "../core/utils.js";
import { mountTable } from "../ui/table.js";
import { state } from "../core/state.js";

export const config = {
  slug: "ai-llm-pricing-tracker",
  navLabel: "LLM Pricing",
  title: "AI LLM Pricing Tracker",
  eyebrow: "LLM Economics",
  accent: "sky",
  cadence: "Every 12h",
  rule: "Diff-only updates",
  sources: "OpenRouter public catalog & provider pricing metadata",
  description: "Normalized per-1M-token input, output, and cached-input API pricing across LLM providers, with context window and output limits.",
  datasets: [
    { path: "data/models.json", label: "models.json", format: "JSON", primary: true },
    { path: "data/models.csv", label: "models.csv", format: "CSV", primary: true },
  ],
};

export async function load() {
  const payload = await fetchJson(config.slug, "data/models.json");
  return { updatedAt: payload.updated_at, models: payload.models || [] };
}

export function overviewPreview(data) {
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

export function overviewStats(data) {
  const el = document.getElementById("hs-models");
  if (el) el.textContent = fmtInt(data.models.length);
}

export function detailBody(data) {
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
    return {
      provider: p, count: list.length,
      avgIn: ins.length ? ins.reduce((s, v) => s + v, 0) / ins.length : null,
      avgOut: outs.length ? outs.reduce((s, v) => s + v, 0) / outs.length : null,
    };
  }).sort((a, b) => b.count - a.count);

  return `
    <div class="kpi-strip">
      <div class="kpi-card"><div class="k">Models tracked</div><div class="v">${fmtInt(models.length)}</div><div class="s">across ${providers.length} providers</div></div>
      <div class="kpi-card"><div class="k">Cheapest input</div><div class="v">${cheapest[0] ? fmtPrice(toNum(cheapest[0].input_price_per_1m)) : "—"}</div><div class="s">${cheapest[0] ? esc(cheapest[0].provider + " / " + cheapest[0].model) : "—"}</div></div>
      <div class="kpi-card"><div class="k">Median input</div><div class="v">${medianInput !== null ? fmtPrice(medianInput) : "—"}</div><div class="s">per 1M tokens</div></div>
      <div class="kpi-card"><div class="k">Highest input</div><div class="v">${inputVals.length ? fmtPrice(inputVals[inputVals.length - 1]) : "—"}</div><div class="s">most expensive tier</div></div>
    </div>

    <div class="two-col">
      <div class="panel">
        <div class="panel-head"><div><div class="panel-title">Price Spectrum</div><div class="panel-sub">10 most affordable models · input price per 1M tokens</div></div></div>
        <div class="spectrum">
          ${topCheap.map((m) => {
            const price = toNum(m.input_price_per_1m);
            const pct = Math.max(4, Math.round((price / maxPrice) * 100));
            return `
              <div class="spectrum-row">
                <div class="spectrum-main">
                  <div class="spectrum-top"><span class="spectrum-name">${esc(m.provider)} / ${esc(m.model)}</span><span class="spectrum-sub">${m.context_window ? fmtInt(m.context_window) + " ctx" : ""}</span></div>
                  <div class="spectrum-track"><div style="width:${pct}%"></div></div>
                </div>
                <div class="spectrum-val">${fmtPrice(price)}</div>
              </div>
            `;
          }).join("")}
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><div><div class="panel-title">Provider Breakdown</div><div class="panel-sub">Model count &amp; average pricing by provider</div></div></div>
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
        <div><div class="panel-title">All Models</div><div class="panel-sub">${fmtInt(models.length)} models · filter by provider, search, and sort</div></div>
        <div class="panel-tools"><button class="btn btn-sm" id="btn-download-csv">Download CSV</button></div>
      </div>
      <div class="toolbar">
        <div class="toolbar-left">
          <div class="search-box">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
            <input type="search" id="table-search" placeholder="Filter models…" />
          </div>
          <select class="select" id="table-filter-provider">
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

export function bindDetail(root, data) {
  mountTable({ config: tableConfig(data), tableState: state.table });
}

export function tableConfig(data) {
  return {
    rows: data.models || [],
    rowId: (r, i) => r.id || `m-${i}`,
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
    filters: [
      { id: "provider", label: "All providers", apply: (rows, val) => rows.filter((r) => r.provider === val) },
    ],
    csvName: "models.csv",
    rowDetail: (row) => row,
  };
}