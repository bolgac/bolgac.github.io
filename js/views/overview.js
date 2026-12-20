import { REPOS } from "../repos/index.js";
import { rawUrl } from "../core/api.js";
import { esc, fmtCompactUsd, relativeTime } from "../core/utils.js";
import { copyText } from "../ui/toast.js";

export async function renderOverview(app) {
  app.innerHTML = `
    <section class="hero">
      <div class="hero-grid">
        <div>
          <div class="hero-kicker">Automated Open Data</div>
          <h1>Live infrastructure &amp; market data, <em>normalized and versioned</em>.</h1>
          <p>${REPOS.length} independent archives — AI provider health, cloud status, LLM pricing, crypto funding rates, and DeFi liquidity — refreshed on schedule and published as raw JSON &amp; CSV you can fetch from anywhere.</p>        </div>
        <div class="hero-side">
          <div class="hero-stat"><div class="k">Archives</div><div class="v">${REPOS.length}</div><div class="s">Independent pipelines</div></div>
          <div class="hero-stat"><div class="k">AI Providers</div><div class="v" id="hs-ai">…</div><div class="s">operational / total</div></div>
          <div class="hero-stat"><div class="k">Cloud Providers</div><div class="v" id="hs-cloud">…</div><div class="s">operational / total</div></div>
          <div class="hero-stat"><div class="k">LLM Models</div><div class="v" id="hs-models">…</div><div class="s">priced per 1M tokens</div></div>
          <div class="hero-stat"><div class="k">DeFi TVL</div><div class="v" id="hs-tvl">…</div><div class="s">across tracked chains</div></div>
        </div>
      </div>
    </section>

    <section class="repo-grid" id="repo-grid">
      ${REPOS.map((repo) => `
        <article class="repo-card" data-accent="${repo.config.accent}">
          <div class="repo-card-head">
            <div>
              <div class="repo-eyebrow">${esc(repo.config.eyebrow)}</div>
              <h2>${esc(repo.config.title)}</h2>
              <p class="repo-desc">${esc(repo.config.description)}</p>
            </div>
            <span class="tag">${esc(repo.config.cadence)}</span>
          </div>
          <div class="repo-preview" id="preview-${repo.config.slug}">
            <div class="empty-state" style="padding:18px">Loading preview…</div>
          </div>
          <div class="repo-card-foot">
            <span class="repo-updated" id="updated-${repo.config.slug}">…</span>
            <a class="btn btn-primary btn-sm" href="#/${repo.config.slug}">Explore archive →</a>
          </div>
        </article>
      `).join("")}
    </section>

    <section class="panel" style="margin-top:22px">
      <div class="panel-head">
        <div>
          <div class="panel-title">Raw Data Endpoints</div>
          <div class="panel-sub">Fetch any feed directly — no keys, no auth, no rate limits from our side</div>
        </div>
      </div>
      <div class="table-card" style="max-height:none">
        <table class="data-table">
          <thead><tr><th>Archive</th><th>Dataset</th><th>Format</th><th>Endpoint</th><th></th></tr></thead>
          <tbody>
            ${REPOS.flatMap((repo) =>
              repo.config.datasets.map((ds) => {
                const url = rawUrl(repo.config.slug, ds.path);
                return `
                  <tr data-url="${esc(url)}">
                    <td style="color:var(--text);font-weight:500">${esc(repo.config.title)}</td>
                    <td><code style="font-family:var(--mono);font-size:0.75rem">${esc(ds.label)}</code></td>
                    <td><span class="pill ${ds.format === "JSON" ? "pill-accent" : "pill-ok"}">${esc(ds.format)}</span></td>
                    <td style="font-family:var(--mono);font-size:0.72rem;color:var(--muted);max-width:420px;overflow:hidden;text-overflow:ellipsis">${esc(url)}</td>
                    <td><span class="pill pill-muted">copy</span></td>
                  </tr>
                `;
              })
            ).join("")}
          </tbody>
        </table>
      </div>
    </section>
  `;

  // Copy URL on row click
  app.querySelectorAll("tr[data-url]").forEach((tr) => {
    tr.addEventListener("click", () => copyText(tr.dataset.url, "URL copied"));
  });

  // Load previews in parallel
  await Promise.all(REPOS.map(async (repo) => {
    const previewEl = document.getElementById(`preview-${repo.config.slug}`);
    const updatedEl = document.getElementById(`updated-${repo.config.slug}`);
    try {
      const data = await repo.load();
      if (previewEl && repo.overviewPreview) previewEl.innerHTML = repo.overviewPreview(data);
      if (updatedEl) updatedEl.textContent = `Updated ${relativeTime(data.updatedAt)}`;
      if (repo.overviewStats) repo.overviewStats(data);
    } catch (err) {
      if (previewEl) previewEl.innerHTML = `<div class="empty-state" style="padding:16px">Preview unavailable (${esc(err.message)})</div>`;
      if (updatedEl) updatedEl.textContent = "Unavailable";
    }
  }));
}