import { esc } from "../core/utils.js";

export function renderNav(repos, activeSlug) {
  const nav = document.getElementById("top-nav");
  const items = [
    { href: "#/", label: "Overview", title: "Overview", slug: "" },
    ...repos.map((r) => ({
      href: `#/${r.config.slug}`,
      label: r.config.navLabel || r.config.title,
      title: r.config.title,
      slug: r.config.slug,
    })),
  ];
  nav.innerHTML = items
    .map(
      (i) =>
        `<a class="nav-link ${activeSlug === i.slug ? "active" : ""}" ` +
        `href="${i.href}" title="${esc(i.title)}">${esc(i.label)}</a>`
    )
    .join("");

  updateNavFade();
}

export function updateNavFade() {
  const nav = document.getElementById("top-nav");
  if (!nav) return;
  const scrollable = nav.scrollWidth > nav.clientWidth + 1;
  nav.classList.toggle("scrollable", scrollable);
}