// Pages fixes (accueil, bibliothèque, à propos…) servies par le serveur avec leur propre contenu.
//
// Avant : le serveur renvoyait pour toutes ces adresses le même gabarit index.html (sans canonical,
// sans H1, sans texte, og:url = accueil) ; seul le JavaScript posait ensuite les bonnes balises.
// Google pouvait donc les prendre pour des pages vides (soft 404) ou des doublons.
// Les textes reprennent ceux que l'application affiche (src/contexts/LanguageContext.tsx, pages) :
// rien n'est inventé. Code pur : tourne dans un Worker Cloudflare comme dans Node.
import { buildAuthorPath, buildPublicationPath } from "../lib/slug";
import { buildCatalogIndex, libraryUrl, type IndexEntry } from "../lib/catalog-index";
import { PARTNERSHIP_OFFERS, formatAmount } from "../lib/partnership";
import {
  DEFAULT_IMAGE,
  SITE_NAME,
  SITE_URL,
  categoryLabel,
  clean,
  esc,
  type SeoPage,
  type SeoPublication,
} from "./pageSeo";

interface StaticDef {
  title: string;
  description: string;
  h1: string;
  paragraphs: string[];
  /** Publications listées (liens) : "all" = tout le catalogue par catégorie, nombre = les plus récentes. */
  list?: "all" | number | "index";
  schemaType: "WebSite" | "CollectionPage" | "AboutPage" | "ContactPage" | "WebPage";
}

const CATEGORY_ORDER = ["livre", "memoire", "tfc", "article"];
const CATEGORY_PLURAL: Record<string, string> = {
  livre: "Livres",
  memoire: "Mémoires",
  tfc: "Travaux de fin de cycle (TFC)",
  article: "Articles scientifiques",
};

const CONTACT_LINE = "Téléphone : +243 998 102 000 — Email : kmgmultiservices98@gmail.com — Horaires : lundi à samedi, 8 h - 18 h.";

/** Index du catalogue (/catalogue) : titre et description partagés avec la page React. */
export const CATALOG_PAGE = {
  title: "Index du catalogue — disciplines, années, langues | KMG Bibliothèque",
  description:
    "Parcourez KMG Bibliothèque par discipline (classification de Dewey), année, langue, université, mot-clé et auteur : livres, mémoires, TFC et articles scientifiques.",
};

