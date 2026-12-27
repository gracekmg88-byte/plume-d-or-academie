// Référencement des fiches publication et des pages auteur — module commun.
//
// Utilisé à trois endroits, pour que Google voie partout exactement la même chose :
//   • scripts/prerender.ts       → pages HTML statiques générées à chaque build ;
//   • functions/ (Cloudflare)    → rendu à la demande (nouvelles publications, sitemap à jour) ;
//   • src/pages/Publication.tsx  → balises posées par l'application React.
//
// Code pur (ni Node, ni React, ni DOM) : il tourne dans Node, dans un Worker Cloudflare et dans
// le navigateur. Aucune information n'est inventée : tout vient de la table `publications`.
import { buildAuthorPath, buildPublicationPath, slugify } from "../lib/slug";
import { billingConfig } from "../config/billing";
import {
  catalogIsbn,
  catalogPublisher,
  catalogSubjects,
  catalogYear,
  cleanKeywords,
  deweyText,
  languageLabel,
  type CatalogFields,
  type DublinCoreRecord,
} from "../lib/catalog";

export const SITE_URL = "https://www.kmgbibliotheque.com";
export const SITE_NAME = "KMG Bibliothèque";
export const DEFAULT_IMAGE = `${SITE_URL}/og-image.png`;

/** Colonnes lues pour le référencement (requête publique, publications publiées uniquement). */
export const PUBLICATION_SEO_COLUMNS =
  "id,title,author,description,summary,category,cover_image_url,publication_number,created_at,updated_at,access_level," +
  "file_url,allow_download,page_count,language,keywords,dewey_class,publication_year,publisher,publication_place,isbn," +
  "institution,faculty,supervisor";

export interface SeoPublication extends CatalogFields {
  id: string;
  title: string;
  author: string | null;
  description: string | null;
  summary?: string | null;
  category: string;
  cover_image_url: string | null;
  publication_number?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  /** free (défaut) ou premium (réservé aux abonnés). */
  access_level?: string | null;
  /** PDF public (livres gratuits seulement ; vide pour les livres Premium). */
  file_url?: string | null;
  allow_download?: boolean | null;
  page_count?: number | null;
}

/** Profil d'auteur (table `authors`), facultatif : biographie et photo saisies dans l'admin. */
export interface SeoAuthorProfile {
  slug: string;
  name?: string | null;
  biography: string | null;
  photo_url: string | null;
}
export const AUTHOR_PROFILE_COLUMNS = "slug,name,biography,photo_url,updated_at";

export interface SeoPage {
  path: string;
  title: string;
  description: string;
  image: string;
  imageAlt: string;
  ogType: "book" | "article" | "profile" | "website";
  /** Balises supplémentaires : `property` (Open Graph) ou `name` (Google Scholar, Dublin Core). */
  extraMeta: Array<{ property?: string; name?: string; content: string }>;
  jsonLd: Record<string, unknown>[];
  /** Contenu HTML lisible sans JavaScript (placé dans #root, remplacé par React au démarrage). */
  bodyHtml: string;
  noindex?: boolean;
}

// ─── Petits utilitaires ─────────────────────────────────────────────────────
export function esc(s: string): string {
  return (s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
export function clean(s: string | null | undefined): string {
  return (s || "").replace(/\s+/g, " ").trim();
}
/** Coupe proprement à `n` caractères, sur un espace, avec « … ». */
export function clamp(s: string, n: number): string {
  const c = clean(s);
  if (c.length <= n) return c;
  const cut = c.slice(0, n - 1);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > n * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,;:.–—-]+$/, "")}…`;
}
/** Retire les valeurs undefined/vides (JSON-LD propre). */
function compact<T extends Record<string, unknown>>(o: T): T {
  return JSON.parse(JSON.stringify(o, (_k, v) => (v === "" || v === null ? undefined : v)));
}

export function categoryLabel(category: string): string {
  const map: Record<string, string> = {
    livre: "Livre",
    memoire: "Mémoire",
    tfc: "Travail de fin de cycle",
    article: "Article scientifique",
  };
  return map[category] || "Publication";
}
function schemaType(category: string): string {
  if (category === "livre") return "Book";
  if (category === "article") return "ScholarlyArticle";
  if (category === "memoire" || category === "tfc") return "Thesis";
  return "CreativeWork";
}
/** Lecture intégrale gratuite tant que la facturation est désactivée (src/config/billing.ts). */
export function isFreeToRead(): boolean {
  return !billingConfig.billingEnabled;
}
function isbnOf(p: SeoPublication): string | undefined {
  return catalogIsbn(p) ?? undefined;
}
/** Date au format Google Scholar (AAAA/MM/JJ). */
function scholarDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}`;
}
/** Type Dublin Core lisible par les catalogues (vocabulaire info:eu-repo). */
function dcTypeOf(category: string): string {
  if (category === "livre") return "info:eu-repo/semantics/book";
  if (category === "memoire") return "info:eu-repo/semantics/masterThesis";
  if (category === "tfc") return "info:eu-repo/semantics/bachelorThesis";
  if (category === "article") return "info:eu-repo/semantics/article";
  return "info:eu-repo/semantics/other";
}
function absoluteUrl(path: string) {
  return `${SITE_URL}${path}`;
}
const PROVIDER = { "@type": "Organization", name: SITE_NAME, url: SITE_URL };

