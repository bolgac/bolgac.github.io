import { rawUrl, ghUrl } from "../core/api.js";
import { esc, relativeTime } from "../core/utils.js";
import { state } from "../core/state.js";
import { copyText } from "../ui/toast.js";

export async function renderRepoPage(app, repo) {
  const { config } = repo;
  const primaryJson =
    config.datasets.find((d) => d.format === "JSON" && d.primary) || config.datasets[0];
  const primaryCsv =
    config.datasets.find((d) => d.format === "CSV" && d.primary) ||
    config.datasets.find((d) => d.format === "CSV");

  const jsonUrl = rawUrl(config.slug, primaryJson.path);
  const csvUrl = primaryCsv ? rawUrl(config.slug, primaryCsv.path) : null;

  app.innerHTML = `
    <div class="detail-head" data-accent="${config.accent}">
      <a class="back-link" href="#/">← All archives</a>
      <div class="detail-title-row">
        <div>
          <div class="repo-eyebrow" style="color:var(--accent)">${esc(config.eyebrow)}</div>
          <h1>${esc(config.title)}</h1>
          <div class="detail-slug">${esc(config.slug)}</div>
        </div>
        <div class="detail-actions">
          <button class="btn btn-sm" id="btn-copy-json">Copy JSON URL</button>
          <a class="btn btn-sm" href="${jsonUrl}" target="_blank" rel="noopener">Raw JSON</a>
          ${csvUrl ? `<a class="btn btn-sm" href="${csvUrl}" target="_blank" rel="noopener">Raw CSV</a>` : ""}
          <a class="btn btn-primary btn-sm" href="${ghUrl(config.slug)}" target="_blank" rel="noopener">GitHub</a>
        </div>
      </div>
      <p class="detail-desc">${esc(config.description)}</p>
      <div class="detail-meta">
        <div class="detail-meta-item"><span class="k">Cadence</span><span class="v">${esc(config.cadence)}</span></div>
        <div class="detail-meta-item"><span class="k">Commit rule</span><span class="v">${esc(config.rule)}</span></div>
        <div class="detail-meta-item"><span class="k">Sources</span><span class="v">${esc(config.sources)}</span></div>
        <div class="detail-meta-item"><span class="k">Last update</span><span class="v" id="repo-updated">…</span></div>
      </div>
    </div>
    <div id="repo-body">
      <div class="boot"><div class="boot-spinner"></div><p>Loading ${esc(config.title)} dataset…</p></div>
    </div>
  `;

  document.getElementById("btn-copy-json").addEventListener("click", () => {
    copyText(jsonUrl, "JSON URL copied");
  });

  try {
    const data = await repo.load();
    state.data = data;

    const upd = document.getElementById("repo-updated");
    if (upd) upd.textContent = `${relativeTime(data.updatedAt)} · ${data.updatedAt || "—"}`;

    const body = document.getElementById("repo-body");

    // Context passed to detailBody/bindDetail.
    // Repos read `state` directly when they need shared table state; `ctx`
    // provides helpers and a `rerenderBody()` callback for sub-view toggles.
    const ctx = {
      repo,
      data,
      rawUrl: (path) => rawUrl(config.slug, path),
      ghUrl: () => ghUrl(config.slug),
      rerenderBody() {
        body.innerHTML = repo.detailBody(data, ctx);
        repo.bindDetail(body, data, ctx);
      },
    };

    body.innerHTML = repo.detailBody(data, ctx);
    repo.bindDetail(body, data, ctx);
  } catch (err) {
    document.getElementById("repo-body").innerHTML = `
      <div class="panel"><div class="empty-state">Failed to load dataset: ${esc(err.message)}</div></div>
    `;
  }
}