export const STATIC_PAGES: Record<string, StaticDef> = {
  "/catalogue": {
    ...CATALOG_PAGE,
    h1: "Index du catalogue",
    paragraphs: [
      "Explorez toute la richesse de KMG Bibliothèque : par discipline (classification décimale de Dewey), par année, par langue, par établissement, par mot-clé ou par auteur.",
    ],
    list: "index",
    schemaType: "CollectionPage",
  },
  "/": {
    title: "KMG Bibliothèque Numérique — livres, mémoires, TFC et articles",
    description:
      "Livres, mémoires, TFC et articles académiques en ligne et hors-ligne, dont de nombreux documents gratuits. Plateforme francophone éditée par KMG Multi Services.",
    h1: "KMG Bibliothèque Numérique",
    paragraphs: [
      "Votre passerelle vers le savoir. Explorez notre collection de livres, mémoires, TFC et articles académiques.",
      "Une plateforme dédiée à la diffusion du savoir académique et à la valorisation des travaux de recherche. De nombreux contenus académiques sont gratuits ; certains ouvrages sont réservés aux abonnés Premium.",
      "Mémoires, TFC et articles rédigés par des étudiants et chercheurs. Tous les contenus sont vérifiés et validés avant publication.",
    ],
    list: 12,
    schemaType: "WebSite",
  },
  "/bibliotheque": {
    title: "Bibliothèque — livres, mémoires, TFC et articles | KMG Bibliothèque",
    description:
      "Catalogue académique complet : livres, mémoires, TFC et articles scientifiques avec filtres, recherche et tri. Nombreux documents gratuits, lecture en ligne et hors-ligne.",
    h1: "Bibliothèque",
    paragraphs: ["Explorez notre collection de livres, mémoires, TFC et articles académiques."],
    list: "all",
    schemaType: "CollectionPage",
  },
  "/a-propos": {
    title: "À propos — KMG Bibliothèque",
    description:
      "Mission, valeurs et équipe de KMG Bibliothèque, bibliothèque numérique académique francophone éditée par KMG Multi Services en RDC.",
    h1: "À propos de KMG Bibliothèque",
    paragraphs: [
      "Une bibliothèque académique numérique dédiée à la diffusion du savoir et à la valorisation des travaux de recherche, éditée par KMG Multi Services en République démocratique du Congo.",
      "Notre mission : démocratiser l'accès au savoir académique. Tous nos contenus sont vérifiés et validés avant publication.",
    ],
    schemaType: "AboutPage",
  },
  "/contact": {
    title: "Contact — KMG Bibliothèque",
    description:
      "Contactez KMG Bibliothèque : téléphone +243 998 102 000, email kmgmultiservices98@gmail.com. Formulaire de contact en ligne.",
    h1: "Contactez-nous",
    paragraphs: [
      "Une question, une suggestion ou une demande de partenariat ? N'hésitez pas à nous contacter.",
      CONTACT_LINE,
    ],
    schemaType: "ContactPage",
  },
  "/depot-memoire": {
    title: "Déposer un mémoire ou un TFC — KMG Bibliothèque",
    description:
      "Déposez votre mémoire, TFC ou article sur KMG Bibliothèque : formulaire en ligne, vérification avant publication et suivi de vos dépôts.",
    h1: "Déposer un mémoire, un TFC ou un article",
    paragraphs: [
      "Étudiants et chercheurs peuvent proposer leurs travaux à KMG Bibliothèque grâce à un formulaire en ligne : informations personnelles, détails du travail, puis envoi des fichiers.",
      "Chaque dépôt est vérifié avant publication. Un compte gratuit est nécessaire pour déposer et suivre ses travaux.",
    ],
    schemaType: "WebPage",
  },
  "/guide-article": {
    title: "Publier un article scientifique chez KMG Bibliothèque — Guide de publication",
    description:
      "Guide de publication des articles scientifiques KMG Bibliothèque : frais de 80 USD incluant l'évaluation par des experts, la mise en page professionnelle et le certificat de publication ; normes de rédaction et étapes de soumission.",
    h1: "Publier votre article scientifique chez KMG Bibliothèque",
    paragraphs: [
      "Frais de publication : 80 USD par article, en une seule fois. Ce montant comprend 1) la relecture et l'évaluation de l'article par des experts, 2) la mise en page et la mise en forme professionnelle selon les normes éditoriales, 3) la délivrance d'un certificat de publication, vérifiable en ligne par son numéro et son QR code. L'article est publié après confirmation du paiement.",
      "Étapes : 1. Créez votre compte gratuit. 2. Demandez le statut d'auteur dans l'Espace Auteur. 3. Préparez votre article (PDF définitif au texte sélectionnable, couverture, résumé, mots-clés). 4. Soumettez l'article (type « Article ») et acceptez le contrat de distribution numérique : vous restez propriétaire de vos droits. 5. Vérification automatique du dossier, dont la comparaison avec les textes déjà publiés. 6. Règlement des frais de 80 USD. 7. Évaluation par les experts et corrections éventuelles. 8. Mise en page. 9. Publication dans le catalogue avec un numéro de publication. 10. Remise du certificat de publication.",
      "Structure attendue : titre, auteurs et institutions, résumé en français et abstract en anglais, mots-clés, introduction, méthodologie, résultats et discussion, conclusion, bibliographie selon une norme reconnue (APA par exemple). Travail original ; toute reprise doit être citée.",
      CONTACT_LINE,
    ],
    schemaType: "WebPage",
  },
  "/guide-auteur": {
    title: "Publier son livre chez KMG Bibliothèque — Guide de l'auteur",
    description:
      "Guide de l'auteur KMG Bibliothèque : comment publier votre ouvrage étape par étape, frais de publication, relecture, certificat de publication et revenus calculés selon les pages lues.",
    h1: "Publier votre ouvrage chez KMG Bibliothèque",
    paragraphs: [
      "1. Créez votre compte gratuit sur KMG Bibliothèque. 2. Demandez le statut d'auteur dans l'Espace Auteur. 3. Préparez votre ouvrage : PDF complet et définitif, couverture, résumé, biographie, catégorie, langue, nombre de pages et mots-clés. 4. Soumettez l'ouvrage et acceptez le contrat de distribution numérique : vous restez l'auteur et le propriétaire de vos droits ; un numéro de référence vous est attribué.",
      "5. Payez les frais de publication : avant toute publication, l'auteur règle des frais fixés par un membre de l'administration selon le volume de l'ouvrage. Ces frais rémunèrent la relecture et la vérification du document avant sa mise en ligne et permettent de préparer le certificat de publication. L'ouvrage n'est publié qu'après confirmation du paiement.",
      "6. Relecture et vérification par l'équipe KMG, avec corrections éventuelles. 7. Publication dans le catalogue KMG Bibliothèque. 8. Remise du certificat de publication, vérifiable en ligne par son numéro ou son QR code. 9. Suivi des pages lues et des revenus dans le tableau de bord de l'auteur.",
      "Revenus : chaque mois, 40 % des revenus nets des abonnements et des partenariats universitaires sont réservés aux auteurs et répartis selon le nombre de pages réellement lues dans leurs ouvrages. Exemple : 5 000 USD de revenus nets donnent un fonds de 2 000 USD ; un auteur dont les ouvrages représentent 10 % des pages lues reçoit 200 USD. Relevé mensuel en PDF, retrait dès 10 USD par mobile money ou virement bancaire.",
      CONTACT_LINE,
    ],
    schemaType: "WebPage",
  },
  "/partenariat-universites": {
    title: "Partenariat universités — KMG Bibliothèque",
    description:
      "Universités et instituts supérieurs : publiez vos mémoires, TFC et thèses sur KMG Bibliothèque et offrez des comptes Premium à vos étudiants. Formules, prix et étapes du contrat.",
    h1: "Devenez université partenaire",
    paragraphs: [
      "Faites connaître les travaux de vos étudiants et ouvrez-leur les ouvrages Premium de KMG Bibliothèque, avec un contrat clair et un prix fixe. Les auteurs et l'université conservent leurs droits ; les travaux confiés restent en lecture gratuite.",
      "Formules : " + PARTNERSHIP_OFFERS.map((o) => `${o.name}, ${o.amount ? formatAmount(o.amount) : "gratuit"} ${o.months === 12 ? "par an" : `pendant ${o.months} mois`}, jusqu'à ${o.accounts} comptes Premium et ${o.works} travaux publiés`).join(" ; ") + ".",
      "Étapes : 1. Écrivez-nous. 2. Choisissons la formule. 3. Recevez et signez le contrat. 4. Transmettez la liste des bénéficiaires et les travaux, avec l'autorisation de leurs auteurs. 5. Le partenariat démarre.",
      CONTACT_LINE,
    ],
    schemaType: "WebPage",
  },
  "/verification": {
    title: "Vérification de certificat — KMG Bibliothèque",
    description: "Vérifiez l'authenticité d'une publication certifiée par KMG Bibliothèque via son numéro ou QR code.",
    h1: "Vérification de certificat",
    paragraphs: [
      "Vérifiez l'authenticité d'une publication certifiée par KMG Bibliothèque : saisissez le numéro inscrit sur le certificat ou scannez son QR code.",
    ],
    schemaType: "WebPage",
  },
  "/abonnement": {
    title: "Abonnement — KMG Bibliothèque",
    description:
      "Abonnement Premium KMG Bibliothèque : inscription gratuite, de nombreux documents gratuits et des ouvrages réservés aux abonnés Premium.",
    h1: "Abonnement Premium",
    paragraphs: [
      "L'inscription à KMG Bibliothèque est gratuite et donne accès à de nombreux documents gratuits. Certains ouvrages sont réservés aux abonnés Premium.",
    ],
    schemaType: "WebPage",
  },
  "/confidentialite": {
    title: "Politique de confidentialité — KMG Mémoires & Livres PDF | KMG Bibliothèque",
    description:
      "Politique de confidentialité de l'application KMG Mémoires & Livres PDF et du site KMG Bibliothèque, publiés par KOT MUNON GRÂCE (KMG Multi Services).",
    h1: "Politique de confidentialité",
    paragraphs: [
      "Cette politique de confidentialité s'applique à l'application Android KMG Mémoires & Livres PDF (Google Play) et au site www.kmgbibliotheque.com (KMG Bibliothèque). Ils sont publiés par KOT MUNON GRÂCE (KMG Multi Services), développeur de l'application sur Google Play. Contact : kmgmultiservices98@gmail.com.",
      "Elle explique quelles données sont collectées (compte, lectures, contenus déposés), à quoi elles servent, quels prestataires les traitent, combien de temps elles sont conservées et comment supprimer votre compte (www.kmgbibliotheque.com/suppression-compte).",
    ],
    schemaType: "WebPage",
  },
  "/suppression-compte": {
    title: "Supprimer mon compte — KMG Bibliothèque",
    description:
      "Comment supprimer votre compte KMG Bibliothèque et vos données personnelles, depuis le site ou l'application.",
    h1: "Supprimer mon compte",
    paragraphs: [
      "Vous pouvez demander la suppression de votre compte KMG Bibliothèque et de vos données personnelles depuis votre profil, sur le site ou dans l'application.",
    ],
    schemaType: "WebPage",
  },
};

