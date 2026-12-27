// Partenariat avec les universités : formules proposées, contenu du contrat et contrôles.
// Les formules servent à la page publique (/partenariat-universites) et préremplissent le contrat
// dans l'administration (/admin/partenariats), où chaque valeur reste modifiable.

export interface PartnershipOffer {
  code: "pilote" | "essentiel" | "campus" | "universite" | "grande";
  name: string;
  target: string;
  amount: number; // USD, pour toute la durée
  months: number;
  accounts: number; // comptes Premium inclus
  works: number; // travaux vérifiés et publiés, inclus
}

export const PARTNERSHIP_OFFERS: PartnershipOffer[] = [
  { code: "pilote", name: "Pilote", target: "Pour essayer avant de s'engager", amount: 0, months: 3, accounts: 20, works: 10 },
  { code: "essentiel", name: "Essentiel", target: "Institut supérieur ou une faculté", amount: 300, months: 12, accounts: 50, works: 25 },
  { code: "campus", name: "Campus", target: "Établissement de taille moyenne", amount: 750, months: 12, accounts: 150, works: 100 },
  { code: "universite", name: "Université", target: "Université à plusieurs facultés", amount: 1500, months: 12, accounts: 400, works: 250 },
  { code: "grande", name: "Grande université", target: "Plusieurs campus", amount: 3000, months: 12, accounts: 1000, works: 500 },
];

export type ContractStatus = "draft" | "sent" | "signed" | "terminated";
export const STATUS_LABEL: Record<ContractStatus, string> = {
  draft: "Brouillon", sent: "Envoyé", signed: "Signé", terminated: "Résilié",
};

export interface ContractTerms {
  institution_name: string;
  institution_address: string;
  institution_legal_ref: string;
  institution_email: string;
  institution_phone: string;
  signatory_name: string;
  signatory_title: string;
  kmg_name: string;
  kmg_address: string;
  kmg_rccm: string;
  kmg_id_nat: string;
  kmg_tax_id: string;
  kmg_signatory_name: string;
  kmg_signatory_title: string;
  offer_name: string;
  amount: number;
  payment: "once" | "twice";
  duration_months: number;
  accounts: number;
  works: number;
  start_date: string; // AAAA-MM-JJ
  jurisdiction: string;
  special_terms: string;
}

export interface PartnershipContract {
  id: string;
  reference: string;
  status: ContractStatus;
  terms: ContractTerms;
  created_at: string;
  updated_at: string;
  signed_at: string | null;
}

export const KMG_FIELDS = [
  "kmg_name", "kmg_address", "kmg_rccm", "kmg_id_nat", "kmg_tax_id", "kmg_signatory_name", "kmg_signatory_title",
] as const;

/** Nouveau contrat. L'identité légale de KMG est reprise du dernier contrat enregistré. */
export function emptyTerms(previous?: ContractTerms, today = new Date()): ContractTerms {
  const offer = PARTNERSHIP_OFFERS[1];
  const base: ContractTerms = {
    institution_name: "", institution_address: "", institution_legal_ref: "", institution_email: "", institution_phone: "",
    signatory_name: "", signatory_title: "Recteur",
    kmg_name: "KMG Multi Services", kmg_address: "", kmg_rccm: "", kmg_id_nat: "", kmg_tax_id: "",
    kmg_signatory_name: "Grâce KOT MUNON", kmg_signatory_title: "Directeur général",
    offer_name: "", amount: 0, payment: "once", duration_months: 12, accounts: 0, works: 0,
    start_date: `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`,
    jurisdiction: previous?.jurisdiction ?? "", special_terms: "",
  };
  if (previous) for (const k of KMG_FIELDS) base[k] = previous[k] ?? base[k];
  return applyOffer(base, offer);
}

export function applyOffer(t: ContractTerms, o: PartnershipOffer): ContractTerms {
  return { ...t, offer_name: o.name, amount: o.amount, duration_months: o.months, accounts: o.accounts, works: o.works };
}

/**
 * Informations encore vides : le contrat les imprime en pointillés. Les informations légales de KMG
 * (adresse, RCCM, Id. Nat., impôt) sont facultatives : vides, elles n'apparaissent pas du tout.
 */
export function missingFields(t: ContractTerms): string[] {
  const labels: [keyof ContractTerms, string][] = [
    ["institution_name", "nom de l'université"], ["institution_address", "adresse de l'université"],
    ["signatory_name", "nom du signataire de l'université"], ["signatory_title", "fonction du signataire"],
    ["start_date", "date de début"], ["jurisdiction", "ville des tribunaux compétents"],
  ];
  return labels.filter(([k]) => !String(t[k] ?? "").trim()).map(([, l]) => l);
}

