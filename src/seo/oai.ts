// Point d'accès OAI-PMH 2.0 (https://www.openarchives.org/OAI/openarchivesprotocol.html) :
// le protocole par lequel les catalogues et moteurs académiques (BASE, OpenAIRE, CORE, WorldCat…)
// moissonnent les notices d'une bibliothèque. Adresse : https://www.kmgbibliotheque.com/oai
//
// Code pur : reçoit les paramètres de la requête et les publications publiées, renvoie le XML.
// Le branchement HTTP est dans src/seo/edge.ts (onOaiRequest). Format proposé : oai_dc (Dublin Core).
import { buildDublinCoreXml } from "../lib/catalog";
import { publicationDublinCore, SITE_NAME, SITE_URL, type SeoPublication } from "./pageSeo";

export const OAI_BASE_URL = `${SITE_URL}/oai`;
export const OAI_ADMIN_EMAIL = "kmgmultiservices98@gmail.com"; // adresse publique de la page Contact
const REPOSITORY_ID = "kmgbibliotheque.com";
const PAGE_SIZE = 100;

export const OAI_SETS: { spec: string; name: string; category: string }[] = [
  { spec: "livre", name: "Livres", category: "livre" },
  { spec: "memoire", name: "Mémoires", category: "memoire" },
  { spec: "tfc", name: "Travaux de fin de cycle", category: "tfc" },
  { spec: "article", name: "Articles scientifiques", category: "article" },
];

const VERBS: Record<string, { required: string[]; optional: string[]; exclusive?: string }> = {
  Identify: { required: [], optional: [] },
  ListMetadataFormats: { required: [], optional: ["identifier"] },
  ListSets: { required: [], optional: [], exclusive: "resumptionToken" },
  ListIdentifiers: { required: ["metadataPrefix"], optional: ["from", "until", "set"], exclusive: "resumptionToken" },
  ListRecords: { required: ["metadataPrefix"], optional: ["from", "until", "set"], exclusive: "resumptionToken" },
  GetRecord: { required: ["identifier", "metadataPrefix"], optional: [] },
};

function x(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Date OAI (granularité à la seconde, UTC). */
export function oaiDate(iso: string | null | undefined): string {
  const d = new Date(iso || 0);
  return (Number.isNaN(d.getTime()) ? new Date(0) : d).toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function oaiIdentifier(id: string): string {
  return `oai:${REPOSITORY_ID}:${id}`;
}

function idFromIdentifier(identifier: string): string | null {
  const m = identifier.match(/^oai:kmgbibliotheque\.com:([0-9a-f-]{36})$/i);
  return m ? m[1].toLowerCase() : null;
}

/** « AAAA-MM-JJ » ou « AAAA-MM-JJThh:mm:ssZ » → instant (bornes incluses), sinon null. */
function parseOaiDate(v: string, end: boolean): { t: number; day: boolean } | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const t = Date.parse(`${v}T${end ? "23:59:59" : "00:00:00"}Z`);
    return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== v ? null : { t, day: true };
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(v)) {
    const t = Date.parse(v);
    return Number.isNaN(t) ? null : { t, day: false };
  }
  return null;
}

interface ListArgs {
  metadataPrefix: string;
  from?: string;
  until?: string;
  set?: string;
  offset: number;
}

