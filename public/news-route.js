function trustedNewsUrl(value) {
  try {
    const url = new URL(String(value || ""));
    if (url.protocol !== "https:" || !["ge.globo.com", "globoesporte.globo.com"].includes(url.hostname.toLowerCase())) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function hash(value) {
  let result = 2166136261;
  for (const character of value) {
    result ^= character.charCodeAt(0);
    result = Math.imul(result, 16777619);
  }
  return (result >>> 0).toString(36);
}

export function newsArticlePath(item) {
  const sourceUrl = trustedNewsUrl(item?.url || item?.id);
  if (!sourceUrl) return "/#news-view";
  const titleSlug = String(item?.title || "noticia")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 54) || "noticia";
  return `/noticias/${titleSlug}-${hash(sourceUrl)}`;
}

export function findNewsArticle(items, slug) {
  if (!/^[a-z0-9-]{1,80}$/i.test(String(slug || ""))) return null;
  return (Array.isArray(items) ? items : []).find(item => newsArticlePath(item).split("/").at(-1) === slug) || null;
}

export function newsSlugFromPath(pathname) {
  const match = String(pathname || "").match(/^\/noticias\/([a-z0-9-]{1,80})\/?$/i);
  return match?.[1] || null;
}
