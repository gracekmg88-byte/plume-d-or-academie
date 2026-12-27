// Rendu à la demande des pages référencées — exécuté par les Cloudflare Pages Functions
// (dossier functions/ à la racine du dépôt). Code Worker : fetch, caches, crypto.subtle.
//
// Pourquoi : les pages prérendues au build ne connaissent que les publications existant au
// moment du dernier `git push`. Ici, chaque fiche (et le sitemap) est construite à partir des
// données actuelles de Supabase : une publication ajoutée dans l'admin est aussitôt visible
// pour Google, avec ses balises, son JSON-LD et sa place dans le sitemap.
//
// Sécurité de fonctionnement : en cas de souci (Supabase injoignable, variables absentes…),
// on rend la main à Cloudflare (`next()`), qui sert la page prérendue ou l'application.
import { parseSlugSuffix, slugify } from "../lib/slug";
import {
  AUTHOR_PROFILE_COLUMNS,
  PUBLICATION_SEO_COLUMNS,
  authorSeo,
  buildSitemapXml,
  notFoundSeo,
  publicationSeo,
  renderSeoHtml,
  type SeoAuthorProfile,
  type SeoPublication,
} from "./pageSeo";
import { isStaticSeoPath, staticPageNeedsPublications, staticPageSeo } from "./staticPages";
import { handleOai } from "./oai";

export interface EdgeEnv {
  ASSETS: { fetch: (req: Request | string) => Promise<Response> };
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}
export interface EdgeContext {
  request: Request;
  env: EdgeEnv;
  params: Record<string, string | string[]>;
  next: () => Promise<Response>;
  waitUntil: (p: Promise<unknown>) => void;
}

const PAGE_TTL = 600; // 10 min : délai maximal pour voir une modification de titre/couverture
const SITEMAP_TTL = 3600; // 1 h
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class UpstreamError extends Error {}

/** Profils auteurs (table `authors`) : facultatifs, une erreur ne doit jamais casser la page. */
async function authorProfiles(sb: Sb, query: string): Promise<SeoAuthorProfile[]> {
  try {
    return await sb<SeoAuthorProfile>("authors", `select=${AUTHOR_PROFILE_COLUMNS}&${query}`);
  } catch (e) {
    console.warn("[seo] profils auteurs indisponibles", e);
    return [];
  }
}