export function isStaticSeoPath(path: string): boolean {
  return Object.prototype.hasOwnProperty.call(STATIC_PAGES, path);
}

/** La page a-t-elle besoin de la liste des publications ? (évite une requête inutile) */
export function staticPageNeedsPublications(path: string): boolean {
  return !!STATIC_PAGES[path]?.list;
}

function listHtml(pubs: SeoPublication[], grouped: boolean): string {
  const item = (p: SeoPublication) =>
    `<li><a href="${esc(buildPublicationPath(p))}">${esc(clean(p.title))}</a>${
      clean(p.author) ? ` — ${esc(clean(p.author))}` : ""
    }</li>`;
  if (!grouped) return `<h2>Publications récentes</h2><ul>${pubs.map(item).join("")}</ul>`;
  const cats = [...new Set([...CATEGORY_ORDER, ...pubs.map((p) => p.category)])];
  return cats
    .map((c) => {
      const list = pubs.filter((p) => p.category === c);
      if (!list.length) return "";
      const label = CATEGORY_PLURAL[c] || categoryLabel(c);
      return `<h2><a href="/bibliotheque?categorie=${esc(c)}">${esc(label)}</a></h2><ul>${list.map(item).join("")}</ul>`;
    })
    .join("");
}

function catalogIndexHtml(pubs: SeoPublication[]): string {
  const idx = buildCatalogIndex(pubs);
  const links = (items: IndexEntry[], href: (e: IndexEntry) => string) =>
    `<ul>${items.map((e) => `<li><a href="${esc(href(e))}">${esc(e.label)}</a> (${e.count})</li>`).join("")}</ul>`;
  return [
    `<p>${idx.total} ouvrages.</p>`,
    idx.disciplines.length
      ? `<h2>Disciplines (classification de Dewey)</h2>` +
        idx.disciplines
          .map(
            (g) =>
              `<h3><a href="${esc(libraryUrl({ discipline: g.key }))}">${esc(g.label)}</a> (${g.count})</h3>` +
              links(g.divisions, (d) => libraryUrl({ discipline: d.key })),
          )
          .join("")
      : "",
    `<h2>Années</h2>` + links(idx.years, (e) => libraryUrl({ annee: e.label })),
    `<h2>Langues</h2>` + links(idx.languages, (e) => libraryUrl({ langue: e.key })),
    idx.institutions.length ? `<h2>Universités et établissements</h2>` + links(idx.institutions, (e) => libraryUrl({ etablissement: e.label })) : "",
    idx.keywords.length ? `<h2>Mots-clés</h2>` + links(idx.keywords, (e) => libraryUrl({ q: e.label })) : "",
    `<h2>Auteurs</h2>` + links(idx.authors, (e) => buildAuthorPath(e.label)),
  ].join("");
}

