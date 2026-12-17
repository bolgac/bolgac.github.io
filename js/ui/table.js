import { esc, toNum, debounce } from "../core/utils.js";
import { openDrawer, renderKvList } from "./drawer.js";
import { toast } from "./toast.js";

export function mountTable({ config, tableState }) {
  const wrap = document.getElementById("main-table-wrap");
  const meta = document.getElementById("table-meta");
  const search = document.getElementById("table-search");
  const dlBtn = document.getElementById("btn-download-csv");
  if (!wrap) return { refresh() {} };

  function refresh() {
    const q = (tableState.query || "").trim().toLowerCase();
    let rows = config.rows.slice();

    for (const f of config.filters || []) {
      const val = tableState.filters[f.id];
      if (val) rows = f.apply(rows, val);
    }
    if (q) rows = rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q));

    if (tableState.sortKey) {
      const k = tableState.sortKey;
      const dir = tableState.sortAsc ? 1 : -1;
      rows = [...rows].sort((a, b) => {
        const va = a?.[k], vb = b?.[k];
        if (va === vb) return 0;
        if (va == null) return 1;
        if (vb == null) return -1;
        const na = toNum(va), nb = toNum(vb);
        if (na !== null && nb !== null) return (na - nb) * dir;
        return String(va).localeCompare(String(vb)) * dir;
      });
    }

    if (meta) meta.textContent = `${rows.length} / ${config.rows.length} rows`;

    if (!rows.length) {
      wrap.innerHTML = `<div class="empty-state">No matching rows.</div>`;
      return;
    }

    wrap.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            ${config.columns.map((c) => {
              const active = tableState.sortKey === c.key;
              const ind = active ? (tableState.sortAsc ? "↑" : "↓") : "";
              return `<th data-sort="${esc(c.key)}">${esc(c.label)}${active ? ` <span class="sort-ind">${ind}</span>` : ""}</th>`;
            }).join("")}
          </tr>
        </thead>
        <tbody>
          ${rows.slice(0, 300).map((row, i) => {
            const id = config.rowId ? config.rowId(row, i) : String(i);
            return `<tr data-row-id="${esc(id)}">
              ${config.columns.map((c) => `<td>${config.format(c.key, row[c.key], row)}</td>`).join("")}
            </tr>`;
          }).join("")}
        </tbody>
      </table>
    `;
    wrap._rows = rows;
  }

  search?.addEventListener("input", debounce((e) => {
    tableState.query = e.target.value || "";
    refresh();
  }, 120));

  for (const f of config.filters || []) {
    const el = document.getElementById(`table-filter-${f.id}`);
    el?.addEventListener("change", (e) => {
      tableState.filters[f.id] = e.target.value;
      refresh();
    });
  }

  dlBtn?.addEventListener("click", () => {
    downloadCsv(config.rows, config.columns.map((c) => c.key), config.csvName || "data.csv");
  });

  wrap.addEventListener("click", (e) => {
    const th = e.target.closest("th[data-sort]");
    if (th) {
      const key = th.dataset.sort;
      if (tableState.sortKey === key) tableState.sortAsc = !tableState.sortAsc;
      else { tableState.sortKey = key; tableState.sortAsc = true; }
      refresh();
      return;
    }
    const tr = e.target.closest("tr[data-row-id]");
    if (tr && config.rowDetail) {
      const rows = wrap._rows || [];
      const rowId = config.rowId || ((r, i) => String(i));
      const row = rows.find((r, i) => rowId(r, i) === tr.dataset.rowId);
      if (row) openDrawer("Record details", renderKvList(config.rowDetail(row)));
    }
  });

  refresh();
  return { refresh };
}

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
  for (const row of rows) lines.push(columns.map((c) => escCsv(row[c])).join(","));
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
  toast(`Downloaded ${filename}`);
}