const UNITS = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize",
  "quatorze", "quinze", "seize", "dix-sept", "dix-huit", "dix-neuf"];
const TENS: Record<number, string> = { 2: "vingt", 3: "trente", 4: "quarante", 5: "cinquante", 6: "soixante", 8: "quatre-vingt" };

function below100(n: number): string {
  if (n < 20) return UNITS[n];
  let ten = Math.floor(n / 10);
  if (ten === 7 || ten === 9) ten -= 1;
  const rest = n - ten * 10;
  if (rest === 0) return ten === 8 ? "quatre-vingts" : TENS[ten];
  if ((rest === 1 || rest === 11) && ten !== 8) return `${TENS[ten]} et ${UNITS[rest]}`;
  return `${TENS[ten]}-${UNITS[rest]}`;
}
function below1000(n: number): string {
  const h = Math.floor(n / 100), rest = n % 100;
  if (!h) return below100(rest);
  const head = h === 1 ? "cent" : `${UNITS[h]} cent${rest ? "" : "s"}`;
  return rest ? `${head} ${below100(rest)}` : head;
}
/** Nombre entier (0 à 999 999) en toutes lettres. */
export function numberToFrench(n: number): string {
  const th = Math.floor(n / 1000), rest = n % 1000;
  if (!th) return below1000(rest);
  // « cent » et « quatre-vingt » restent invariables devant « mille ».
  const head = th === 1 ? "mille" : `${below1000(th).replace(/(cent|vingt)s$/, "$1")} mille`;
  return rest ? `${head} ${below1000(rest)}` : head;
}

export const formatAmount = (n: number) => `${String(n).replace(/\B(?=(\d{3})+$)/g, " ")} USD`;

export function longDate(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  return new Date(`${iso}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })
    .replace(/^1 /, "1er ");
}

const BLANK = "................................";
const v = (s: string) => (s ?? "").trim() || BLANK;

export interface ContractArticle { title: string; paragraphs: string[] }

export function contractParties(t: ContractTerms): string[] {
  const contact = [t.institution_email, t.institution_phone].map((x) => x.trim()).filter(Boolean).join(", ");
  const legal = ([["ayant son siège à", t.kmg_address], ["RCCM :", t.kmg_rccm], ["Id. Nat. :", t.kmg_id_nat], ["numéro d'impôt :", t.kmg_tax_id]] as const)
    .filter(([, x]) => (x ?? "").trim()).map(([label, x]) => `${label} ${x.trim()}, `).join("");
  return [
    `${v(t.kmg_name)}, éditeur de la plateforme KMG Bibliothèque (www.kmgbibliotheque.com), ${legal}représenté par ${v(t.kmg_signatory_name)}, ${v(t.kmg_signatory_title)}, ci-après « KMG », d'une part ;`,
    `${v(t.institution_name)}, ayant son siège à ${v(t.institution_address)}${t.institution_legal_ref.trim() ? `, ${t.institution_legal_ref.trim()}` : ""}${contact ? `, contact : ${contact}` : ""}, représentée par ${v(t.signatory_name)}, ${v(t.signatory_title)}, ci-après « l'Université », d'autre part.`,
  ];
}