/** Page fixe connue → SeoPage, sinon null. `pubs` = publications publiées, plus récentes d'abord. */
export function staticPageSeo(path: string, pubs: SeoPublication[] = []): SeoPage | null {
  if (!isStaticSeoPath(path)) return null;
  const def = STATIC_PAGES[path];
  const url = path === "/" ? `${SITE_URL}/` : `${SITE_URL}${path}`;
  const shown = def.list === "all" ? pubs : typeof def.list === "number" ? pubs.slice(0, def.list) : [];

  const nav =
    `<nav aria-label="Navigation principale"><a href="/">Accueil</a> · <a href="/bibliotheque">Bibliothèque</a> · ` +
    CATEGORY_ORDER.map((c) => `<a href="/bibliotheque?categorie=${c}">${esc(CATEGORY_PLURAL[c])}</a>`).join(" · ") +
    ` · <a href="/a-propos">À propos</a> · <a href="/contact">Contact</a></nav>`;

  const bodyHtml = [
    `<main class="seo-prerender">`,
    nav,
    `<h1>${esc(def.h1)}</h1>`,
    ...def.paragraphs.map((t) => `<p>${esc(t)}</p>`),
    def.list === "index" ? catalogIndexHtml(pubs) : "",
    shown.length ? listHtml(shown, def.list === "all") : "",
    shown.length && def.list !== "all" ? `<p><a href="/bibliotheque">Voir toute la bibliothèque</a></p>` : "",
    `</main>`,
  ].join("");

  const site = { "@type": "WebSite", name: SITE_NAME, url: SITE_URL };
  const jsonLd: Record<string, unknown>[] = [
    def.schemaType === "WebSite"
      ? {
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: SITE_NAME,
          url: SITE_URL,
          inLanguage: "fr",
          publisher: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
        }
      : {
          "@context": "https://schema.org",
          "@type": def.schemaType,
          name: def.title,
          url,
          description: def.description,
          inLanguage: "fr",
          isPartOf: site,
        },
  ];
  if (shown.length) {
    jsonLd.push({
      "@context": "https://schema.org",
      "@type": "ItemList",
      numberOfItems: shown.length,
      itemListElement: shown.map((p, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: `${SITE_URL}${buildPublicationPath(p)}`,
        name: clean(p.title),
      })),
    });
  }

  return {
    path,
    title: def.title,
    description: def.description,
    image: DEFAULT_IMAGE,
    imageAlt: SITE_NAME,
    ogType: "website",
    extraMeta: [],
    jsonLd,
    bodyHtml,
  };
}
