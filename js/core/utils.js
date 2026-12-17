export function esc(v) {
  return String(v ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export function toNum(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const cleaned = v.replace(/[$,%\s,]/g, "");
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export function fmtInt(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return Math.round(n).toLocaleString("en-US");
}

export function fmtNum(n, digits = 2) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function fmtUsd(n, digits = 2) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return "$" + n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function fmtCompactUsd(n) {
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

export function fmtPrice(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  if (n >= 100) return "$" + n.toFixed(2);
  if (n >= 1) return "$" + n.toFixed(4);
  return "$" + n.toFixed(6);
}

export function relativeTime(iso) {
  if (!iso) return "—";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return iso;
  const diff = Math.max(0, Date.now() - t);
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export function debounce(fn, ms = 180) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

export function statusDotClass(status) {
  const s = String(status || "").toLowerCase();
  if (s === "operational") return "ok";
  if (s === "degraded_performance" || s === "maintenance") return "warn";
  if (s === "unknown") return "muted";
  return "err";
}

export function statusPillClass(status) {
  const s = String(status || "").toLowerCase();
  if (s === "operational") return "pill-ok";
  if (s === "degraded_performance" || s === "maintenance") return "pill-warn";
  if (s === "unknown") return "pill-muted";
  return "pill-err";
}