import { fetchJson } from "../core/api.js";
import { esc, toNum, fmtInt, fmtCompactUsd, fmtNum } from "../core/utils.js";
import { mountTable } from "../ui/table.js";
import { state, resetTableState } from "../core/state.js";

export const config = {
  slug: "defi-tvl-growth-archive",
  navLabel: "DeFi TVL",
  title: "DeFi TVL & Growth Archive",
  eyebrow: "On-chain Liquidity",
  accent: "violet",
  cadence: "Daily",
  rule: "Threshold update",
  sources: "DefiLlama public endpoints",
  description: "Total value locked and 1d/7d growth metrics across chains and the top 100 DeFi protocols, with category-level breakdowns.",
  datasets: [
    { path: "data/chains.json", label: "chains.json", format: "JSON", primary: true },
    { path: "data/chains.csv", label: "chains.csv", format: "CSV", primary: true },
    { path: "data/protocols.json", label: "protocols.json", format: "JSON" },
    { path: "data/summary.json", label: "summary.json", format: "JSON" },
  ],
};

export async function load() {
  const [chains, protocols, summary] = await Promise.all([
    fetchJson(config.slug, "data/chains.json"),
    fetchJson(config.slug, "data/protocols.json"),
    fetchJson(config.slug, "data/summary.json"),
  ]);
  return {
    updatedAt: (chains.chains && chains.chains[0] && chains.chains[0].updated_at) || new Date().toISOString(),
    chains: chains.chains || [],
    protocols: protocols.protocols || [],
    categories: summary.category_breakdown || [],
  };
}

