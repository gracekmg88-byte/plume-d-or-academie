import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Download, Eye, Loader2, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import {
  formatUSD, periodLabel, useAuthorDashboard, useMyAdjustments, useMyPayments, useMyStatements,
  type MonthPoint, type Statement, type StatementBook,
} from "@/hooks/useAuthorSpace";
import { downloadStatementPdf } from "@/lib/statement-pdf";

function Tile({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl sm:text-2xl font-bold tabular-nums">{value}</div>
      {hint && <div className="text-xs text-muted-foreground mt-0.5">{hint}</div>}
    </div>
  );
}

function MonthTooltip({ active, payload }: { active?: boolean; payload?: { payload: MonthPoint }[] }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      <div className="font-medium capitalize">{periodLabel(d.period)}</div>
      <div className="text-muted-foreground">{d.pages} page{d.pages > 1 ? "s" : ""} admissible{d.pages > 1 ? "s" : ""}</div>
      {d.amount != null && <div className="text-muted-foreground">{formatUSD(d.amount)}</div>}
    </div>
  );
}

/** Évolution mensuelle des pages lues (une seule série : pas de légende, le titre la nomme). */
function MonthlyChart({ data }: { data: MonthPoint[] }) {
  const [table, setTable] = useState(false);
  const points = data.map((d) => ({ ...d, label: periodLabel(d.period, true) }));
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-medium">Pages admissibles lues par mois</h4>
        <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setTable((t) => !t)}>{table ? "Graphique" : "Tableau"}</Button>
      </div>
      {table ? (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left"><tr><th className="p-2">Mois</th><th className="p-2 text-right">Pages</th><th className="p-2 text-right">Gains</th></tr></thead>
            <tbody>{[...data].reverse().map((d) => (
              <tr key={d.period} className="border-t"><td className="p-2 capitalize">{periodLabel(d.period)}</td><td className="p-2 text-right tabular-nums">{d.pages}</td><td className="p-2 text-right tabular-nums">{d.amount != null ? formatUSD(d.amount) : "—"}</td></tr>
            ))}</tbody>
          </table>
        </div>
      ) : (
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={points} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeOpacity={0.6} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} interval="preserveStartEnd" minTickGap={8} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} width={52}
                tickFormatter={(v: number) => v.toLocaleString("fr-FR").replace(/\s/g, " ")} />
              <Tooltip content={<MonthTooltip />} cursor={{ fill: "hsl(var(--muted))", opacity: 0.5 }} />
              <Bar dataKey="pages" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