function encodeToken(a: ListArgs): string {
  const raw = JSON.stringify([a.offset, a.metadataPrefix, a.from || "", a.until || "", a.set || ""]);
  return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeToken(token: string): ListArgs | null {
  try {
    const b64 = token.replace(/-/g, "+").replace(/_/g, "/");
    const [offset, metadataPrefix, from, until, set] = JSON.parse(atob(b64));
    if (!Number.isInteger(offset) || offset < 0 || typeof metadataPrefix !== "string") return null;
    return { offset, metadataPrefix, from: from || undefined, until: until || undefined, set: set || undefined };
  } catch {
    return null;
  }
}

function setSpecsOf(p: SeoPublication): string[] {
  return OAI_SETS.filter((s) => s.category === p.category).map((s) => s.spec);
}

function header(p: SeoPublication): string {
  return (
    `<header><identifier>${oaiIdentifier(p.id)}</identifier><datestamp>${oaiDate(p.updated_at || p.created_at)}</datestamp>` +
    setSpecsOf(p).map((s) => `<setSpec>${s}</setSpec>`).join("") +
    `</header>`
  );
}

function record(p: SeoPublication): string {
  const dc = buildDublinCoreXml(publicationDublinCore(p)).replace(/^<\?xml[^>]*\?>\s*/, "");
  return `<record>${header(p)}<metadata>${dc}</metadata></record>`;
}

/** Réponse OAI-PMH complète (XML) pour les paramètres reçus. */
export function handleOai(
  params: Array<[string, string]>,
  pubs: SeoPublication[],
  now: Date = new Date(),
): { status: number; xml: string } {
  const open =
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<OAI-PMH xmlns="http://www.openarchives.org/OAI/2.0/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ` +
    `xsi:schemaLocation="http://www.openarchives.org/OAI/2.0/ http://www.openarchives.org/OAI/2.0/OAI-PMH.xsd">\n` +
    `<responseDate>${oaiDate(now.toISOString())}</responseDate>\n`;
  const close = `\n</OAI-PMH>\n`;
  const error = (code: string, message: string, echo = false) => ({
    status: 200,
    xml:
      open +
      (echo ? requestEl() : `<request>${OAI_BASE_URL}</request>`) +
      `\n<error code="${code}">${x(message)}</error>` +
      close,
  });

  // Paramètres : chacun une seule fois.
  const args: Record<string, string> = {};
  for (const [k, v] of params) {
    if (k in args) return error("badArgument", `Argument répété : ${k}`);
    args[k] = v;
  }
  const verb = args.verb;
  function requestEl() {
    const attrs = Object.entries(args).map(([k, v]) => ` ${x(k)}="${x(v)}"`).join("");
    return `<request${attrs}>${OAI_BASE_URL}</request>`;
  }
  if (!verb || !(verb in VERBS)) return error("badVerb", verb ? `Verbe inconnu : ${verb}` : "Paramètre verb manquant");
  const rule = VERBS[verb];
  const allowed = new Set(["verb", ...rule.required, ...rule.optional, ...(rule.exclusive ? [rule.exclusive] : [])]);
  for (const k of Object.keys(args)) if (!allowed.has(k)) return error("badArgument", `Argument non autorisé : ${k}`);
  const exclusive = rule.exclusive && args[rule.exclusive] !== undefined;
  if (exclusive && Object.keys(args).length > 2) return error("badArgument", "resumptionToken doit être utilisé seul");
  if (!exclusive) for (const k of rule.required) if (!args[k]) return error("badArgument", `Argument manquant : ${k}`);

  const ok = (body: string) => ({ status: 200, xml: open + requestEl() + "\n" + body + close });
  const sorted = [...pubs].sort(
    (a, b) => oaiDate(a.updated_at || a.created_at).localeCompare(oaiDate(b.updated_at || b.created_at)) || a.id.localeCompare(b.id),
  );

  switch (verb) {
    case "Identify": {
      const earliest = sorted.length ? oaiDate(sorted[0].updated_at || sorted[0].created_at) : oaiDate(now.toISOString());
      return ok(
        `<Identify><repositoryName>${x(SITE_NAME)} — bibliothèque numérique académique</repositoryName>` +
          `<baseURL>${OAI_BASE_URL}</baseURL><protocolVersion>2.0</protocolVersion>` +
          `<adminEmail>${OAI_ADMIN_EMAIL}</adminEmail><earliestDatestamp>${earliest}</earliestDatestamp>` +
          `<deletedRecord>no</deletedRecord><granularity>YYYY-MM-DDThh:mm:ssZ</granularity>` +
          `<description><oai-identifier xmlns="http://www.openarchives.org/OAI/2.0/oai-identifier" ` +
          `xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ` +
          `xsi:schemaLocation="http://www.openarchives.org/OAI/2.0/oai-identifier http://www.openarchives.org/OAI/2.0/oai-identifier.xsd">` +
          `<scheme>oai</scheme><repositoryIdentifier>${REPOSITORY_ID}</repositoryIdentifier><delimiter>:</delimiter>` +
          `<sampleIdentifier>${oaiIdentifier("843f94c4-560c-4161-91d7-8eadf905aaf4")}</sampleIdentifier></oai-identifier></description>` +
          `</Identify>`,
      );
    }
    case "ListMetadataFormats": {
      if (args.identifier) {
        const id = idFromIdentifier(args.identifier);
        if (!id || !pubs.some((p) => p.id === id)) return error("idDoesNotExist", "Identifiant inconnu", true);
      }
      return ok(
        `<ListMetadataFormats><metadataFormat><metadataPrefix>oai_dc</metadataPrefix>` +
          `<schema>http://www.openarchives.org/OAI/2.0/oai_dc.xsd</schema>` +
          `<metadataNamespace>http://www.openarchives.org/OAI/2.0/oai_dc/</metadataNamespace></metadataFormat></ListMetadataFormats>`,
      );
    }
    case "ListSets": {
      if (exclusive) return error("badResumptionToken", "Jeton invalide ou expiré", true);
      return ok(`<ListSets>${OAI_SETS.map((s) => `<set><setSpec>${s.spec}</setSpec><setName>${x(s.name)}</setName></set>`).join("")}</ListSets>`);
    }
    case "GetRecord": {
      if (args.metadataPrefix !== "oai_dc") return error("cannotDisseminateFormat", "Seul oai_dc est proposé", true);
      const id = idFromIdentifier(args.identifier);
      const p = id ? pubs.find((q) => q.id === id) : undefined;
      if (!p) return error("idDoesNotExist", "Identifiant inconnu", true);
      return ok(`<GetRecord>${record(p)}</GetRecord>`);
    }
    case "ListIdentifiers":
    case "ListRecords": {
      let a: ListArgs;
      if (exclusive) {
        const t = decodeToken(args.resumptionToken);
        if (!t) return error("badResumptionToken", "Jeton invalide ou expiré", true);
        a = t;
      } else {
        a = { metadataPrefix: args.metadataPrefix, from: args.from, until: args.until, set: args.set, offset: 0 };
      }
      if (a.metadataPrefix !== "oai_dc") return error("cannotDisseminateFormat", "Seul oai_dc est proposé", true);
      const from = a.from ? parseOaiDate(a.from, false) : null;
      const until = a.until ? parseOaiDate(a.until, true) : null;
      if ((a.from && !from) || (a.until && !until)) return error("badArgument", "Date invalide (AAAA-MM-JJ ou AAAA-MM-JJThh:mm:ssZ)", true);
      if (from && until && from.day !== until.day) return error("badArgument", "from et until doivent avoir la même granularité", true);
      if (from && until && from.t > until.t) return error("badArgument", "from est postérieur à until", true);
      if (a.set && !OAI_SETS.some((s) => s.spec === a.set)) return error("badArgument", "Ensemble inconnu", true);

      const matching = sorted.filter((p) => {
        const t = Date.parse(oaiDate(p.updated_at || p.created_at));
        if (from && t < from.t) return false;
        if (until && t > until.t) return false;
        if (a.set && !setSpecsOf(p).includes(a.set)) return false;
        return true;
      });
      if (exclusive && a.offset >= matching.length) return error("badResumptionToken", "Jeton invalide ou expiré", true);
      if (!matching.length) return error("noRecordsMatch", "Aucune notice ne correspond", true);
      const page = matching.slice(a.offset, a.offset + PAGE_SIZE);
      const next = a.offset + PAGE_SIZE < matching.length ? encodeToken({ ...a, offset: a.offset + PAGE_SIZE }) : "";
      const token =
        exclusive || next
          ? `<resumptionToken completeListSize="${matching.length}" cursor="${a.offset}">${next}</resumptionToken>`
          : "";
      const items = verb === "ListRecords" ? page.map(record).join("\n") : page.map(header).join("\n");
      return ok(`<${verb}>\n${items}\n${token}</${verb}>`);
    }
  }
  return error("badVerb", "Verbe inconnu");
}