export function overviewPreview(data) {
  const top = [...data.chains].filter((c) => toNum(c.tvl_usd) !== null)
    .sort((a, b) => toNum(b.tvl_usd) - toNum(a.tvl_usd)).slice(0, 3);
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

export function overviewStats(data) {
  const el = document.getElementById("hs-tvl");
  if (!el) return;
  const total = data.chains.reduce((s, c) => s + (toNum(c.tvl_usd) || 0), 0);
  el.textContent = fmtCompactUsd(total);
}

export function detailBody(data) {
  const sub = state.subview || "chains";
  const chains = data.chains || [];
  const protocols = data.protocols || [];
  const categories = data.categories || [];

  const totalChainTvl = chains.reduce((s, c) => s + (toNum(c.tvl_usd) || 0), 0);
  const topChain = [...chains].sort((a, b) => (toNum(b.tvl_usd) || 0) - (toNum(a.tvl_usd) || 0))[0];
  const topProtocol = [...protocols].sort((a, b) => (toNum(b.tvl_usd) || 0) - (toNum(a.tvl_usd) || 0))[0];
  const chg7 = chains.map((c) => toNum(c.change_7d_pct)).filter((v) => v !== null);
  const avg7d = chg7.length ? chg7.reduce((s, v) => s + v, 0) / chg7.length : null;

  const topChains = [...chains].filter((c) => toNum(c.tvl_usd) !== null)
    .sort((a, b) => toNum(b.tvl_usd) - toNum(a.tvl_usd)).slice(0, 10);
  const maxChainTvl = Math.max(...topChains.map((c) => toNum(c.tvl_usd)), 1);

  const topProtocols = [...protocols].filter((p) => toNum(p.tvl_usd) !== null)
    .sort((a, b) => toNum(b.tvl_usd) - toNum(a.tvl_usd)).slice(0, 10);
  const maxProtoTvl = Math.max(...topProtocols.map((p) => toNum(p.tvl_usd)), 1);

  const sortedCategories = [...categories].sort((a, b) => (toNum(b.tvl_usd) || 0) - (toNum(a.tvl_usd) || 0));
  const maxCatTvl = Math.max(...sortedCategories.map((c) => toNum(c.tvl_usd)), 1);

  const protocolCategories = [...new Set(protocols.map((p) => p.category).filter(Boolean))].sort();

  return `
    <div class="kpi-strip">
      <div class="kpi-card"><div class="k">Total chain TVL</div><div class="v">${fmtCompactUsd(totalChainTvl)}</div><div class="s">${chains.length} chains tracked</div></div>
      <div class="kpi-card"><div class="k">Top chain</div><div class="v">${topChain ? esc(topChain.name) : "—"}</div><div class="s">${topChain ? fmtCompactUsd(toNum(topChain.tvl_usd)) : "—"}</div></div>
      <div class="kpi-card"><div class="k">Top protocol</div><div class="v">${topProtocol ? esc(topProtocol.name) : "—"}</div><div class="s">${topProtocol ? fmtCompactUsd(toNum(topProtocol.tvl_usd)) : "—"}</div></div>
      <div class="kpi-card"><div class="k">Avg 7d change</div><div class="v" style="color:${(avg7d || 0) >= 0 ? "var(--emerald)" : "var(--rose)"}">${avg7d !== null ? (avg7d > 0 ? "+" : "") + avg7d.toFixed(2) + "%" : "—"}</div><div class="s">across chains</div></div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div><div class="panel-title">Explore</div><div class="panel-sub">Chains · Protocols · Category breakdown</div></div>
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
                  <div class="tvl-top"><span class="tvl-name"><span class="tvl-rank">#${idx + 1}</span>${esc(c.name)}</span><span class="spectrum-sub">${c.dominance_pct !== undefined ? (toNum(c.dominance_pct) || 0).toFixed(1) + "% dom" : ""}</span></div>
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
                  <div class="tvl-top"><span class="tvl-name"><span class="tvl-rank">#${idx + 1}</span>${esc(p.name)}</span><span class="spectrum-sub">${esc(p.category || "")}</span></div>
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
                  <div class="tvl-top"><span class="tvl-name"><span class="tvl-rank">#${idx + 1}</span>${esc(c.category)}</span><span class="spectrum-sub">${c.dominance_pct !== undefined ? (toNum(c.dominance_pct) || 0).toFixed(1) + "% dom" : ""}</span></div>
                  <div class="tvl-track"><div style="width:${pct}%"></div></div>
                </div>
                <div class="tvl-right">
                  <div class="tvl-amount">${fmtCompactUsd(tvl)}</div>
                  <div class="tvl-changes">${c1 !== null ? `<span class="chg ${c1 >= 0 ? "pos" : "neg"}">${c1 >= 0 ? "+" : ""}${c1.toFixed(1)}% 1d</span>` : ""}</div>
                </div>
              </div>
            `;
          }).join("")}
        </div>
      `}
    </div>

    <div class="panel">
      <div class="panel-head">
        <div><div class="panel-title">Dataset Table</div><div class="panel-sub">${sub === "chains" ? "All chains" : sub === "protocols" ? "Top 100 protocols" : "Category breakdown"}</div></div>
        <div class="panel-tools"><button class="btn btn-sm" id="btn-download-csv">Download CSV</button></div>
      </div>
      <div class="toolbar">
        <div class="toolbar-left">
          <div class="search-box">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
            <input type="search" id="table-search" placeholder="Filter…" />
          </div>
          ${sub === "protocols" ? `
            <select class="select" id="table-filter-category">
              <option value="">All categories</option>
              ${protocolCategories.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}
            </select>
          ` : ""}
        </div>
        <div class="toolbar-meta" id="table-meta"></div>
      </div>
      <div class="table-card" id="main-table-wrap"></div>
    </div>
  `;
}

export function bindDetail(root, data, ctx) {
  root.querySelector("#defi-subview-toggle")?.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-subview]");
    if (!btn) return;
    state.subview = btn.dataset.subview;
    resetTableState();
    ctx.rerenderBody();
  });
  mountTable({ config: tableConfig(data), tableState: state.table });
}

export function tableConfig(data) {
  const sub = state.subview || "chains";
  if (sub === "protocols") {
    return {
      rows: data.protocols || [],
      rowId: (r, i) => r.protocol || `p-${i}`,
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
      filters: [
        { id: "category", label: "All categories", apply: (rows, val) => rows.filter((r) => r.category === val) },
      ],
      csvName: "protocols.csv",
      rowDetail: (row) => row,
    };
  }
  if (sub === "categories") {
    return {
      rows: data.categories || [],
      rowId: (r, i) => r.category || `c-${i}`,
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
      filters: [],
      csvName: "categories.csv",
      rowDetail: (row) => row,
    };
  }
  return {
    rows: data.chains || [],
    rowId: (r, i) => r.chain || `ch-${i}`,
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
    filters: [],
    csvName: "chains.csv",
    rowDetail: (row) => row,
  };
}