// ─── Fiche publication ──────────────────────────────────────────────────────
export function coverAlt(p: Pick<SeoPublication, "title" | "author">): string {
  return p.author ? `Couverture de « ${clean(p.title)} » de ${clean(p.author)}` : `Couverture de « ${clean(p.title)} »`;
}

export function publicationSeo(p: SeoPublication): SeoPage {
  const path = buildPublicationPath({ id: p.id, title: p.title, category: p.category });
  const url = absoluteUrl(path);
  const label = categoryLabel(p.category);
  const title = clean(p.title);
  const author = clean(p.author);
  const desc = clean(p.description) || clean(p.summary);
  // Livre réservé aux abonnés : jamais annoncé comme gratuit.
  const free = isFreeToRead() && p.access_level !== "premium";

  // Titre unique : « Titre | Auteur | KMG Bibliothèque »
  // (si l'auteur est KMG Bibliothèque elle-même, la catégorie évite de répéter le nom du site)
  const titleAuthor = author && slugify(author) !== slugify(SITE_NAME) ? author : label;
  const pageTitle = `${title} | ${titleAuthor} | ${SITE_NAME}`;
  // Description unique : nature + auteur, puis le début de la présentation réelle de l'ouvrage.
  const lead = author ? `${label} de ${author}` : label;
  const description = desc
    ? clamp(`${lead}. ${desc}`, 160)
    : clamp(`Découvrez « ${title} »${author ? ` de ${author}` : ""} sur ${SITE_NAME} : présentation et informations sur cet ouvrage.`, 160);

  const type = schemaType(p.category);
  const authorPath = author ? buildAuthorPath(author) : null;
  const image = p.cover_image_url || DEFAULT_IMAGE;

  // Catalogage (champs facultatifs saisis dans l'admin).
  const isThesis = p.category === "memoire" || p.category === "tfc";
  const year = catalogYear(p);
  const language = clean(p.language) || "fr";
  const keywords = cleanKeywords(p.keywords);
  const subjects = catalogSubjects(p);
  const dewey = deweyText(p.dewey_class);
  const publisher = catalogPublisher(p);
  const place = clean(p.publication_place);
  const institution = clean(p.institution);
  const faculty = clean(p.faculty);
  const supervisor = clean(p.supervisor);
  const isbn = isbnOf(p);
  // PDF annoncé aux moteurs académiques seulement s'il est déjà public et téléchargeable.
  const pdfUrl = free && p.allow_download !== false && p.file_url && /^https:\/\//.test(p.file_url) ? p.file_url : null;
  const abstract = clean(p.summary) || clean(p.description);

  const work = compact({
    "@context": "https://schema.org",
    "@type": type,
    "@id": `${url}#oeuvre`,
    name: title,
    headline: type === "ScholarlyArticle" ? title : undefined,
    author: author ? { "@type": "Person", name: author, url: absoluteUrl(authorPath!) } : undefined,
    description: desc ? clamp(desc, 5000) : undefined,
    image: p.cover_image_url || undefined,
    url,
    genre: label,
    bookFormat: type === "Book" ? "https://schema.org/EBook" : undefined,
    isbn: type === "Book" ? isbn : undefined,
    identifier: p.publication_number || undefined,
    inLanguage: language,
    datePublished: year ? String(year) : undefined,
    keywords: keywords.length ? keywords.join(", ") : undefined,
    about: dewey ? { "@type": "Thing", name: dewey } : undefined,
    publisher: type === "Book" ? { "@type": "Organization", name: publisher } : undefined,
    locationCreated: place ? { "@type": "Place", name: place } : undefined,
    sourceOrganization: institution
      ? { "@type": "CollegeOrUniversity", name: faculty ? `${institution} — ${faculty}` : institution }
      : undefined,
    inSupportOf: isThesis ? label : undefined,
    contributor: supervisor ? { "@type": "Person", name: supervisor } : undefined,
    numberOfPages: type === "Book" && p.page_count ? p.page_count : undefined,
    isAccessibleForFree: free ? true : undefined,
    provider: PROVIDER,
    mainEntityOfPage: url,
  });

  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Accueil", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Bibliothèque", item: `${SITE_URL}/bibliotheque` },
      { "@type": "ListItem", position: 3, name: label, item: `${SITE_URL}/bibliotheque?categorie=${p.category}` },
      { "@type": "ListItem", position: 4, name: title, item: url },
    ],
  };

  const paragraphs = (p.description || "")
    .split(/\n{2,}|\r\n\r\n/)
    .map(clean)
    .filter(Boolean)
    .slice(0, 12);
  const summary = clean(p.summary);

  const bodyHtml = [
    `<main class="seo-prerender">`,
    `<nav aria-label="Fil d'Ariane"><a href="/">Accueil</a> › <a href="/bibliotheque">Bibliothèque</a> › <a href="/bibliotheque?categorie=${esc(p.category)}">${esc(label)}</a> › <span>${esc(title)}</span></nav>`,
    `<article>`,
    `<h1>${esc(title)}</h1>`,
    author ? `<p>${esc(label)} de <a href="${esc(authorPath!)}">${esc(author)}</a></p>` : `<p>${esc(label)}</p>`,
    p.cover_image_url
      ? `<img src="${esc(p.cover_image_url)}" alt="${esc(coverAlt(p))}" width="400" height="600" />`
      : "",
    `<dl>`,
    author ? `<dt>Auteur</dt><dd><a href="${esc(authorPath!)}">${esc(author)}</a></dd>` : "",
    `<dt>Catégorie</dt><dd>${esc(label)}</dd>`,
    p.publication_number ? `<dt>Référence KMG</dt><dd>${esc(p.publication_number)}</dd>` : "",
    isbn ? `<dt>ISBN</dt><dd>${esc(isbn)}</dd>` : "",
    year ? `<dt>Année</dt><dd>${year}</dd>` : "",
    `<dt>Langue</dt><dd>${esc(languageLabel(language))}</dd>`,
    p.category === "livre" || clean(p.publisher) ? `<dt>Éditeur</dt><dd>${esc(publisher)}</dd>` : "",
    place ? `<dt>Lieu</dt><dd>${esc(place)}</dd>` : "",
    institution ? `<dt>Établissement</dt><dd>${esc(institution)}</dd>` : "",
    faculty ? `<dt>Faculté</dt><dd>${esc(faculty)}</dd>` : "",
    supervisor ? `<dt>Direction</dt><dd>${esc(supervisor)}</dd>` : "",
    dewey ? `<dt>Discipline (Dewey)</dt><dd>${esc(dewey)}</dd>` : "",
    keywords.length ? `<dt>Mots-clés</dt><dd>${keywords.map(esc).join(" ; ")}</dd>` : "",
    p.page_count ? `<dt>Pages</dt><dd>${p.page_count}</dd>` : "",
    `</dl>`,
    paragraphs.length ? `<h2>Présentation</h2>${paragraphs.map((t) => `<p>${esc(t)}</p>`).join("")}` : "",
    summary && summary !== clean(p.description) ? `<h2>Résumé</h2><p>${esc(summary)}</p>` : "",
    `<p><a href="${esc(path)}">${free ? "Lire" : "Consulter"} « ${esc(title)} » sur ${SITE_NAME}</a></p>`,
    author ? `<p><a href="${esc(authorPath!)}">Toutes les publications de ${esc(author)}</a></p>` : "",
    `</article>`,
    `</main>`,
  ].filter(Boolean).join("");

  const extraMeta: SeoPage["extraMeta"] = [];
  if (p.category === "livre" && author) extraMeta.push({ property: "book:author", content: absoluteUrl(authorPath!) });
  if (p.category === "livre" && isbn) extraMeta.push({ property: "book:isbn", content: isbn });

  // Google Scholar (balises Highwire « citation_* ») : https://scholar.google.com/intl/fr/scholar/inclusion.html
  const meta = (name: string, content: string | number | null | undefined) => {
    const v = content === null || content === undefined ? "" : clean(String(content));
    if (v) extraMeta.push({ name, content: v });
  };
  meta("citation_title", title);
  meta("citation_author", author);
  meta("citation_publication_date", year);
  meta("citation_online_date", scholarDate(p.created_at));
  meta("citation_language", language);
  meta("citation_keywords", keywords.join("; "));
  if (p.category === "livre") meta("citation_publisher", publisher);
  if (isThesis) meta("citation_dissertation_institution", institution);
  if (p.category === "article") meta("citation_publisher", clean(p.publisher) || institution || SITE_NAME);
  meta("citation_isbn", isbn);
  meta("citation_abstract_html_url", url);
  meta("citation_pdf_url", pdfUrl);
  meta("citation_abstract", abstract ? clamp(abstract, 1000) : null);

  // Dublin Core (norme ISO 15836), lu par les catalogues de bibliothèques et Zotero.
  meta("DC.title", title);
  meta("DC.creator", author);
  if (supervisor) meta("DC.contributor", supervisor);
  for (const s of subjects) meta("DC.subject", s);
  meta("DC.description", abstract ? clamp(abstract, 1000) : null);
  meta("DC.publisher", isThesis && institution ? institution : p.category === "livre" ? publisher : SITE_NAME);
  meta("DC.date", year);
  meta("DC.type", dcTypeOf(p.category));
  meta("DC.format", "application/pdf");
  meta("DC.identifier", url);
  if (p.publication_number) meta("DC.identifier", p.publication_number);
  if (isbn) meta("DC.identifier", `ISBN ${isbn}`);
  meta("DC.language", language);

  return {
    path,
    title: pageTitle,
    description,
    image,
    imageAlt: coverAlt(p),
    ogType: p.category === "livre" ? "book" : "article",
    extraMeta,
    jsonLd: [work, breadcrumb],
    bodyHtml,
  };
}

