// Guide public pour les universités : ce que comprend un partenariat, les formules et les étapes.
// Les prix viennent de src/lib/partnership.ts (les mêmes que dans le générateur de contrat).
import { Link } from "react-router-dom";
import {
  ArrowRight, BookOpenCheck, ClipboardList, Crown, FileSignature, GraduationCap, Handshake, Mail, MessagesSquare, Phone, Rocket, Search, Users,
} from "lucide-react";
import { Layout } from "@/components/layout/Layout";
import { SEO } from "@/components/seo/SEO";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { PARTNERSHIP_OFFERS, formatAmount } from "@/lib/partnership";
import heroImage from "@/assets/hero-library.webp";

const MAIL = "mailto:kmgmultiservices98@gmail.com?subject=" + encodeURIComponent("Demande de partenariat universitaire");

const benefits = [
  { icon: Search, title: "Vos travaux visibles", text: "Mémoires, TFC et thèses consultables en ligne et préparés pour les moteurs de recherche, avec le nom de votre établissement sur chaque fiche." },
  { icon: Crown, title: "Des comptes Premium", text: "Vos étudiants et enseignants lisent les ouvrages réservés aux abonnés, sur le site et dans l'application." },
  { icon: BookOpenCheck, title: "Des travaux vérifiés", text: "Chaque document est contrôlé avant sa mise en ligne. Les travaux que vous confiez restent en lecture gratuite." },
];

const steps = [
  { icon: MessagesSquare, title: "Écrivez-nous", text: "Indiquez le nom de l'établissement, le nombre d'étudiants, le nombre de travaux à publier et la personne à contacter." },
  { icon: ClipboardList, title: "Choisissons la formule", text: "Nous échangeons sur vos besoins et retenons la formule adaptée. Vous pouvez commencer par le pilote gratuit." },
  { icon: FileSignature, title: "Recevez et signez le contrat", text: "KMG prépare le contrat avec les informations de votre établissement. Vous le relisez, puis les deux parties le signent en deux exemplaires." },
  { icon: Users, title: "Transmettez vos listes et vos travaux", text: "Vous envoyez la liste des bénéficiaires des comptes Premium, et les travaux en PDF avec l'autorisation de leurs auteurs." },
  { icon: Rocket, title: "Le partenariat démarre", text: "Les comptes sont ouverts dans les 10 jours ouvrables après réception de la liste, et vos travaux sont publiés après vérification." },
];

