// Bouton « Citer » de la fiche d'une publication : fenêtre avec la référence aux formats APA, ISO 690,
// MLA et BibTeX, et un bouton pour la copier (texte brut, prêt à coller dans un mémoire).
import { Fragment, useMemo, useState } from "react";
import { Check, Copy, Quote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "sonner";
import { buildCitation, CITATION_FORMATS, type CitationFormat, type CitationInput } from "@/lib/citation";
import { cn } from "@/lib/utils";

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* repli ci-dessous (appli Android, ancien navigateur) */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/** Affiche le texte en mettant le titre en italique (une seule fois). */
function WithItalic({ text, italic }: { text: string; italic?: string }) {
  if (!italic) return <>{text}</>;
  const at = text.indexOf(italic);
  if (at < 0) return <>{text}</>;
  return (
    <Fragment>
      {text.slice(0, at)}<em>{italic}</em>{text.slice(at + italic.length)}
    </Fragment>
  );
}

export function CiteButton(props: Omit<CitationInput, "accessed">) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<CitationFormat>("apa");
  const [copied, setCopied] = useState(false);
  const citation = useMemo(
    () => buildCitation(format, props),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [format, props.title, props.author, props.category, props.createdAt, props.url, props.publicationNumber],
  );

  const copy = async () => {
    if (await copyText(citation.text)) {
      setCopied(true);
      toast.success(t("cite.copied"));
      setTimeout(() => setCopied(false), 2000);
    } else {
      toast.error(t("cite.copyFailed"));
    }
  };

  return (
    <>
      <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setOpen(true)}>
        <Quote className="h-4 w-4" /> {t("cite.button")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="font-serif">{t("cite.title")}</DialogTitle>
            <DialogDescription>{t("cite.help")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label={t("cite.title")}>
            {CITATION_FORMATS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={format === f.id}
                onClick={() => { setFormat(f.id); setCopied(false); }}
                className={cn(
                  "rounded-full border px-3 py-1 text-sm transition",
                  format === f.id ? "border-amber-500 bg-amber-500/10 font-medium" : "border-border hover:border-amber-500/50",
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div
            data-testid="citation-text"
            className={cn(
              "rounded-lg border bg-muted/40 p-3 text-sm leading-relaxed break-words select-all",
              format === "bibtex" && "font-mono text-xs whitespace-pre-wrap",
            )}
          >
            <WithItalic text={citation.text} italic={citation.italic} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">{t("cite.note")}</p>
            <Button size="sm" className="gap-1.5" onClick={copy}>
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? t("cite.copiedShort") : t("cite.copy")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