// ─── Notice Dublin Core (moissonnage OAI-PMH) ───────────────────────────────
/** Notice Dublin Core d'une publication : mêmes informations que les balises DC.* de la fiche. */
export function publicationDublinCore(p: SeoPublication): DublinCoreRecord {
  const url = absoluteUrl(buildPublicationPath({ id: p.id, title: p.title, category: p.category }));
  const free = isFreeToRead() && p.access_level !== "premium";
  const isThesis = p.category === "memoire" || p.category === "tfc";
  const institution = clean(p.institution);
  const faculty = clean(p.faculty);
  const supervisor = clean(p.supervisor);
  const isbn = isbnOf(p);
  const pdfUrl = free && p.allow_download !== false && p.file_url && /^https:\/\//.test(p.file_url) ? p.file_url : null;
  const abstract = clean(p.summary) || clean(p.description);
  return {
    title: clean(p.title),
    creator: clean(p.author) || null,
    contributors: supervisor ? [supervisor] : [],
    subjects: catalogSubjects(p),
    description: abstract ? clamp(abstract, 4000) : null,
    publisher: isThesis && institution
      ? (faculty ? `${institution}, ${faculty}` : institution)
      : p.category === "livre" ? catalogPublisher(p) : SITE_NAME,
    date: catalogYear(p),
    type: dcTypeOf(p.category),
    format: "application/pdf",
    identifiers: [
      url,
      ...(pdfUrl ? [pdfUrl] : []),
      ...(p.publication_number ? [p.publication_number] : []),
      ...(isbn ? [`ISBN ${isbn}`] : []),
    ],
    language: clean(p.language) || "fr",
    rights: free ? "info:eu-repo/semantics/openAccess" : "info:eu-repo/semantics/restrictedAccess",
  };
}

