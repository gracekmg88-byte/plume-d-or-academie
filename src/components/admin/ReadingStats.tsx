import { useState } from "react";
import { Link } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { BarChart3, Loader2 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

interface Totals { opens: number; reads: number; readers: number; books: number; seconds: number }
interface Stats {
  bucket: "day" | "month";
  totals: Totals;
  previous: Totals | null;
  series: { day: string; opens: number; reads: number }[];
  categories: { category: string; opens: number; reads: number }[];
  top: { publication_id: string; title: string; author: string; opens: number; reads: number; readers: number; seconds: number }[];
}

const PERIODS: { days: number | null; label: string }[] = [
  { days: 7, label: "7 jours" }, { days: 30, label: "30 jours" }, { days: 90, label: "90 jours" }, { days: null, label: "Depuis le début" },
];
const CATEGORIES: Record<string, string> = { livre: "Livres", memoire: "Mémoires", tfc: "TFC", article: "Articles" };

export function formatReadingTime(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const min = Math.floor(seconds / 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;
}

const dayLabel = (iso: string, bucket: Stats["bucket"], long = false) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-FR", bucket === "month"
    ? { month: long ? "long" : "short", year: long ? "numeric" : "2-digit", timeZone: "UTC" }
    : { day: "numeric", month: long ? "long" : "short", timeZone: "UTC" });

/** Statistiques de lecture des membres connectés, sans les visites des administrateurs. */
export function ReadingStats({ title, authorsOnly = false }: { title: string; authorsOnly?: boolean }) {
  const [days, setDays] = useState<number | null>(30);
  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ["admin-reading-stats", days, authorsOnly],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_reading_stats", { _days: days, _authors_only: authorsOnly });
      if (error) throw error;
      return data as unknown as Stats;
    },
  });

  const t = data?.totals;
  const figures = t ? [
    { key: "reads", label: "Lectures", value: t.reads, prev: data.previous?.reads },
    { key: "readers", label: "Lecteurs", value: t.readers, prev: data.previous?.readers },
    { key: "books", label: "Ouvrages ouverts", value: t.books, prev: data.previous?.books },
    { key: "seconds", label: "Temps de lecture", value: t.seconds, prev: data.previous?.seconds, time: true },
  ] : [];

  return (
    <Card className="shadow-elegant">
      <CardHeader className="flex-col sm:flex-row sm:items-center sm:justify-between gap-3 space-y-0">
        <CardTitle className="font-serif text-lg flex items-center gap-2"><BarChart3 className="h-5 w-5 text-primary" />{title}</CardTitle>
        <div className="flex flex-wrap gap-1.5">
          {PERIODS.map((p) => (
            <Button key={p.label} size="sm" variant={days === p.days ? "default" : "outline"} aria-pressed={days === p.days} onClick={() => setDays(p.days)}>{p.label}</Button>
          ))}
        </div>
      </CardHeader>
      <CardContent className={cn("space-y-6", isFetching && !isLoading && "opacity-60")}>
        {isLoading ? <div className="py-10 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
        : isError || !data || !t ? (
          <div className="text-sm space-y-2"><p>Les statistiques n'ont pas pu être chargées.</p><Button size="sm" variant="outline" onClick={() => refetch()}>Réessayer</Button></div>
        ) : (
          <>
            <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {figures.map((f) => (
                <div key={f.key} className="rounded-lg bg-muted/50 p-3">
                  <dt className="text-xs text-muted-foreground">{f.label}</dt>
                  <dd className="text-2xl font-bold">{f.time ? formatReadingTime(f.value) : f.value.toLocaleString("fr-FR")}</dd>
                  {f.prev !== undefined && (
                    <dd className="text-xs text-muted-foreground">période précédente : {f.time ? formatReadingTime(f.prev) : f.prev.toLocaleString("fr-FR")}</dd>
                  )}
                </div>
              ))}
            </dl>

            {t.opens === 0 ? <p className="text-sm text-muted-foreground">Aucun lecteur connecté n'a ouvert d'ouvrage pendant cette période.</p> : (
              <>
                <div>
                  <h4 className="text-sm font-medium mb-2">{data.bucket === "month" ? "Lectures par mois" : "Lectures par jour"}</h4>
                  <div className="h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.series} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                        <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                        <XAxis dataKey="day" tickFormatter={(d: string) => dayLabel(d, data.bucket)} minTickGap={24}
                          axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                        <YAxis allowDecimals={false} width={32} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                        <Tooltip cursor={{ fill: "hsl(var(--muted))", opacity: 0.5 }} content={({ active, payload }) => {
                          const p = active ? (payload?.[0]?.payload as Stats["series"][number] | undefined) : undefined;
                          return p ? (
                            <div className="rounded-md border bg-popover text-popover-foreground px-3 py-2 text-xs shadow-md">
                              <p className="font-medium">{dayLabel(p.day, data.bucket, true)}</p>
                              <p>{p.reads} lecture{p.reads > 1 ? "s" : ""}</p>
                              <p className="text-muted-foreground">{p.opens} ouverture{p.opens > 1 ? "s" : ""}</p>
                            </div>
                          ) : null;
                        }} />
                        <Bar dataKey="reads" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div>
                  <h4 className="text-sm font-medium mb-1">Ouvrages les plus lus</h4>
                  <Table>
                    <TableHeader><TableRow>
                      <TableHead>Ouvrage</TableHead><TableHead className="text-right">Lectures</TableHead>
                      <TableHead className="text-right">Ouvertures</TableHead><TableHead className="text-right">Lecteurs</TableHead><TableHead className="text-right">Temps</TableHead>
                    </TableRow></TableHeader>
                    <TableBody>
                      {data.top.map((p) => (
                        <TableRow key={p.publication_id}>
                          <TableCell className="min-w-48"><Link to={`/publication/${p.publication_id}`} className="font-medium hover:underline">{p.title}</Link>
                            <div className="text-xs text-muted-foreground">{p.author}</div></TableCell>
                          <TableCell className="text-right tabular-nums">{p.reads}</TableCell>
                          <TableCell className="text-right tabular-nums">{p.opens}</TableCell>
                          <TableCell className="text-right tabular-nums">{p.readers}</TableCell>
                          <TableCell className="text-right tabular-nums whitespace-nowrap">{formatReadingTime(p.seconds)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                {data.categories.length > 1 && (
                  <div>
                    <h4 className="text-sm font-medium mb-1">Lectures par catégorie</h4>
                    <p className="text-sm">{data.categories.map((c) => `${CATEGORIES[c.category] ?? c.category} : ${c.reads}`).join(" · ")}</p>
                  </div>
                )}
              </>
            )}
            <p className="text-xs text-muted-foreground">
              Une lecture : un membre connecté reste au moins 30 secondes sur un ouvrage. Les visiteurs sans compte et les administrateurs ne sont pas comptés.
              Avant le 20 décembre 2026, beaucoup de durées n'ont pas été enregistrées : le temps de lecture plus ancien est sous-estimé.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