export function contractArticles(t: ContractTerms): ContractArticle[] {
  const price = t.amount === 0
    ? ["Le présent partenariat est consenti à titre gratuit pour toute sa durée. Il ne crée aucune obligation de souscrire ensuite une formule payante."]
    : [
        `En contrepartie des services décrits à l'article 2, l'Université verse à KMG la somme forfaitaire de ${formatAmount(t.amount)} (${numberToFrench(t.amount)} dollars américains) pour toute la durée du contrat. Les taxes légalement dues s'y ajoutent, le cas échéant.`,
        t.payment === "twice"
          ? "Le paiement s'effectue en deux tranches égales : la première dans les trente (30) jours suivant la signature, la seconde au plus tard à la moitié de la durée du contrat."
          : "Le paiement s'effectue en une seule fois, dans les trente (30) jours suivant la signature.",
        "Chaque paiement donne lieu à un reçu ou à une facture. En cas de retard de plus de trente (30) jours après un rappel écrit, KMG peut suspendre les comptes Premium jusqu'à la régularisation.",
      ];
  const list: ContractArticle[] = [
    { title: "Objet", paragraphs: [
      "Le présent contrat fixe les conditions dans lesquelles KMG diffuse en ligne les travaux académiques que l'Université lui confie et ouvre à la communauté universitaire l'accès aux ouvrages Premium de KMG Bibliothèque.",
    ] },
    { title: `Services fournis par KMG (formule « ${v(t.offer_name)} »)`, paragraphs: [
      `a) Publication : KMG vérifie et met en ligne jusqu'à ${t.works} travaux de l'Université (mémoires, TFC, thèses) pendant la durée du contrat. Le nom de l'Université figure sur la fiche de chaque travail. Les articles scientifiques soumis à une évaluation par des experts ne sont pas inclus.`,
      `b) Accès Premium : KMG ouvre jusqu'à ${t.accounts} comptes Premium nominatifs, au plus tard dix (10) jours ouvrables après réception de la liste des bénéficiaires. Ces comptes prennent fin avec le contrat.`,
      "c) Suivi : KMG remet à l'Université, à la fin du contrat, un bilan des travaux publiés et de leurs consultations.",
      "Les travaux ou comptes supplémentaires font l'objet d'un accord écrit préalable sur leur prix.",
    ] },
    { title: "Engagements de l'Université", paragraphs: [
      "L'Université désigne un interlocuteur unique, transmet les travaux en version définitive au format PDF avec leurs informations (titre, auteur, année, faculté, résumé), et fournit la liste des bénéficiaires des comptes Premium.",
      "Elle garantit avoir obtenu l'autorisation écrite de chaque auteur pour la diffusion en ligne de son travail, et informe les bénéficiaires que leur compte est personnel.",
    ] },
    { title: "Conditions financières", paragraphs: price },
    { title: "Droits d'auteur", paragraphs: [
      "Les auteurs et l'Université conservent tous leurs droits. L'autorisation accordée à KMG est non exclusive et limitée à l'hébergement, au référencement et à la consultation en ligne des travaux sur KMG Bibliothèque.",
      "Les travaux confiés par l'Université sont consultables gratuitement. KMG ne les vend pas et ne les cède pas à des tiers.",
      "KMG peut refuser un travail non conforme ou suspecté de plagiat. À la demande écrite et motivée de l'auteur ou de l'Université, KMG retire un travail dans les quinze (15) jours.",
    ] },
    { title: "Données personnelles", paragraphs: [
      "Les noms et adresses électroniques des bénéficiaires servent uniquement à l'ouverture et à la gestion de leurs comptes. Chaque partie les protège et respecte la législation applicable en matière de données personnelles. KMG ne les communique pas à des tiers à des fins commerciales.",
    ] },
    { title: "Communication", paragraphs: [
      "Chaque partie peut mentionner le partenariat et utiliser le nom et le logo de l'autre à cette seule fin, pendant la durée du contrat. Tout autre usage requiert un accord écrit.",
    ] },
    { title: "Durée et renouvellement", paragraphs: [
      `Le contrat prend effet le ${longDate(t.start_date) || BLANK} pour une durée de ${t.duration_months} mois. Il ne se renouvelle pas automatiquement : son renouvellement fait l'objet d'un accord écrit entre les parties.`,
    ] },
    { title: "Disponibilité et responsabilité", paragraphs: [
      "KMG met en œuvre les moyens raisonnables pour assurer la disponibilité de la plateforme. Elle ne répond pas des interruptions dues à la maintenance, au réseau internet, à l'électricité ou à un cas de force majeure.",
      "Chaque auteur demeure responsable du contenu de son travail.",
    ] },
    { title: "Résiliation", paragraphs: [
      "Si une partie manque à ses obligations et n'y remédie pas dans les trente (30) jours suivant une mise en demeure écrite, l'autre partie peut résilier le contrat. Si le manquement vient de KMG, la part du prix correspondant à la période restante est remboursée.",
      "Après la fin du contrat, les travaux déjà publiés restent en ligne, sauf demande écrite de retrait de l'Université.",
    ] },
    { title: "Règlement des différends", paragraphs: [
      `Le contrat est soumis au droit de la République démocratique du Congo. Les parties recherchent d'abord une solution amiable pendant trente (30) jours ; à défaut, le différend est porté devant les juridictions compétentes de ${v(t.jurisdiction)}.`,
    ] },
  ];
  if (t.special_terms.trim()) {
    list.push({ title: "Clauses particulières", paragraphs: [
      ...t.special_terms.trim().split(/\n+/).map((p) => p.trim()).filter(Boolean),
      "En cas de contradiction, les présentes clauses particulières l'emportent sur les autres articles.",
    ] });
  }
  return list;
}