// ─── Page auteur ────────────────────────────────────────────────────────────
/** Regroupe les publications par auteur (clé = slug, comme l'URL /auteur/<slug>). */
export function groupByAuthor(pubs: SeoPublication[]): Map<string, { name: string; pubs: SeoPublication[] }> {
  const map = new Map<string, { name: string; pubs: SeoPublication[] }>();
  for (const p of pubs) {
    const name = clean(p.author);
    if (!name) continue;
    const s = slugify(name);
    if (!map.has(s)) map.set(s, { name, pubs: [] });
    map.get(s)!.pubs.push(p);
  }
  return map;
}

/** Auteur sans contenu propre : une seule publication et pas de biographie. */
export function isThinAuthor(publicationCount: number, biography: string | null | undefined): boolean {
  return publicationCount < 2 && !clean(biography);
}

export function authorSeo(name: string, pubs: SeoPublication[], profile?: SeoAuthorProfile | null): SeoPage {
  const path = buildAuthorPath(name);
  const url = absoluteUrl(path);
  const n = pubs.length;
  const titles = pubs.map((p) => `« ${clean(p.title)} »`);
  const bio = clean(profile?.biography);
  const photo = profile?.photo_url || null;
  // Pas de « Nom : Nom… » quand le début de la biographie nomme déjà l'auteur.
  const bioHead = slugify(bio.slice(0, 60)).split("-");
  const bioNamesAuthor = slugify(name).split("-").some((w) => w.length >= 3 && bioHead.includes(w));
  const description = bio
    ? clamp(bioNamesAuthor ? bio : `${name} : ${bio}`, 160)
    : clamp(`${name} sur ${SITE_NAME} : ${n} publication${n > 1 ? "s" : ""} — ${titles.join(", ")}.`, 160);
  const first = pubs.find((p) => p.cover_image_url);
  const bioParagraphs = (profile?.biography || "").split(/\r?\n\s*\r?\n/).map(clean).filter(Boolean);

  const jsonLd: Record<string, unknown>[] = [
    {
      "@context": "https://schema.org",
      "@type": "ProfilePage",
      url,
      name: `${name} — ${SITE_NAME}`,
      mainEntity: compact({
        "@type": "Person",
        "@id": `${url}#auteur`,
        name,
        url,
        description: bio ? clamp(bio, 5000) : undefined,
        image: photo || undefined,
      }),
    },
    {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: `Publications de ${name}`,
      numberOfItems: n,
      itemListElement: pubs.map((p, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: absoluteUrl(buildPublicationPath(p)),
        name: clean(p.title),
      })),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Accueil", item: SITE_URL },
        { "@type": "ListItem", position: 2, name: "Bibliothèque", item: `${SITE_URL}/bibliotheque` },
        { "@type": "ListItem", position: 3, name, item: url },
      ],
    },
  ];

  const bodyHtml = [
    `<main class="seo-prerender">`,
    `<nav aria-label="Fil d'Ariane"><a href="/">Accueil</a> › <a href="/bibliotheque">Bibliothèque</a> › <span>${esc(name)}</span></nav>`,
    `<h1>${esc(name)}</h1>`,
    photo ? `<img src="${esc(photo)}" alt="${esc(`Photo de ${name}`)}" width="240" height="240" />` : "",
    bioParagraphs.length ? `<h2>Biographie</h2>${bioParagraphs.map((t) => `<p>${esc(t)}</p>`).join("")}` : "",
    `<h2>Publications</h2>`,
    `<p>${n} publication${n > 1 ? "s" : ""} de ${esc(name)} sur ${SITE_NAME}.</p>`,
    `<ul>`,
    ...pubs.map((p) => {
      const href = buildPublicationPath(p);
      return `<li><a href="${esc(href)}">${
        p.cover_image_url ? `<img src="${esc(p.cover_image_url)}" alt="${esc(coverAlt(p))}" width="160" height="240" loading="lazy" />` : ""
      }<span>${esc(clean(p.title))}</span></a> — ${esc(categoryLabel(p.category))}</li>`;
    }),
    `</ul>`,
    `</main>`,
  ].filter(Boolean).join("");

  return {
    path,
    // Page trop mince pour Google (une seule publication, aucune biographie) : visible pour les
    // lecteurs mais non indexée et absente du sitemap ; elle le redevient dès qu'une biographie
    // est saisie dans l'admin ou qu'une 2e publication est ajoutée.
    noindex: isThinAuthor(n, bio),
    title: `${name} | Auteur | ${SITE_NAME}`,
    description,
    image: photo || first?.cover_image_url || DEFAULT_IMAGE,
    imageAlt: photo ? `Photo de ${name}` : first ? coverAlt(first) : SITE_NAME,
    ogType: "profile",
    extraMeta: [],
    jsonLd,
    bodyHtml,
  };
}

