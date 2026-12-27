// Lecture d'une liste d'étudiants collée (Excel, Word, e-mail) ou importée (CSV) : une personne par ligne.
export interface Beneficiary { email: string; name: string }
export interface ParsedList { people: Beneficiary[]; duplicates: number; rejected: string[] }

const EMAIL = /[^\s,;:<>()"'|]+@[^\s,;:<>()"'|]+\.[^\s,;:<>()"'|]+/g;

export function parseBeneficiaries(text: string): ParsedList {
  const people: Beneficiary[] = [];
  const rejected: string[] = [];
  const seen = new Set<string>();
  let duplicates = 0;
  let first = true;
  text.split(/\r?\n/).forEach((raw) => {
    const line = raw.replace(/\ufeff/g, "").trim();
    if (!line) return;
    const isFirst = first;
    first = false;
    const emails = line.match(EMAIL) ?? [];
    if (!emails.length) {
      // Première ligne = titres d'un tableau (« Nom ; E-mail ») : ignorée sans alerte.
      if (!isFirst || !/e-?mail|courriel|adresse/i.test(line)) rejected.push(line);
      return;
    }
    // Le nom n'est repris que s'il n'y a qu'une adresse sur la ligne.
    const name = emails.length > 1 ? "" : line.replace(emails[0], " ")
      .replace(/[\t;,|<>"():]+/g, " ").replace(/\s+/g, " ").replace(/^\d+[.)]?\s+/, "").trim().slice(0, 160);
    for (const found of emails) {
      const email = found.replace(/[.]+$/, "").toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) { rejected.push(line); continue; }
      if (seen.has(email)) { duplicates++; continue; }
      seen.add(email);
      people.push({ email, name });
    }
  });
  return { people, duplicates, rejected };
}

/** Fichier CSV ou texte : UTF-8, sinon Windows-1252 (CSV enregistré par Excel en français). */
export function decodeList(bytes: ArrayBuffer): string {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { return new TextDecoder("windows-1252").decode(bytes); }
}
