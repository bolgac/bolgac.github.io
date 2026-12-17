import { esc } from "../core/utils.js";

export function openDrawer(title, html) {
  const d = document.getElementById("drawer");
  const bd = document.getElementById("drawer-backdrop");
  document.getElementById("drawer-title").textContent = title;
  document.getElementById("drawer-body").innerHTML = html;
  d.classList.add("open");
  d.setAttribute("aria-hidden", "false");
  bd.hidden = false;
}

export function closeDrawer() {
  const d = document.getElementById("drawer");
  const bd = document.getElementById("drawer-backdrop");
  d.classList.remove("open");
  d.setAttribute("aria-hidden", "true");
  bd.hidden = true;
}

export function renderKvList(obj) {
  const rows = Object.entries(obj || {})
    .map(([k, v]) => {
      const display = v === null || v === undefined ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v);
      return `<div class="kv-row"><span class="kv-k">${esc(k)}</span><span class="kv-v">${esc(display)}</span></div>`;
    })
    .join("");
  return `<div class="kv-list">${rows}</div>`;
}

export function initDrawer() {
  document.getElementById("drawer-close").addEventListener("click", closeDrawer);
  document.getElementById("drawer-backdrop").addEventListener("click", closeDrawer);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDrawer(); });
}