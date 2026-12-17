import { esc } from "../core/utils.js";

export function renderNav(repos, activeSlug) {
  const nav = document.getElementById("top-nav");
  const items = [
    { href: "#/", label: "Overview", slug: "" },
    ...repos.map((r) => ({ href: `#/${r.config.slug}`, label: r.config.title, slug: r.config.slug })),
  ];
  nav.innerHTML = items
    .map((i) => `<a class="nav-link ${activeSlug === i.slug ? "active" : ""}" href="${i.href}">${esc(i.label)}</a>`)
    .join("");
}