/** Page « introuvable » (réponse 404, non indexée). */
export function notFoundSeo(path: string): SeoPage {
  return {
    path,
    title: `Page introuvable | ${SITE_NAME}`,
    description: "Cette page n'existe pas ou n'est plus disponible sur KMG Bibliothèque.",
    image: DEFAULT_IMAGE,
    imageAlt: SITE_NAME,
    ogType: "website",
    extraMeta: [],
    jsonLd: [],
    bodyHtml: `<main class="seo-prerender"><h1>Page introuvable</h1><p><a href="/bibliotheque">Retour à la bibliothèque</a></p></main>`,
    noindex: true,
  };
}

// ─── Injection dans le gabarit index.html ───────────────────────────────────
/** Remplace les balises génériques du gabarit par celles de la page et place le contenu dans #root. */
export function renderSeoHtml(template: string, page: SeoPage): string {
  const url = absoluteUrl(page.path);
  // Les balises de la page prennent la place du <title> d'origine, en haut de l'en-tête et avant les
  // icônes : certains aperçus de lien (WhatsApp sur tablette) s'arrêtent aux premières balises lues.
  const SLOT = "<!--kmg-seo-slot-->";
  let html = template
    .replace(/<title>[\s\S]*?<\/title>/i, SLOT)
    .replace(/<meta\s+name="(description|keywords|robots)"[^>]*>/gi, "")
    .replace(/<link\s+rel="canonical"[^>]*>/gi, "")
    .replace(/<meta\s+property="og:[^"]*"[^>]*>/gi, "")
    .replace(/<meta\s+name="twitter:[^"]*"[^>]*>/gi, "")
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/gi, "");

  const head = [
    `<title>${esc(page.title)}</title>`,
    `<meta name="description" content="${esc(page.description)}" />`,
    page.noindex ? `<meta name="robots" content="noindex" />` : `<meta name="robots" content="index, follow, max-image-preview:large" />`,
    page.noindex ? "" : `<link rel="canonical" href="${esc(url)}" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:locale" content="fr_FR" />`,
    `<meta property="og:type" content="${page.ogType}" />`,
    `<meta property="og:title" content="${esc(page.title)}" />`,
    `<meta property="og:description" content="${esc(page.description)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:image" content="${esc(page.image)}" />`,
    `<meta property="og:image:alt" content="${esc(page.imageAlt)}" />`,
    ...page.extraMeta.map((m) =>
      m.property
        ? `<meta property="${esc(m.property)}" content="${esc(m.content)}" />`
        : `<meta name="${esc(m.name || "")}" content="${esc(m.content)}" />`,
    ),
    page.extraMeta.some((m) => m.name?.startsWith("DC.")) ? `<link rel="schema.DC" href="http://purl.org/dc/elements/1.1/" />` : "",
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(page.title)}" />`,
    `<meta name="twitter:description" content="${esc(page.description)}" />`,
    `<meta name="twitter:image" content="${esc(page.image)}" />`,
    `<meta name="twitter:image:alt" content="${esc(page.imageAlt)}" />`,
    ...page.jsonLd.map((ld) => `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`),
  ]
    .filter(Boolean)
    // Marquées data-kmg-seo : l'application React les retire quand elle pose ses propres balises
    // (src/components/seo/SEO.tsx), pour éviter les doublons une fois la page affichée.
    .map((tag) => (tag.startsWith("<title>") ? tag : tag.replace(/^<(meta|link|script)\b/, "<$1 data-kmg-seo")))
    .join("\n    ");

  html = html.includes(SLOT) ? html.replace(SLOT, head) : html.replace("</head>", `    ${head}\n  </head>`);
  // Le contenu est dans #root : lisible immédiatement par les robots ; l'écran de démarrage le
  // recouvre pour les visiteurs, puis React le remplace en montant l'application.
  html = html.replace(/<div id="root">[\s\S]*?<\/div>(?=\s*(<script|<\/body>|<noscript))/i, `<div id="root">${page.bodyHtml}</div>`);
  return html;
}

