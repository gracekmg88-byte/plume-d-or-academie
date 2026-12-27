// Guide public pour les auteurs : comment publier chez KMG Bibliothèque, étape par étape, et comment
// sont calculés les revenus. Page envoyée par l'équipe aux auteurs qui demandent des informations.
// Les chiffres (part des auteurs, durée de lecture, retrait minimum, délai) viennent des réglages
// du programme auteurs ; les valeurs par défaut ci-dessous sont celles en vigueur.
import { Link } from "react-router-dom";
import {
  ArrowRight, Award, BadgeCheck, BookOpenCheck, CircleDollarSign, ClipboardCheck, FileText, Feather,
  HandCoins, Mail, PenLine, Phone, Receipt, ScrollText, ShieldCheck, UserPlus, Wallet,
} from "lucide-react";
import { Layout } from "@/components/layout/Layout";
import { SEO } from "@/components/seo/SEO";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { useAuthorProgramSettings } from "@/hooks/useAuthorSpace";
import heroImage from "@/assets/hero-library.webp";

type Step = { icon: typeof UserPlus; title: string; text: React.ReactNode; highlight?: boolean };

export default function GuideAuteur() {
  const { data: settings } = useAuthorProgramSettings();
  const share = Math.round(Number(settings?.royalty_author_share ?? "0.40") * 100);
  const minSeconds = settings?.reading_min_visible_seconds ?? "20";
  const minWithdrawal = settings?.withdrawal_min_amount ?? "10";
  const payoutDays = settings?.withdrawal_payout_days ?? "30";

  const steps: Step[] = [
    {
      icon: UserPlus,
      title: "Créez votre compte KMG Bibliothèque",
      text: <>L'inscription est gratuite. Cliquez sur « Connexion » en haut du site (ou dans l'application KMG Bibliothèque), puis créez votre compte avec votre adresse e-mail ou votre compte Google.</>,
    },
    {
      icon: Feather,
      title: "Demandez le statut d'auteur",
      text: <>Ouvrez l'<Link to="/espace-auteur" className="text-primary underline underline-offset-2">Espace Auteur</Link> (aussi accessible depuis votre profil) et remplissez votre fiche : nom d'auteur, nom complet, biographie, téléphone, pays et ville. L'équipe KMG examine votre demande et vous notifie dès qu'elle est validée.</>,
    },
    {
      icon: FileText,
      title: "Préparez votre ouvrage",
      text: (
        <>
          Rassemblez avant de commencer :
          <ul className="mt-2 list-disc pl-5 space-y-1">
            <li>le <strong>fichier PDF complet et définitif</strong> de l'ouvrage (50 Mo maximum) ;</li>
            <li>une <strong>couverture</strong> en image JPG, PNG ou WebP (5 Mo maximum) ;</li>
            <li>le titre, le sous-titre éventuel, un <strong>résumé</strong> de présentation et votre biographie ;</li>
            <li>la catégorie (roman, droit, économie, spiritualité…), la langue, le nombre de pages et quelques mots-clés.</li>
          </ul>
        </>
      ),
    },
    {
      icon: ScrollText,
      title: "Soumettez l'ouvrage et acceptez le contrat",
      text: <>Dans l'Espace Auteur, cliquez sur « Soumettre un ouvrage », remplissez les informations et envoyez vos fichiers. Lisez ensuite le contrat de distribution numérique et acceptez-le : <strong>vous restez l'auteur et le propriétaire de vos droits</strong>, vous accordez seulement à KMG le droit de diffuser votre ouvrage en version numérique. Un <strong>numéro de référence</strong> (par exemple AUT-2026-00001) vous est attribué pour suivre votre dossier.</>,
    },
    {
      icon: Receipt,
      title: "Payez les frais de publication",
      highlight: true,
      text: (
        <>
          <strong>Avant toute publication, l'auteur règle des frais de publication.</strong> Leur montant est fixé par un membre
          de l'administration <strong>selon le volume de l'ouvrage</strong> (nombre de pages), et vous est communiqué après
          réception de votre dossier, avec les moyens de paiement acceptés.
          <span className="mt-2 block">Ces frais servent à rémunérer le membre de l'équipe qui <strong>relit et vérifie votre document</strong> avant sa mise en ligne, et permettent à l'administration de vous <strong>préparer votre certificat de publication</strong>.</span>
          <span className="mt-2 block">Votre ouvrage n'est publié qu'après confirmation du paiement par l'administration.</span>
        </>
      ),
    },
    {
      icon: ClipboardCheck,
      title: "Relecture et vérification",
      text: <>L'équipe KMG relit votre ouvrage. Vous suivez chaque étape dans votre Espace Auteur et recevez une notification à chaque changement : « En cours de vérification », « Corrections demandées », « Approuvé »… Si des corrections sont demandées, vous lisez les observations de l'équipe, corrigez votre fichier et renvoyez la nouvelle version.</>,
    },
    {
      icon: BookOpenCheck,
      title: "Publication dans le catalogue",
      text: <>Une fois l'ouvrage approuvé et les frais réglés, il est publié dans le catalogue KMG Bibliothèque, sur le site et dans les applications, accessible aux lecteurs abonnés. Une page auteur présente votre biographie et vos ouvrages.</>,
    },
    {
      icon: Award,
      title: "Recevez votre certificat de publication",
      text: <>L'administration vous délivre un <strong>certificat de publication</strong> KMG Bibliothèque. Chaque certificat porte un numéro et un QR code : n'importe qui peut en vérifier l'authenticité sur la page <Link to="/verification" className="text-primary underline underline-offset-2">Vérifier un certificat</Link>.</>,
    },
    {
      icon: CircleDollarSign,
      title: "Suivez vos lectures et vos revenus",
      text: <>Votre tableau de bord affiche en continu le nombre de pages réellement lues, vos lecteurs, l'évolution mois par mois, vos revenus et le montant disponible au retrait.</>,
    },
  ];

  const faq: { q: string; a: React.ReactNode }[] = [
    { q: "Combien coûtent les frais de publication ?", a: <>Le montant dépend du volume de votre ouvrage (nombre de pages). Il est fixé par un membre de l'administration et vous est communiqué après réception de votre dossier, avant toute publication.</> },
    { q: "À quoi servent ces frais ?", a: <>Ils rémunèrent la personne de l'équipe qui relit et vérifie votre document avant sa mise en ligne, et couvrent la préparation de votre certificat de publication par l'administration.</> },
    { q: "Est-ce que je perds mes droits d'auteur ?", a: <>Non. Vous restez l'auteur et le propriétaire de vos droits. Le contrat accorde à KMG une licence exclusive de distribution numérique pour la durée indiquée dans le contrat, que vous lisez et acceptez avant de soumettre votre ouvrage.</> },
    { q: "Puis-je être payé si personne ne lit mon livre ?", a: <>Non : la rémunération dépend uniquement des pages réellement lues par les abonnés. Plus votre ouvrage est lu, plus votre part du fonds mensuel est importante.</> },
    { q: "Mes propres lectures comptent-elles ?", a: <>Non. Les pages que vous lisez vous-même, celles des administrateurs et toute lecture artificielle ou répétée ne sont pas comptées.</> },
    { q: "Comment suis-je payé ?", a: <>Depuis votre Espace Auteur, vous demandez le retrait de votre solde disponible (à partir de {minWithdrawal} USD) par M-Pesa, Airtel Money, Orange Money ou virement bancaire. Le paiement est effectué dans un délai de {payoutDays} jours après l'approbation de la demande.</> },
    { q: "Quels types d'ouvrages puis-je publier ?", a: <>Des livres : romans, poésie, essais, ouvrages de droit, d'économie, de spiritualité, de sciences, manuels… Pour un article scientifique, suivez le <Link to="/guide-article" className="text-primary underline underline-offset-2">guide de publication des articles</Link>. Pour un mémoire ou un TFC d'étudiant, utilisez plutôt la page <Link to="/depot-memoire" className="text-primary underline underline-offset-2">Déposer un mémoire</Link>.</> },
  ];

  return (
    <Layout>
      <SEO
        title="Publier son livre chez KMG Bibliothèque — Guide de l'auteur"
        description="Guide de l'auteur KMG Bibliothèque : comment publier votre ouvrage étape par étape, frais de publication, relecture, certificat de publication et revenus calculés selon les pages lues."
        path="/guide-auteur"
      />

      {/* En-tête */}
      <section className="relative overflow-hidden py-12 md:py-16">
        <div className="absolute inset-0 bg-secondary">
          <img src={heroImage} alt="" className="h-full w-full object-cover" loading="eager" decoding="sync" />
          <div className="absolute inset-0 bg-gradient-to-r from-secondary via-secondary/95 to-secondary/90" />
        </div>
        <div className="relative container">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary/20 text-secondary-foreground mb-5">
              <PenLine className="h-4 w-4" />
              <span className="text-sm font-medium">Guide de l'auteur</span>
            </div>
            <h1 className="font-serif text-3xl md:text-4xl lg:text-5xl font-bold text-secondary-foreground mb-5">
              Publier votre ouvrage chez KMG Bibliothèque
            </h1>
            <p className="text-secondary-foreground/85 text-lg md:text-xl leading-relaxed">
              Tout ce qu'il faut savoir, étape par étape : de la création de votre compte jusqu'à la publication de votre livre,
              votre certificat de publication et les revenus que vous recevez grâce à vos lecteurs.
            </p>
            <div className="mt-7 flex flex-col sm:flex-row gap-3">
              <Button asChild size="lg" className="gap-2"><Link to="/espace-auteur">Accéder à l'Espace Auteur <ArrowRight className="h-4 w-4" /></Link></Button>
              <Button asChild size="lg" variant="outline" className="bg-transparent text-secondary-foreground border-secondary-foreground/40 hover:bg-secondary-foreground/10 hover:text-secondary-foreground">
                <a href="#etapes">Voir les étapes</a>
              </Button>
            </div>
            <p className="mt-4 text-sm text-secondary-foreground/80">
              Vous publiez un article scientifique ? Consultez le <Link to="/guide-article" className="underline underline-offset-2 hover:text-secondary-foreground">guide de publication des articles</Link>.
            </p>
          </div>
        </div>
      </section>

      {/* En bref */}
      <section className="py-12 md:py-16 bg-background">
        <div className="container grid gap-4 md:grid-cols-3">
          {[
            { icon: ShieldCheck, title: "Vous gardez vos droits", text: "Vous restez l'auteur et le propriétaire de votre œuvre ; KMG la diffuse en version numérique." },
            { icon: BadgeCheck, title: "Relu et certifié", text: "Chaque ouvrage est relu avant sa mise en ligne et reçoit un certificat de publication vérifiable." },
            { icon: HandCoins, title: `${share} % pour les auteurs`, text: "Chaque mois, une part des abonnements et des partenariats universitaires est reversée aux auteurs selon les pages réellement lues." },
          ].map((c) => (
            <div key={c.title} className="rounded-2xl border bg-card p-6">
              <div className="h-11 w-11 rounded-full bg-primary/10 flex items-center justify-center mb-4"><c.icon className="h-5 w-5 text-primary" /></div>
              <h2 className="font-serif text-lg font-semibold mb-1">{c.title}</h2>
              <p className="text-sm text-muted-foreground leading-relaxed">{c.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Étapes */}
      <section id="etapes" className="py-12 md:py-16 bg-muted/30 scroll-mt-20">
        <div className="container max-w-4xl">
          <h2 className="font-serif text-2xl md:text-3xl font-bold mb-2">Les étapes pour publier</h2>
          <p className="text-muted-foreground mb-10">Neuf étapes simples, suivies depuis votre Espace Auteur.</p>
          <ol className="relative space-y-6">
            {steps.map((s, i) => (
              <li key={s.title} className={`relative rounded-2xl border p-5 sm:p-6 ${s.highlight ? "border-primary/50 bg-primary/5 shadow-elegant" : "bg-card"}`}>
                <div className="flex gap-4">
                  <div className="flex flex-col items-center shrink-0">
                    <div className={`h-10 w-10 rounded-full flex items-center justify-center font-bold ${s.highlight ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"}`}>{i + 1}</div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-serif text-lg md:text-xl font-semibold flex items-center gap-2 mb-2">
                      <s.icon className="h-5 w-5 text-primary shrink-0" />{s.title}
                    </h3>
                    <div className="text-muted-foreground leading-relaxed text-[15px]">{s.text}</div>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Revenus */}
      <section className="py-12 md:py-16 bg-background">
        <div className="container max-w-4xl space-y-8">
          <div>
            <h2 className="font-serif text-2xl md:text-3xl font-bold mb-2 flex items-center gap-2"><Wallet className="h-7 w-7 text-primary" />Comment vous gagnez des revenus</h2>
            <p className="text-muted-foreground leading-relaxed">
              Les lecteurs paient un abonnement Premium pour lire les ouvrages du catalogue. Chaque mois, <strong className="text-foreground">{share} % des revenus nets
              des abonnements et des partenariats universitaires</strong> sont réservés aux auteurs. Ce fonds est réparti entre les auteurs <strong className="text-foreground">selon le nombre de pages
              réellement lues</strong> dans leurs ouvrages : plus votre livre est lu, plus votre part est grande.
            </p>
          </div>

          <div className="rounded-2xl border bg-card p-6 space-y-3">
            <h3 className="font-serif text-lg font-semibold">Le calcul, chaque mois</h3>
            <div className="rounded-lg bg-muted/50 p-4 text-sm md:text-base space-y-2 font-medium">
              <p>Fonds des auteurs = revenus nets du mois (abonnements et partenariats universitaires) × {share} %</p>
              <p>Vos revenus = fonds des auteurs × (pages lues dans vos ouvrages ÷ total des pages lues sur KMG)</p>
            </div>
            <p className="text-sm text-muted-foreground">
              <strong className="text-foreground">Exemple :</strong> si les revenus nets du mois sont de 5 000 USD, le fonds des auteurs est de 2 000 USD.
              Si 100 000 pages ont été lues sur la plateforme, dont 10 000 dans vos ouvrages (10 %), vous recevez 2 000 × 10 % = <strong className="text-foreground">200 USD</strong>.
            </p>
            <p className="text-xs text-muted-foreground">Les revenus nets sont les abonnements et les paiements des universités partenaires réellement encaissés, après déduction des commissions des moyens de paiement (Google Play, App Store, mobile money) et des remboursements.</p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border bg-card p-6">
              <h3 className="font-serif text-lg font-semibold mb-2">Une page « réellement lue », c'est…</h3>
              <ul className="list-disc pl-5 space-y-1.5 text-sm text-muted-foreground">
                <li>une page affichée au moins {minSeconds} secondes pendant une lecture active ;</li>
                <li>lue par un abonné Premium ;</li>
                <li>comptée une seule fois par lecteur, par ouvrage et par mois ;</li>
                <li>jamais vos propres lectures, ni les lectures artificielles ou répétées.</li>
              </ul>
            </div>
            <div className="rounded-2xl border bg-card p-6">
              <h3 className="font-serif text-lg font-semibold mb-2">Relevés et paiements</h3>
              <ul className="list-disc pl-5 space-y-1.5 text-sm text-muted-foreground">
                <li>un relevé mensuel détaillé par ouvrage, téléchargeable en PDF ;</li>
                <li>retrait possible dès {minWithdrawal} USD disponibles ;</li>
                <li>par M-Pesa, Airtel Money, Orange Money ou virement bancaire ;</li>
                <li>paiement dans les {payoutDays} jours suivant l'approbation de la demande.</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Questions */}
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

      {/* Contact */}
      <section className="py-12 md:py-16 bg-background">
        <div className="container max-w-3xl">
          <div className="rounded-2xl bg-secondary text-secondary-foreground p-6 md:p-10 text-center space-y-4">
            <h2 className="font-serif text-2xl md:text-3xl font-bold">Prêt à publier ?</h2>
            <p className="text-secondary-foreground/85">
              Créez votre compte et ouvrez votre Espace Auteur. Pour toute question, l'équipe KMG vous répond du lundi au samedi, de 8 h à 18 h.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
              <Button asChild size="lg" className="gap-2"><Link to="/espace-auteur">Accéder à l'Espace Auteur <ArrowRight className="h-4 w-4" /></Link></Button>
              <Button asChild size="lg" variant="outline" className="bg-transparent text-secondary-foreground border-secondary-foreground/40 hover:bg-secondary-foreground/10 hover:text-secondary-foreground">
                <Link to="/contact">Nous contacter</Link>
              </Button>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 sm:gap-6 justify-center text-sm text-secondary-foreground/80 pt-2">
              <a href="tel:+243998102000" className="inline-flex items-center justify-center gap-2 hover:text-secondary-foreground"><Phone className="h-4 w-4" />+243 998 102 000</a>
              <a href="mailto:kmgmultiservices98@gmail.com" className="inline-flex items-center justify-center gap-2 hover:text-secondary-foreground break-all"><Mail className="h-4 w-4" />kmgmultiservices98@gmail.com</a>
            </div>
          </div>
        </div>
      </section>
    </Layout>
  );
}
