import { REPOS, findRepo } from "./repos/index.js";
import { renderNav, updateNavFade } from "./ui/nav.js";   // ← updateNavFade eklendi
import { initDrawer } from "./ui/drawer.js";
import { renderOverview } from "./views/overview.js";
import { renderRepoPage } from "./views/repo-page.js";
import { state, resetRepoState } from "./core/state.js";

function route() {
  const hash = window.location.hash.replace(/^#\/?/, "").split("?")[0].trim();
  state.route = hash;
  resetRepoState();

  renderNav(REPOS, hash);

  const app = document.getElementById("app");
  if (!hash) {
    state.repo = null;
    state.data = null;
    renderOverview(app);
    return;
  }
  const repo = findRepo(hash);
  if (!repo) { window.location.hash = "#/"; return; }
  state.repo = repo;
  renderRepoPage(app, repo);
}

window.addEventListener("hashchange", route);
window.addEventListener("resize", updateNavFade);         // ← yeni
window.addEventListener("DOMContentLoaded", () => {
  initDrawer();
  route();
});