// ─── Sitemap ────────────────────────────────────────────────────────────────
export const STATIC_SITEMAP_PAGES: Array<{ path: string; changefreq: string; priority: string }> = [
  { path: "/", changefreq: "daily", priority: "1.0" },
  { path: "/bibliotheque", changefreq: "daily", priority: "0.9" },
  { path: "/a-propos", changefreq: "monthly", priority: "0.6" },
  { path: "/contact", changefreq: "monthly", priority: "0.5" },
  { path: "/depot-memoire", changefreq: "monthly", priority: "0.6" },
  { path: "/guide-auteur", changefreq: "monthly", priority: "0.7" },
  { path: "/guide-article", changefreq: "monthly", priority: "0.7" },
  { path: "/partenariat-universites", changefreq: "monthly", priority: "0.7" },
  { path: "/catalogue", changefreq: "weekly", priority: "0.8" },
  { path: "/verification", changefreq: "monthly", priority: "0.4" },
  { path: "/abonnement", changefreq: "monthly", priority: "0.5" },
  { path: "/confidentialite", changefreq: "yearly", priority: "0.3" },
  { path: "/suppression-compte", changefreq: "yearly", priority: "0.2" },
];

function xml(s: string) {
  return (s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function day(d?: string | null) {
  if (!d) return undefined;
  const t = new Date(d);
  return Number.isNaN(t.getTime()) ? undefined : t.toISOString().slice(0, 10);
}

export function buildSitemapXml(
  pubs: SeoPublication[],
  profiles: Array<SeoAuthorProfile & { updated_at?: string | null }> = [],
): { xml: string; counts: { static: number; publications: number; authors: number } } {
  type E = { loc: string; lastmod?: string; changefreq?: string; priority?: string; image?: { loc: string; title: string } };
  const entries: E[] = STATIC_SITEMAP_PAGES.map((s) => ({ loc: absoluteUrl(s.path), changefreq: s.changefreq, priority: s.priority }));
  for (const p of pubs) {
    entries.push({
      loc: absoluteUrl(buildPublicationPath(p)),
      lastmod: day(p.updated_at || p.created_at),
      changefreq: "monthly",
      priority: "0.8",
      image: p.cover_image_url ? { loc: p.cover_image_url, title: coverAlt(p) } : undefined,
    });
  }
  const authors = groupByAuthor(pubs);
  const bySlug = new Map(profiles.map((p) => [p.slug, p]));
  for (const [slug, { name, pubs: list }] of authors.entries()) {
    const prof = bySlug.get(slug);
    if (isThinAuthor(list.length, prof?.biography)) continue; // page non indexée → hors sitemap
    const last = [...list.map((p) => p.updated_at || p.created_at || ""), prof?.updated_at || ""].sort().pop();
    entries.push({
      loc: absoluteUrl(buildAuthorPath(name)),
      lastmod: day(last),
      changefreq: "monthly",
      priority: "0.6",
      image: prof?.photo_url ? { loc: prof.photo_url, title: `Photo de ${name}` } : undefined,
    });
  }
  const body = entries.map((e) =>
    [
      "  <url>",
      `    <loc>${xml(e.loc)}</loc>`,
      e.lastmod ? `    <lastmod>${e.lastmod}</lastmod>` : "",
      e.changefreq ? `    <changefreq>${e.changefreq}</changefreq>` : "",
      e.priority ? `    <priority>${e.priority}</priority>` : "",
      e.image ? `    <image:image>\n      <image:loc>${xml(e.image.loc)}</image:loc>\n      <image:title>${xml(e.image.title)}</image:title>\n    </image:image>` : "",
      "  </url>",
    ].filter(Boolean).join("\n"),
  ).join("\n");
  return {
    xml: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${body}\n</urlset>\n`,
    counts: {
      static: STATIC_SITEMAP_PAGES.length,
      publications: pubs.length,
      authors: entries.length - STATIC_SITEMAP_PAGES.length - pubs.length,
    },
  };
}