function supabase(env: EdgeEnv) {
  const url = (env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || "";
  if (!url || !key) return null;
  return async <T>(table: string, query: string): Promise<T[]> => {
    const r = await fetch(`${url}/rest/v1/${table}?${query}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: "application/json" },
    });
    if (!r.ok) throw new UpstreamError(`Supabase ${table} ${r.status}`);
    return (await r.json()) as T[];
  };
}
type Sb = NonNullable<ReturnType<typeof supabase>>;

async function shortHash(s: string) {
  const d = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(s));
  return [...new Uint8Array(d).slice(0, 6)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Gabarit index.html de la version actuellement en ligne (même déploiement que les fichiers JS). */
async function template(ctx: EdgeContext): Promise<string> {
  const r = await ctx.env.ASSETS.fetch(new URL("/", ctx.request.url).toString());
  if (!r.ok) throw new UpstreamError(`gabarit ${r.status}`);
  return await r.text();
}

function htmlResponse(html: string, status: number, noindex = false) {
  const headers: Record<string, string> = {
    "Content-Type": "text/html; charset=utf-8",
    // Le navigateur revalide toujours (le gabarit change à chaque mise en ligne) ;
    // la mise en cache se fait côté Cloudflare via la Cache API ci-dessous.
    "Cache-Control": "no-cache",
    "X-KMG-Render": "edge",
  };
  if (noindex || status === 404) headers["X-Robots-Tag"] = "noindex";
  return new Response(html, { status, headers });
}

/** Redirection permanente vers une adresse du site (chemin + paramètres). */
function permanentRedirect(location: string) {
  return new Response(null, { status: 301, headers: { Location: location, "Cache-Control": "no-cache" } });
}

/** Sert depuis le cache Cloudflare, sinon fabrique la réponse et la met en cache `ttl` secondes. */
async function cached(ctx: EdgeContext, key: string, ttl: number, make: () => Promise<Response>) {
  const cache = (caches as unknown as { default: Cache }).default;
  const req = new Request(key);
  const hit = await cache.match(req);
  if (hit) {
    const h = new Response(ctx.request.method === "HEAD" ? null : hit.body, hit);
    h.headers.set("Cache-Control", "no-cache");
    h.headers.set("X-KMG-Cache", "HIT");
    return h;
  }
  const res = await make();
  if (res.status === 200 || res.status === 404) {
    const copy = res.clone();
    const stored = new Response(copy.body, copy);
    stored.headers.set("Cache-Control", `public, max-age=${ttl}`);
    ctx.waitUntil(cache.put(req, stored));
  }
  // HEAD : mêmes en-têtes, sans corps (la version mise en cache garde, elle, le corps complet).
  return ctx.request.method === "HEAD" ? new Response(null, res) : res;
}

async function findPublication(sb: Sb, segment: string, raw: string): Promise<SeoPublication | null> {
  const base = `select=${PUBLICATION_SEO_COLUMNS}&is_published=eq.true&limit=1`;
  if (segment === "publication") {
    if (UUID_RE.test(raw)) {
      return (await sb<SeoPublication>("publications", `${base}&id=eq.${raw}`))[0] ?? null;
    }
    const code = raw.toUpperCase();
    if (!/^[A-Z0-9-]{3,40}$/.test(code)) return null;
    const direct = await sb<SeoPublication>("publications", `${base}&publication_number=eq.${encodeURIComponent(code)}`);
    if (direct[0]) return direct[0];
    // QR des certificats : le numéro peut n'exister que dans la table certificates.
    const cert = await sb<{ publication_id: string }>(
      "certificates",
      `select=publication_id&or=(publication_number.eq.${code},certificate_number.eq.${code})&limit=1`,
    );
    if (!cert[0]) return null;
    return (await sb<SeoPublication>("publications", `${base}&id=eq.${cert[0].publication_id}`))[0] ?? null;
  }
  const suffix = parseSlugSuffix(raw);
  if (!suffix) return null;
  const lo = `${suffix.slice(0, 6)}00-0000-0000-0000-000000000000`;
  const hi = `${suffix.slice(0, 6)}ff-ffff-ffff-ffff-ffffffffffff`;
  return (await sb<SeoPublication>("publications", `${base}&id=gte.${lo}&id=lte.${hi}`))[0] ?? null;
}

/** « / » final → même adresse sans « / » (une seule URL par page). */
function stripTrailingSlash(url: URL): Response | null {
  if (url.pathname.length > 1 && url.pathname.endsWith("/")) {
    return permanentRedirect((url.pathname.replace(/\/+$/, "") || "/") + url.search);
  }
  return null;
}

function param(ctx: EdgeContext, name: string) {
  const v = ctx.params[name];
  return decodeURIComponent(Array.isArray(v) ? v.join("/") : v || "");
}

// ─── Fiche publication : /livre|memoire|tfc|article/<slug>  et  /publication/<numéro|uuid> ───
export async function onPublicationRequest(ctx: EdgeContext): Promise<Response> {
  const { request } = ctx;
  if (request.method !== "GET" && request.method !== "HEAD") return ctx.next();
  const sb = supabase(ctx.env);
  if (!sb) return ctx.next();
  const url = new URL(request.url);
  const slashRedirect = stripTrailingSlash(url);
  if (slashRedirect) return slashRedirect;
  const segment = url.pathname.split("/")[1];
  const raw = param(ctx, "slug") || param(ctx, "id");

  try {
    const tpl = await template(ctx);
    const v = await shortHash(tpl);
    return await cached(ctx, `https://kmg-seo.cache/${v}${url.pathname.replace(/\/+$/, "")}`, PAGE_TTL, async () => {
      const pub = await findPublication(sb, segment, raw);
      if (!pub) return htmlResponse(renderSeoHtml(tpl, notFoundSeo(url.pathname)), 404);
      const page = publicationSeo(pub);
      // Ancienne adresse (titre modifié, mauvaise catégorie) et adresse courte /publication/<n°>
      // (QR des certificats, liens internes) → une seule adresse : la fiche officielle.
      if (url.pathname !== page.path) return permanentRedirect(page.path + url.search);
      return htmlResponse(renderSeoHtml(tpl, page), 200);
    });
  } catch (e) {
    console.error("[seo] publication", e);
    return ctx.next();
  }
}

