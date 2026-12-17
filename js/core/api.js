const GITHUB_USER = "bolgac";
const cache = new Map();

export function rawUrl(slug, path) {
  return `https://raw.githubusercontent.com/${GITHUB_USER}/${slug}/main/${path}`;
}

export function ghUrl(slug) {
  return `https://github.com/${GITHUB_USER}/${slug}`;
}

export async function fetchJson(slug, path) {
  const key = `${slug}/${path}`;
  if (cache.has(key)) return cache.get(key);
  const res = await fetch(`${rawUrl(slug, path)}?t=${Math.floor(Date.now() / 60000)}`);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
  const data = await res.json();
  cache.set(key, data);
  return data;
}