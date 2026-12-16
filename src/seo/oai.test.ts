import { describe, expect, it } from "vitest";
import { handleOai, oaiIdentifier } from "./oai";
import type { SeoPublication } from "./pageSeo";

const now = new Date("2026-12-16T10:00:00Z");
const pub = (i: number, category: string, updated: string): SeoPublication => ({
  id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
  title: `Ouvrage ${i} & co`,
  author: "Auteur Test",
  description: "Présentation.",
  category,
  cover_image_url: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: updated,
  access_level: "free",
  language: "fr",
  keywords: ["éducation"],
  dewey_class: "370",
});
const pubs = [
  pub(1, "livre", "2026-03-01T08:00:00Z"),
  pub(2, "memoire", "2026-05-10T12:30:00Z"),
  pub(3, "memoire", "2026-11-20T09:15:00Z"),
];
const run = (q: string, list = pubs) => handleOai([...new URLSearchParams(q).entries()], list, now).xml;

describe("OAI-PMH", () => {
  it("Identify : nom, adresse, date la plus ancienne, granularité", () => {
    const xml = run("verb=Identify");
    expect(xml).toContain("<baseURL>https://www.kmgbibliotheque.com/oai</baseURL>");
    expect(xml).toContain("<protocolVersion>2.0</protocolVersion>");
    expect(xml).toContain("<earliestDatestamp>2026-03-01T08:00:00Z</earliestDatestamp>");
    expect(xml).toContain("<granularity>YYYY-MM-DDThh:mm:ssZ</granularity>");
    expect(xml).toContain('<request verb="Identify">');
  });

  it("erreurs : verbe inconnu, argument répété ou interdit, format non proposé", () => {
    expect(run("verb=Nope")).toContain('code="badVerb"');
    expect(run("")).toContain('code="badVerb"');
    expect(handleOai([["verb", "Identify"], ["verb", "Identify"]], pubs, now).xml).toContain('code="badArgument"');
    expect(run("verb=Identify&x=1")).toContain('code="badArgument"');
    expect(run("verb=ListRecords")).toContain('code="badArgument"');
    expect(run("verb=ListRecords&metadataPrefix=marc21")).toContain('code="cannotDisseminateFormat"');
    expect(run("verb=GetRecord&metadataPrefix=oai_dc&identifier=oai:autre:1")).toContain('code="idDoesNotExist"');
    expect(run("verb=ListRecords&metadataPrefix=oai_dc&resumptionToken=zzz")).toContain('code="badArgument"');
    expect(run("verb=ListRecords&resumptionToken=%%%")).toContain('code="badResumptionToken"');
  });

  it("ListRecords : Dublin Core échappé, ensembles, filtre par date et par ensemble", () => {
    const all = run("verb=ListRecords&metadataPrefix=oai_dc");
    expect(all.match(/<record>/g)).toHaveLength(3);
    expect(all).toContain("<dc:title>Ouvrage 1 &amp; co</dc:title>");
    expect(all).toContain("<dc:subject>370 Éducation</dc:subject>");
    expect(all).toContain("<dc:rights>info:eu-repo/semantics/openAccess</dc:rights>");
    expect(all).toContain("<setSpec>memoire</setSpec>");
    expect(all).not.toContain("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<oai_dc");

    const since = run("verb=ListIdentifiers&metadataPrefix=oai_dc&from=2026-05-10");
    expect(since.match(/<header>/g)).toHaveLength(2);
    const until = run("verb=ListIdentifiers&metadataPrefix=oai_dc&until=2026-05-10");
    expect(until.match(/<header>/g)).toHaveLength(2);
    const set = run("verb=ListIdentifiers&metadataPrefix=oai_dc&set=livre");
    expect(set.match(/<header>/g)).toHaveLength(1);
    expect(run("verb=ListRecords&metadataPrefix=oai_dc&from=2027-01-01")).toContain('code="noRecordsMatch"');
    expect(run("verb=ListRecords&metadataPrefix=oai_dc&from=2026-05-10&until=2026-12-01T00:00:00Z")).toContain('code="badArgument"');
    expect(run("verb=ListRecords&metadataPrefix=oai_dc&set=inconnu")).toContain('code="badArgument"');
  });

  it("GetRecord et pagination par jeton (100 notices par page)", () => {
    const one = run(`verb=GetRecord&metadataPrefix=oai_dc&identifier=${oaiIdentifier(pubs[1].id)}`);
    expect(one).toContain("<GetRecord><record>");
    const many = Array.from({ length: 150 }, (_, i) => pub(i + 10, "livre", `2026-02-01T00:00:${String(i % 60).padStart(2, "0")}Z`));
    const p1 = run("verb=ListIdentifiers&metadataPrefix=oai_dc", many);
    expect(p1.match(/<header>/g)).toHaveLength(100);
    const token = p1.match(/cursor="0">([^<]+)<\/resumptionToken>/)![1];
    const p2 = run(`verb=ListIdentifiers&resumptionToken=${token}`, many);
    expect(p2.match(/<header>/g)).toHaveLength(50);
    expect(p2).toContain('completeListSize="150" cursor="100"></resumptionToken>');
  });
});