// ─── Page auteur : /auteur/<slug> ───────────────────────────────────────────
export async function onAuthorRequest(ctx: EdgeContext): Promise<Response> {
  const { request } = ctx;
  if (request.method !== "GET" && request.method !== "HEAD") return ctx.next();
  const sb = supabase(ctx.env);
  if (!sb) return ctx.next();
  const url = new URL(request.url);
  const slashRedirect = stripTrailingSlash(url);
  if (slashRedirect) return slashRedirect;
  const slug = param(ctx, "slug");

  try {
    const tpl = await template(ctx);
    const v = await shortHash(tpl);
    return await cached(ctx, `https://kmg-seo.cache/${v}/auteur/${slug}`, PAGE_TTL, async () => {
      // Pas de table auteurs : on retrouve l'auteur par son slug parmi les publications publiées.
      const pubs = await sb<SeoPublication>(
        "publications",
        `select=${PUBLICATION_SEO_COLUMNS}&is_published=eq.true&order=created_at.desc&limit=5000`,
      );
      const mine = pubs.filter((p) => p.author && slugify(p.author.replace(/\s+/g, " ").trim()) === slug);
      if (!mine.length || !/^[a-z0-9-]{1,80}$/.test(slug)) {
        return htmlResponse(renderSeoHtml(tpl, notFoundSeo(url.pathname)), 404);
      }
      const [profile] = await authorProfiles(sb, `slug=eq.${slug}&limit=1`);
      const page = authorSeo(mine[0].author!.replace(/\s+/g, " ").trim(), mine, profile);
      if (url.pathname !== page.path) return permanentRedirect(page.path + url.search);
      // Auteur à une seule publication et sans biographie : page affichée mais non indexée.
      return htmlResponse(renderSeoHtml(tpl, page), 200, !!page.noindex);
    });
  } catch (e) {
    console.error("[seo] auteur", e);
    return ctx.next();
  }
}

// ─── Sitemap toujours à jour : /sitemap.xml ─────────────────────────────────
export async function onSitemapRequest(ctx: EdgeContext): Promise<Response> {
  const { request } = ctx;
  if (request.method !== "GET" && request.method !== "HEAD") return ctx.next();
  const sb = supabase(ctx.env);
  if (!sb) return ctx.next();
  try {
    return await cached(ctx, "https://kmg-seo.cache/sitemap.xml", SITEMAP_TTL, async () => {
      const pubs = await sb<SeoPublication>(
        "publications",
        `select=${PUBLICATION_SEO_COLUMNS}&is_published=eq.true&order=created_at.desc&limit=45000`,
      );
      if (!pubs.length) throw new UpstreamError("aucune publication");
      const profiles = await authorProfiles(sb, "limit=10000");
      const { xml } = buildSitemapXml(pubs, profiles);
      return new Response(xml, {
        status: 200,
        headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "no-cache", "X-KMG-Render": "edge" },
      });
    });
  } catch (e) {
    console.error("[seo] sitemap", e);
    return ctx.next();
  }
}

// ─── Point d'accès OAI-PMH (moissonnage par BASE, OpenAIRE, CORE…) : /oai ───────────────────
export async function onOaiRequest(ctx: EdgeContext): Promise<Response> {
  const { request } = ctx;
  const xmlHeaders = { "Content-Type": "text/xml; charset=utf-8", "Cache-Control": "no-cache", "X-Robots-Tag": "noindex" };
  if (request.method !== "GET" && request.method !== "POST" && request.method !== "HEAD") {
    return new Response("Méthode non autorisée", { status: 405, headers: { Allow: "GET, POST" } });
  }
  const sb = supabase(ctx.env);
  if (!sb) return new Response("Service indisponible", { status: 503 });
  try {
    const url = new URL(request.url);
    let params: Array<[string, string]> = [...url.searchParams.entries()];
    if (request.method === "POST") {
      const type = request.headers.get("Content-Type") || "";
      if (type.includes("application/x-www-form-urlencoded")) params = [...new URLSearchParams(await request.text()).entries()];
    }
    const pubs = await sb<SeoPublication>(
      "publications",
      `select=${PUBLICATION_SEO_COLUMNS}&is_published=eq.true&order=updated_at.asc&limit=45000`,
    );
    const { status, xml } = handleOai(params, pubs);
    return new Response(request.method === "HEAD" ? null : xml, { status, headers: xmlHeaders });
  } catch (e) {
    console.error("[oai]", e);
    return new Response("Service momentanément indisponible", { status: 503, headers: { "Retry-After": "300" } });
  }
}

// ─── Toutes les autres adresses : vraie réponse 404 pour les pages inexistantes ─────────────
// Sans cela, Cloudflare renvoie l'application (code 200) pour n'importe quelle adresse, et Google
// voit des « soft 404 ». Les routes de l'application listées ici (src/App.tsx) passent telles quelles ;
// les fichiers (adresse avec extension : .js, .png, .xml…) ne sont jamais touchés.
// Si une route est ajoutée dans src/App.tsx, l'ajouter ici (sinon elle s'affiche quand même,
// mais avec le code 404 et « noindex » pour les robots).
const APP_ROUTES = new Set([
  "/",
  "/bibliotheque",
  "/diagnostic-catalogue",
  "/a-propos",
  "/contact",
  "/auth",
  "/reset-password",
  "/profil",
  "/profil/notes",
  "/abonnement",
  "/abonnement/payer",
  "/abonnement/retour",
  "/depot-memoire",
  "/espace-auteur",
  "/guide-auteur",
  "/guide-article",
  "/partenariat-universites",
  "/catalogue",
  "/chat",
  // « /installer » n'est pas listée : l'application y affiche la page introuvable → 404.
  "/verification",
  "/confidentialite",
  "/suppression-compte",
  "/admin",
]);
const APP_PREFIXES = ["/admin/", "/verify/", "/abonnement/retour/"];