const faq: { q: string; a: React.ReactNode }[] = [
  { q: "Qui garde les droits sur les travaux ?", a: "Les auteurs et l'université. KMG reçoit seulement une autorisation non exclusive de les héberger et de les faire lire en ligne : vous pouvez aussi les publier ailleurs." },
  { q: "Faut-il l'accord des étudiants ?", a: "Oui. L'université s'assure que chaque auteur a autorisé par écrit la diffusion de son travail avant de nous le transmettre." },
  { q: "Peut-on payer en plusieurs fois ?", a: "Oui, en une fois ou en deux tranches égales, selon ce qui est convenu dans le contrat." },
  { q: "Que se passe-t-il à la fin du contrat ?", a: "Le contrat ne se renouvelle pas automatiquement. Les comptes Premium prennent fin ; les travaux publiés restent en ligne, sauf si vous demandez leur retrait." },
  { q: "Les articles scientifiques sont-ils inclus ?", a: <>Non, car ils passent par une évaluation d'experts. Leurs conditions figurent dans le <Link to="/guide-article" className="text-primary underline underline-offset-2">guide de publication des articles</Link>.</> },
  { q: "Et si nos besoins ne correspondent à aucune formule ?", a: "Contactez-nous : le nombre de comptes, de travaux et la durée peuvent être adaptés dans le contrat." },
];

export default function GuidePartenariat() {
  return (
    <Layout>
      <SEO
        title="Partenariat universités — KMG Bibliothèque"
        description="Universités et instituts supérieurs : publiez vos mémoires, TFC et thèses sur KMG Bibliothèque et offrez des comptes Premium à vos étudiants. Formules, prix et étapes du contrat."
        path="/partenariat-universites"
      />

      <section className="relative overflow-hidden py-12 md:py-16">
        <div className="absolute inset-0 bg-secondary">
          <img src={heroImage} alt="" className="h-full w-full object-cover" loading="eager" decoding="sync" />
          <div className="absolute inset-0 bg-gradient-to-r from-secondary via-secondary/95 to-secondary/90" />
        </div>
        <div className="relative container">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary/20 text-secondary-foreground mb-5">
              <GraduationCap className="h-4 w-4" /><span className="text-sm font-medium">Universités et instituts supérieurs</span>
            </div>
            <h1 className="font-serif text-3xl md:text-4xl lg:text-5xl font-bold text-secondary-foreground mb-5">Devenez université partenaire</h1>
            <p className="text-secondary-foreground/85 text-lg md:text-xl leading-relaxed">
              Faites connaître les travaux de vos étudiants et ouvrez-leur les ouvrages Premium de KMG Bibliothèque, avec un contrat clair et un prix fixe.
            </p>
            <div className="mt-7 flex flex-col sm:flex-row gap-3">
              <Button asChild size="lg" className="gap-2"><a href={MAIL}>Demander un partenariat <ArrowRight className="h-4 w-4" /></a></Button>
              <Button asChild size="lg" variant="outline" className="bg-transparent text-secondary-foreground border-secondary-foreground/40 hover:bg-secondary-foreground/10 hover:text-secondary-foreground">
                <a href="#formules">Voir les formules</a>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <section className="py-12 md:py-16 bg-background">
        <div className="container grid gap-4 md:grid-cols-3">
          {benefits.map((c) => (
            <div key={c.title} className="rounded-2xl border bg-card p-6">
              <div className="h-11 w-11 rounded-full bg-primary/10 flex items-center justify-center mb-4"><c.icon className="h-5 w-5 text-primary" /></div>
              <h2 className="font-serif text-lg font-semibold mb-1">{c.title}</h2>
              <p className="text-sm text-muted-foreground leading-relaxed">{c.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="formules" className="py-12 md:py-16 bg-muted/30 scroll-mt-20">
        <div className="container max-w-5xl">
          <h2 className="font-serif text-2xl md:text-3xl font-bold mb-2">Les formules</h2>
          <p className="text-muted-foreground mb-8">Un prix fixe pour toute l'université, sans frais par étudiant. Les taxes légalement dues s'y ajoutent, le cas échéant.</p>
          <ul className="rounded-2xl border bg-card divide-y divide-border">
            {PARTNERSHIP_OFFERS.map((o) => (
              <li key={o.code} className="p-5 grid gap-x-6 gap-y-2 md:grid-cols-[1.3fr_1fr_1.5fr] md:items-center">
                <div>
                  <h3 className="font-serif text-lg font-semibold">{o.name}</h3>
                  <p className="text-sm text-muted-foreground">{o.target}</p>
                </div>
                <p><span className="text-xl font-bold">{o.amount ? formatAmount(o.amount) : "Gratuit"}</span> <span className="text-sm text-muted-foreground">{o.months === 12 ? "par an" : `pendant ${o.months} mois`}</span></p>
                <p className="text-sm">Jusqu'à {o.accounts} comptes Premium et {o.works} travaux publiés</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="etapes" className="py-12 md:py-16 bg-background scroll-mt-20">
        <div className="container max-w-4xl">
          <h2 className="font-serif text-2xl md:text-3xl font-bold mb-8">Comment signer le partenariat</h2>
          <ol className="space-y-6">
            {steps.map((s, i) => (
              <li key={s.title} className="rounded-2xl border bg-card p-5 sm:p-6 flex gap-4">
                <div className="h-10 w-10 shrink-0 rounded-full flex items-center justify-center font-bold bg-secondary text-secondary-foreground">{i + 1}</div>
                <div className="min-w-0">
                  <h3 className="font-serif text-lg md:text-xl font-semibold flex items-center gap-2 mb-2"><s.icon className="h-5 w-5 text-primary shrink-0" />{s.title}</h3>
                  <p className="text-muted-foreground leading-relaxed text-[15px]">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="py-12 md:py-16 bg-muted/30">
        <div className="container max-w-3xl">
          <h2 className="font-serif text-2xl md:text-3xl font-bold mb-6">Questions fréquentes</h2>
          <Accordion type="single" collapsible className="rounded-2xl border bg-card px-5">
            {faq.map((f, i) => (
              <AccordionItem key={f.q} value={`q${i}`} className={i === faq.length - 1 ? "border-b-0" : ""}>
                <AccordionTrigger className="text-left font-medium">{f.q}</AccordionTrigger>
                <AccordionContent className="text-muted-foreground leading-relaxed">{f.a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </section>

      <section className="py-12 md:py-16 bg-background">
        <div className="container max-w-3xl">
          <div className="rounded-2xl bg-secondary text-secondary-foreground p-6 md:p-10 text-center space-y-4">
            <Handshake className="h-9 w-9 mx-auto" />
            <h2 className="font-serif text-2xl md:text-3xl font-bold">Parlons de votre université</h2>
            <p className="text-secondary-foreground/85">L'équipe KMG vous répond du lundi au samedi, de 8 h à 18 h.</p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
              <Button asChild size="lg" className="gap-2"><a href={MAIL}><Mail className="h-4 w-4" />Écrire par e-mail</a></Button>
              <Button asChild size="lg" variant="outline" className="bg-transparent text-secondary-foreground border-secondary-foreground/40 hover:bg-secondary-foreground/10 hover:text-secondary-foreground">
                <Link to="/contact">Formulaire de contact</Link>
              </Button>
            </div>
            <a href="tel:+243998102000" className="inline-flex items-center justify-center gap-2 text-sm text-secondary-foreground/80 hover:text-secondary-foreground"><Phone className="h-4 w-4" />+243 998 102 000</a>
          </div>
        </div>
      </section>
    </Layout>
  );
}
