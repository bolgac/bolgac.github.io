/* ==========================================================================
   Repository module template
   --------------------------------------------------------------------------
   Bu dosya örnek/şablondur ve `repos/index.js` tarafından import edilmez.
   Yeni bir repo eklemek için:
     1. Bu dosyayı `js/repos/<slug>.js` olarak kopyala
     2. Aşağıdaki 7 export'u doldur
     3. `js/repos/index.js`'e import + REPOS dizisine ekle

   Her repo modülü 7 opsiyonel/zorunlu export sağlar:
     - config             (zorunlu)  metadata
     - load()             (zorunlu)  dataset yükleyici
     - detailBody()       (zorunlu)  repo sayfası HTML'i
     - bindDetail()       (zorunlu)  detailBody sonrası event bağlama
     - tableConfig()      (zorunlu)  generic tablo yapılandırması
     - overviewPreview()  (opsiyonel) overview kartındaki mini önizleme
     - overviewStats()    (opsiyonel) hero-side'daki bir KPI'ı doldurma
   ========================================================================== */

import { fetchJson } from "../core/api.js";
import { esc, toNum, fmtInt, fmtNum, fmtPrice, fmtCompactUsd, relativeTime } from "../core/utils.js";
import { mountTable } from "../ui/table.js";
import { openDrawer, renderKvList } from "../ui/drawer.js";
import { state, resetTableState } from "../core/state.js";


/* --------------------------------------------------------------------------
   1. config — metadata & routing
   -------------------------------------------------------------------------- */

export const config = {
  // GitHub repo slug. Raw URL'lerde kullanılır:
  // https://raw.githubusercontent.com/bolgac/<slug>/main/<path>
  slug: "my-new-repo",

  // Navbar + overview kartı + detail header'da görünen başlık (Title Case).
  title: "My New Repo",

  // Overview kartının üstündeki küçük etiket (uppercase CSS ile gösterilir).
  eyebrow: "Category Label",

  // Vurgu rengi. Geçerli değerler: sky | mint | amber | violet | rose
  accent: "sky",

  // Kart sağ üstündeki küçük rozet + detail meta satırı.
  cadence: "Every 6h",
  rule: "Diff-only updates",
  sources: "Upstream source description (comma-separated)",

  // Overview kartı + detail header'da görünen açıklama.
  description: "One-sentence summary of what this archive contains.",

  // Raw Data Endpoints tablosunda ve detail header'daki butonlarda kullanılır.
  // İlk JSON (primary: true) → "Raw JSON" butonu
  // İlk CSV  (primary: true) → "Raw CSV" butonu
  // Kalanlar sadece Raw Data Endpoints tablosunda listelenir.
  datasets: [
    { path: "data/foo.json", label: "foo.json", format: "JSON", primary: true },
    { path: "data/foo.csv",  label: "foo.csv",  format: "CSV",  primary: true },
    // Ekstra dosyalar (opsiyonel):
    // { path: "data/extra.json", label: "extra.json", format: "JSON" },
  ],
};


/* --------------------------------------------------------------------------
   2. load() — fetch & normalize
   -------------------------------------------------------------------------- */

export async function load() {
  // fetchJson(slug, path) → JSON objesi. Cache'lenir (aynı path tekrar çekilmez).
  // Birden fazla dosya gerekiyorsa Promise.all kullan.
  const payload = await fetchJson(config.slug, "data/foo.json");

  // Pipeline'dan hangi zaman alanı geliyorsa onu kullan.
  // updated_at | checked_at | generated_at | timestamp
  return {
    updatedAt: payload.updated_at || payload.generated_at,
    // Ana liste: pipeline hangi key altında yayınlıyorsa onu normalize et.
    rows: payload.items || payload.records || payload.chains || [],
    // Ek veriler (ör. incidents, protocols, summary) opsiyonel olarak eklenebilir.
    // extra: payload.extra || [],
  };
}


/* --------------------------------------------------------------------------
   3. overviewPreview() — opsiyonel
   -------------------------------------------------------------------------- */

// Overview sayfasındaki repo kartının "repo-preview" alanına mini HTML döner.
// Boş bırakılırsa kartta "Loading preview…" metni kalır — bu yüzden yazmak iyi.
export function overviewPreview(data) {
  const top = [...data.rows].slice(0, 3);
  if (!top.length) return `<div class="empty-state" style="padding:14px">No records</div>`;

  return top.map((r) => `
    <div class="mini-model-row">
      <span class="m">${esc(r.name || r.symbol || r.id || "—")}</span>
      <span class="p">${esc(fmtNum(toNum(r.value ?? r.tvl_usd ?? r.latency_ms))) }</span>
    </div>
  `).join("");
}


/* --------------------------------------------------------------------------
   4. overviewStats() — opsiyonel
   -------------------------------------------------------------------------- */