export function AuthorDashboardPanel() {
  const { data: d, isLoading, error } = useAuthorDashboard();
  if (isLoading) return <div className="py-8 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  if (error || !d) return <p className="text-sm text-muted-foreground">Statistiques indisponibles pour le moment.</p>;

  const ranked = [...d.books].sort((a, b) => b.eligible_pages - a.eligible_pages);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Tile label="Ouvrages soumis" value={d.submitted} />
        <Tile label="Ouvrages publiés" value={d.published} />
        <Tile label="Pages réellement lues" value={d.eligible_pages_total} hint={`${d.eligible_pages_month} ce mois-ci`} />
        <Tile label="Lecteurs uniques" value={d.unique_readers} />
        <Tile label="Revenus du mois en cours" value={d.month_estimate != null ? formatUSD(d.month_estimate) : "En cours"} hint={d.month_estimate != null ? "Estimation provisoire" : "Calculés à la clôture du mois"} />
        <Tile label="Revenus cumulés" value={formatUSD(d.earned_total)} />
        <Tile label="Disponible au retrait" value={formatUSD(d.available)} hint={d.in_progress > 0 ? `${formatUSD(d.in_progress)} en cours de retrait` : undefined} />
        <Tile label="Déjà payé" value={formatUSD(d.paid)} />
      </div>

      <Card>
        <CardContent className="pt-6"><MonthlyChart data={d.monthly} /></CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="font-serif text-xl">Statistiques par ouvrage</CardTitle>
          <CardDescription>Classement de vos ouvrages publiés selon les pages admissibles lues.</CardDescription></CardHeader>
        <CardContent>
          {ranked.length === 0 ? <p className="text-sm text-muted-foreground">Aucun ouvrage publié pour le moment.</p> : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left"><tr>
                  <th className="p-2">#</th><th className="p-2">Ouvrage</th><th className="p-2 text-right">Pages lues</th>
                  <th className="p-2 text-right">Ce mois</th><th className="p-2 text-right">Lecteurs</th><th className="p-2 text-right">Revenus</th>
                </tr></thead>
                <tbody>{ranked.map((b, i) => (
                  <tr key={b.publication_id} className="border-t">
                    <td className="p-2 text-muted-foreground">{i + 1}</td>
                    <td className="p-2 font-medium min-w-40">{b.title}</td>
                    <td className="p-2 text-right tabular-nums">{b.eligible_pages}</td>
                    <td className="p-2 text-right tabular-nums">{b.pages_this_month}</td>
                    <td className="p-2 text-right tabular-nums">{b.unique_readers}</td>
                    <td className="p-2 text-right tabular-nums whitespace-nowrap">{formatUSD(b.revenue)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function StatementRow({ st }: { st: Statement }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const books = (Array.isArray(st.books) ? st.books : []) as unknown as StatementBook[];
  const download = async () => {
    setBusy(true);
    try { await downloadStatementPdf(st); } catch { toast.error("Téléchargement impossible. Réessayez."); } finally { setBusy(false); }
  };
  return (
    <div className="rounded-xl border bg-card p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center gap-2 justify-between">
        <div>
          <div className="font-semibold capitalize">{periodLabel(st.period)}</div>
          <div className="text-xs text-muted-foreground">{st.eligible_pages} pages admissibles sur {st.total_eligible_pages} · {(Number(st.share_ratio) * 100).toLocaleString("fr-FR", { maximumFractionDigits: 3 })} % du fonds de {formatUSD(st.author_fund)}</div>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-bold tabular-nums">{formatUSD(st.amount_earned)}</span>
          <Button size="sm" variant="ghost" onClick={() => setOpen((o) => !o)} aria-label="Détail"><Eye className="h-4 w-4" /></Button>
          <Button size="sm" variant="outline" onClick={download} disabled={busy} className="gap-1.5">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}PDF
          </Button>
        </div>
      </div>
      {open && (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left"><tr><th className="p-2">Ouvrage</th><th className="p-2 text-right">Pages lues</th><th className="p-2 text-right">Admissibles</th><th className="p-2 text-right">Montant</th></tr></thead>
            <tbody>{books.map((b) => (
              <tr key={b.publication_id} className="border-t"><td className="p-2">{b.title}</td><td className="p-2 text-right tabular-nums">{b.pages_read}</td><td className="p-2 text-right tabular-nums">{b.eligible_pages}</td><td className="p-2 text-right tabular-nums whitespace-nowrap">{formatUSD(b.amount)}</td></tr>
            ))}</tbody>
          </table>
          <div className="p-2 text-xs text-muted-foreground border-t">Déjà payé à la clôture : {formatUSD(st.paid_to_date)} · Solde restant à la clôture : {formatUSD(st.balance_after)}</div>
        </div>
      )}
    </div>
  );
}

export function AuthorEarningsPanel({ withdrawals }: { withdrawals?: React.ReactNode }) {
  const { data: d } = useAuthorDashboard();
  const { data: statements = [], isLoading } = useMyStatements();
  const { data: adjustments = [] } = useMyAdjustments();
  const { data: payments = [] } = useMyPayments();

  return (
    <div className="space-y-6">
      {d && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Tile label="Revenus cumulés" value={formatUSD(d.earned_total)} />
          <Tile label="Disponible au retrait" value={formatUSD(d.available)} />
          <Tile label="En cours de retrait" value={formatUSD(d.in_progress)} />
          <Tile label="Déjà payé" value={formatUSD(d.paid)} />
        </div>
      )}
      {withdrawals}
      <Card>
        <CardHeader><CardTitle className="font-serif text-xl">Relevés mensuels</CardTitle>
          <CardDescription>Chaque relevé est établi à la clôture du mois et ne change plus ensuite.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          {isLoading ? <Loader2 className="h-5 w-5 animate-spin text-primary" /> : statements.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucun relevé pour le moment. Le premier sera disponible après la clôture du mois au cours duquel vos ouvrages auront été lus.</p>
          ) : statements.map((st) => <StatementRow key={st.id} st={st} />)}
        </CardContent>
      </Card>
      {adjustments.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="font-serif text-xl">Retenues et corrections</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {adjustments.map((a) => (
              <div key={a.id} className="flex items-start justify-between gap-3 text-sm border-b last:border-0 pb-2">
                <div><div>{a.reason}</div><div className="text-xs text-muted-foreground">{new Date(a.created_at).toLocaleDateString("fr-FR")}</div></div>
                <span className={Number(a.amount) < 0 ? "text-destructive font-medium tabular-nums" : "font-medium tabular-nums"}>{formatUSD(a.amount)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader><CardTitle className="font-serif text-xl flex items-center gap-2"><Wallet className="h-5 w-5" />Paiements reçus</CardTitle></CardHeader>
        <CardContent>
          {payments.length === 0 ? <p className="text-sm text-muted-foreground">Aucun paiement pour le moment.</p> : (
            <div className="space-y-2">{payments.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 text-sm border-b last:border-0 pb-2">
                <div><div className="font-medium">{formatUSD(p.amount)}</div><div className="text-xs text-muted-foreground">{new Date(p.paid_at).toLocaleDateString("fr-FR")} · réf. {p.transaction_reference}</div></div>
              </div>
            ))}</div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
