import { UserPlus } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useSignupStats, type SignupStats } from "@/hooks/useSignupStats";
import type { InviteEvent, InviteSource } from "@/lib/signup-invite";

const SOURCES: { key: InviteSource; label: string }[] = [
  { key: "reading", label: "Pendant la lecture" },
  { key: "favorite", label: "Bouton « Favori »" },
  { key: "note", label: "Bouton « Notes »" },
];

const count = (s: SignupStats, source: InviteSource, event: InviteEvent) =>
  s.invites.find((i) => i.source === source && i.event === event)?.count ?? 0;

/** Inscriptions et efficacité de l'invitation à créer un compte (30 derniers jours). */
export function SignupStatsCard() {
  const { data, isError } = useSignupStats(30);
  if (isError || !data) return null;
  const last = (n: number) => data.daily.slice(-n).reduce((sum, d) => sum + d.count, 0);
  const figures = [
    ["Aujourd'hui", last(1)], ["7 derniers jours", last(7)], ["30 derniers jours", last(30)], ["Total des comptes", data.total],
  ] as const;

  return (
    <Card className="shadow-elegant">
      <CardHeader>
        <CardTitle className="font-serif text-lg flex items-center gap-2">
          <UserPlus className="h-5 w-5 text-primary" /> Inscriptions
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <dl className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {figures.map(([label, value]) => (
            <div key={label} className="rounded-lg bg-muted/50 p-3">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="text-2xl font-bold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <div>
          <p className="text-sm font-medium mb-1">Invitation à s'inscrire, 30 derniers jours</p>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Où</TableHead>
                <TableHead className="text-right">Affichée</TableHead>
                <TableHead className="text-right">« Plus tard »</TableHead>
                <TableHead className="text-right">Comptes créés</TableHead>
                <TableHead className="text-right">Connexions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {SOURCES.map(({ key, label }) => (
                <TableRow key={key}>
                  <TableCell>{label}</TableCell>
                  {(["shown", "later", "created", "login"] as const).map((e) => (
                    <TableCell key={e} className="text-right tabular-nums">{count(data, key, e)}</TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="mt-2 text-xs text-muted-foreground">
            « Connexions » : personnes qui avaient déjà un compte. Le compteur est anonyme : il ne dit pas qui a vu le message.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