// Overview hero-side'daki bir .hero-stat .v elementini doldurur.
// Yalnızca overview.js'de ilgili id varsa çalışır (ör. #hs-mine).
// overview.js'de <div class="hero-stat"><div class="k">My Metric</div>
//   <div class="v" id="hs-mine">…</div></div> eklenmeli.
export function overviewStats(data) {
  const el = document.getElementById("hs-mine");
  if (el) el.textContent = fmtInt(data.rows.length);
}


/* --------------------------------------------------------------------------
   5. detailBody() — repo sayfası HTML'i
   -------------------------------------------------------------------------- */

// `data`: load() çıktısı
// `ctx`: { repo, data, rawUrl(path), ghUrl(), rerenderBody() }
//   - rawUrl(path) → repo'nun raw.githubusercontent.com URL'i
//   - ghUrl()       → repo'nun GitHub URL'i
//   - rerenderBody() → detailBody + bindDetail zincirini yeniden çalıştırır
//                      (alt sekme / granularity toggle gibi durumlarda kullan)
//
// ZORUNLU id'ler (mountTable bunları arar):
//   - #main-table-wrap : generic tablonun container'ı
//   - #table-meta      : "N / M rows" metni
//   - #table-search    : arama input'u
//   - #btn-download-csv: CSV indirme butonu (opsiyonel)
//   - #table-filter-<id>: her filter için select (tableConfig'deki id'lerle eşleşmeli)
export function detailBody(data, ctx) {
  const rows = data.rows || [];
  return `
    <div class="kpi-strip">
      <div class="kpi-card"><div class="k">Rows</div><div class="v">${fmtInt(rows.length)}</div><div class="s">tracked records</div></div>
      <div class="kpi-card"><div class="k">Updated</div><div class="v" style="font-size:1rem">${esc(relativeTime(data.updatedAt))}</div><div class="s">${esc(data.updatedAt || "—")}</div></div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <div class="panel-title">All Records</div>
          <div class="panel-sub">${fmtInt(rows.length)} rows</div>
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
          <select class="select" id="table-filter-type">
            <option value="">All types</option>
            <option value="a">Type A</option>
            <option value="b">Type B</option>
          </select>
        </div>
        <div class="toolbar-meta" id="table-meta"></div>
      </div>
      <div class="table-card" id="main-table-wrap"></div>
    </div>
  `;
}


/* --------------------------------------------------------------------------
   6. bindDetail() — event bağlama
   -------------------------------------------------------------------------- */

// detailBody yazıldıktan HEMEN SONRA çağrılır.
// Subview/granularity gibi durumlarda `ctx.rerenderBody()` çağır → detailBody + bindDetail zinciri yeniden çalışır.
// Tablo için her zaman: mountTable({ config: tableConfig(data), tableState: state.table })
export function bindDetail(root, data, ctx) {
  // Özel event örnekleri (opsiyonel):
  // root.querySelector("#my-button")?.addEventListener("click", () => { ... });
  //
  // Drawer örneği:
  // root.querySelector("#my-list")?.addEventListener("click", (e) => {
  //   const row = ...;
  //   openDrawer(row.name, renderKvList(row));
  // });

  mountTable({ config: tableConfig(data), tableState: state.table });
}


/* --------------------------------------------------------------------------
   7. tableConfig() — generic tablo yapılandırması
   -------------------------------------------------------------------------- */

// rows     : tablonun ham verisi
// rowId    : her satır için benzersiz string id (data-row-id attribute)
// columns  : [{ key, label }] → başlık sırası + sıralama anahtarları
// format   : (key, val, row) → hücre HTML'i (esc() kullanmayı unutma)
// filters  : [{ id, label, apply(rows, value) }] → her biri #table-filter-<id> elementini arar
// csvName  : indirilen CSV dosyasının adı
// rowDetail: (row) => drawer'da gösterilecek obje (KV listesi olarak render edilir)
export function tableConfig(data) {
  return {
    rows: data.rows || [],
    rowId: (r, i) => r.id || `row-${i}`,
    columns: [
      { key: "name",  label: "name" },
      { key: "type",  label: "type" },
      { key: "value", label: "value" },
    ],
    format: (key, val) => {
      if (key === "name")  return `<span style="font-family:var(--mono);font-weight:600">${esc(val)}</span>`;
      if (key === "type")  return `<span class="pill pill-accent">${esc(val)}</span>`;
      if (key === "value") return `<span style="font-family:var(--mono)">${esc(fmtNum(toNum(val)))}</span>`;
      return esc(val);
    },
    filters: [
      {
        id: "type",
        label: "All types",
        apply: (rows, val) => rows.filter((r) => r.type === val),
      },
    ],
    csvName: "my-new-repo.csv",
    rowDetail: (row) => row,
  };
}