export function isKnownAppPath(pathname: string): boolean {
  const p = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return APP_ROUTES.has(p) || APP_PREFIXES.some((prefix) => p.startsWith(prefix) && p.length > prefix.length);
}

// Espaces privés ou sans intérêt pour un moteur de recherche (compte, connexion, paiement,
// administration, outils internes, pages de vérification qui affichent le nom de personnes) :
// « noindex » envoyé dès la réponse du serveur (en-tête X-Robots-Tag), sans attendre le JavaScript.
const PRIVATE_ROUTES = new Set([
  "/auth",
  "/reset-password",
  "/profil",
  "/profil/notes",
  "/espace-auteur",
  "/abonnement/payer",
  "/abonnement/retour",
  "/chat",
  "/diagnostic-catalogue",
  "/admin",
]);
const PRIVATE_PREFIXES = ["/admin/", "/abonnement/retour/", "/verify/"];

export function isPrivatePath(pathname: string): boolean {
  const p = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return PRIVATE_ROUTES.has(p) || PRIVATE_PREFIXES.some((prefix) => p.startsWith(prefix));
}

async function notFound(ctx: EdgeContext, url: URL): Promise<Response> {
  try {
    const tpl = await template(ctx);
    const res = htmlResponse(renderSeoHtml(tpl, notFoundSeo(url.pathname)), 404);
    return ctx.request.method === "HEAD" ? new Response(null, res) : res;
  } catch (e) {
    console.error("[seo] 404", e);
    return new Response("Page introuvable", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "X-Robots-Tag": "noindex" },
    });
  }
}

/** Réponse de Cloudflare (application) avec « noindex » ajouté. */
async function withNoindex(ctx: EdgeContext): Promise<Response> {
  const res = await ctx.next();
  const out = new Response(res.body, res);
  out.headers.set("X-Robots-Tag", "noindex, nofollow");
  return out;
}

/** Page fixe (accueil, bibliothèque…) servie avec son titre, sa canonical, son H1 et son texte. */
async function staticPage(ctx: EdgeContext, path: string): Promise<Response> {
  try {
    const tpl = await template(ctx);
    const v = await shortHash(tpl);
    return await cached(ctx, `https://kmg-seo.cache/${v}/page${path === "/" ? "/accueil" : path}`, PAGE_TTL, async () => {
      let pubs: SeoPublication[] = [];
      const sb = supabase(ctx.env);
      if (sb && staticPageNeedsPublications(path)) {
        pubs = await sb<SeoPublication>(
          "publications",
          `select=${PUBLICATION_SEO_COLUMNS}&is_published=eq.true&order=created_at.desc&limit=5000`,
        );
      }
      return htmlResponse(renderSeoHtml(tpl, staticPageSeo(path, pubs)!), 200);
    });
  } catch (e) {
    console.error("[seo] page fixe", e);
    return ctx.next();
  }
}

export async function onCatchAllRequest(ctx: EdgeContext): Promise<Response> {
  const { request } = ctx;
  if (request.method !== "GET" && request.method !== "HEAD") return ctx.next();
  const url = new URL(request.url);
  const path = url.pathname;
  const last = path.split("/").pop() || "";

  // Adresse de fichier (avec extension).
  if (last.includes(".")) {
    // « /contact.html », « /index.html » → adresse officielle sans « .html ».
    if (/\.html?$/i.test(last)) {
      const base = path.replace(/\.html?$/i, "");
      const target = base === "/index" || base === "" ? "/" : base;
      if (isKnownAppPath(target)) return permanentRedirect(target + url.search);
    }
    // Vrai fichier → servi tel quel. Fichier absent : Cloudflare renverrait la page d'accueil
    // avec le code 200 (soft 404) → vraie 404.
    const res = await ctx.next();
    if (res.ok && (res.headers.get("Content-Type") || "").includes("text/html")) return notFound(ctx, url);
    return res;
  }

  // « / » final → même adresse sans « / » (une seule URL par page).
  if (path.length > 1 && path.endsWith("/")) {
    const target = path.replace(/\/+$/, "") || "/";
    if (isKnownAppPath(target)) return permanentRedirect(target + url.search);
    return notFound(ctx, url);
  }

  if (!isKnownAppPath(path)) return notFound(ctx, url);
  if (isPrivatePath(path)) return withNoindex(ctx);
  if (isStaticSeoPath(path)) return staticPage(ctx, path);
  return ctx.next();
}
