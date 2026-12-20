// Guide public de publication des articles scientifiques chez KMG Bibliothèque : conditions,
// frais de publication (80 USD) et prestations incluses, normes de rédaction, étapes de la
// soumission à la publication. Même présentation que le guide de l'auteur (GuideAuteur.tsx).
import { Link } from "react-router-dom";
import {
  ArrowRight, Award, BadgeCheck, BookOpenCheck, Bot, ClipboardCheck, FileText, Feather, FlaskConical,
  LayoutTemplate, Mail, Microscope, Phone, QrCode, Receipt, ScrollText, ShieldCheck, UserPlus, Users,
} from "lucide-react";
import { Layout } from "@/components/layout/Layout";
import { SEO } from "@/components/seo/SEO";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import heroImage from "@/assets/hero-library.webp";

/** Frais de publication d'un article scientifique, en dollars américains. */
export const ARTICLE_PUBLICATION_FEE_USD = 80;

type Step = { icon: typeof UserPlus; title: string; text: React.ReactNode; highlight?: boolean };

const included = [
  {
    icon: Microscope,
    title: "Relecture et évaluation par des experts",
    text: "Votre article est lu et évalué par des experts : rigueur scientifique, méthodologie, cohérence de l'argumentation, qualité des sources et de la langue. Vous recevez leurs observations et, si besoin, des demandes de corrections.",
  },
  {
    icon: LayoutTemplate,
    title: "Mise en page professionnelle",
    text: "L'article est mis en forme selon les normes éditoriales : présentation homogène du titre, des auteurs, du résumé, des intertitres, des tableaux, des figures, des notes et de la bibliographie.",
  },
  {
    icon: Award,
    title: "Certificat de publication",
    text: "Un certificat de publication KMG Bibliothèque vous est délivré. Il porte un numéro unique et un QR code : son authenticité peut être vérifiée en ligne, depuis n'importe quel pays.",
  },
];

const structure: { title: string; text: string }[] = [
  { title: "Titre", text: "Précis et informatif, avec un sous-titre si nécessaire." },
  { title: "Auteurs", text: "Nom complet de chaque auteur, institution de rattachement, adresse e-mail de l'auteur correspondant." },
  { title: "Résumé et abstract", text: "Un résumé en français et un abstract en anglais (150 à 300 mots chacun) : objectif, méthode, principaux résultats, conclusion." },
  { title: "Mots-clés", text: "3 à 6 mots-clés en français et en anglais (keywords)." },
  { title: "Introduction", text: "Contexte, problématique, objectifs et hypothèses de la recherche." },
  { title: "Méthodologie", text: "Démarche, terrain ou corpus, outils et techniques utilisés." },
  { title: "Résultats et discussion", text: "Présentation des résultats, puis leur interprétation au regard des travaux existants." },
  { title: "Conclusion", text: "Apports de l'étude, limites et perspectives." },
  { title: "Bibliographie", text: "Toutes les sources citées, présentées selon une norme reconnue et appliquée de façon cohérente (APA, par exemple)." },
];

export default function GuideArticle() {
  const fee = ARTICLE_PUBLICATION_FEE_USD;

  const steps: Step[] = [
    {
      icon: UserPlus,
      title: "Créez votre compte KMG Bibliothèque",
      text: <>L'inscription est gratuite. Cliquez sur « Connexion » en haut du site (ou dans l'application KMG Bibliothèque), puis créez votre compte avec votre adresse e-mail ou votre compte Google.</>,
    },
    {
      icon: Feather,
      title: "Demandez le statut d'auteur",
      text: <>Ouvrez l'<Link to="/espace-auteur" className="text-primary underline underline-offset-2">Espace Auteur</Link> et remplissez votre fiche : nom d'auteur, nom complet, biographie (parcours, institution, domaine de recherche), téléphone, pays et ville. Votre profil est vérifié, puis validé par l'équipe KMG.</>,
    },
    {
      icon: FileText,
      title: "Préparez votre article",
      text: (
        <>
          Rédigez votre article selon la structure présentée <a href="#normes" className="text-primary underline underline-offset-2">plus bas</a>, puis rassemblez :
          <ul className="mt-2 list-disc pl-5 space-y-1">
            <li>le <strong>fichier PDF complet et définitif</strong> de l'article (50 Mo maximum), au texte sélectionnable (pas un document scanné) ;</li>
            <li>une <strong>image de couverture</strong> en JPG, PNG ou WebP (5 Mo maximum), par exemple la première page de l'article ;</li>
            <li>le titre, le <strong>résumé</strong>, la discipline, la langue, le nombre de pages et vos mots-clés.</li>
          </ul>
        </>
      ),
    },
    {
      icon: ScrollText,
      title: "Soumettez l'article et acceptez le contrat",
      text: <>Dans l'Espace Auteur, cliquez sur « Soumettre un ouvrage » et choisissez le type <strong>« Article »</strong>. Remplissez les informations, envoyez vos fichiers, puis lisez et acceptez le contrat de distribution numérique : <strong>vous restez l'auteur et le propriétaire de vos droits</strong>. Un <strong>numéro de référence</strong> (par exemple AUT-2026-00001) vous est attribué pour suivre votre dossier.</>,
    },
    {
      icon: Bot,
      title: "Vérification automatique",
      text: <>Dès l'envoi, le robot de vérification de KMG contrôle votre dossier : lisibilité du PDF, nombre de pages, couverture, résumé, mots-clés, présence d'une bibliographie et <strong>comparaison avec les textes déjà publiés</strong> pour détecter les reprises. Son rapport s'affiche dans votre Espace Auteur, avec les points à corriger le cas échéant.</>,
    },
    {
      icon: Receipt,
      title: `Réglez les frais de publication : ${fee} USD`,
      highlight: true,
      text: (
        <>
          <strong>La publication d'un article scientifique coûte {fee} USD.</strong> Ce montant unique comprend la relecture et
          l'évaluation par des experts, la mise en page professionnelle selon les normes éditoriales et la délivrance du
          certificat de publication.
          <span className="mt-2 block">Les moyens de paiement acceptés vous sont communiqués par l'administration après réception de votre dossier. <strong>L'article n'est publié qu'après confirmation du paiement.</strong></span>
        </>
      ),
    },
    {
      icon: ClipboardCheck,
      title: "Évaluation par les experts",
      text: <>Les experts évaluent votre article. Vous suivez l'avancement dans votre Espace Auteur et recevez une notification à chaque changement : « En cours de vérification », « Corrections demandées », « Approuvé »… Si des corrections sont demandées, vous lisez les observations, corrigez votre article et renvoyez la nouvelle version.</>,
    },
    {
      icon: LayoutTemplate,
      title: "Mise en page",
      text: <>Une fois l'article accepté, il est mis en page selon les normes éditoriales de KMG Bibliothèque, pour une présentation claire et homogène.</>,
    },
    {
      icon: BookOpenCheck,
      title: "Publication dans le catalogue",
      text: <>L'article est publié dans le catalogue KMG Bibliothèque, sur le site et dans les applications, avec sa fiche descriptive complète (auteurs, résumé, mots-clés, discipline). Il reçoit un <strong>numéro de publication</strong> (par exemple KMG-ART-2026-001) et une page auteur présente votre biographie et vos travaux.</>,
    },
    {
      icon: Award,
      title: "Recevez votre certificat de publication",
      text: <>L'administration vous délivre votre <strong>certificat de publication</strong>. Chaque certificat porte un numéro et un QR code : n'importe qui peut en vérifier l'authenticité sur la page <Link to="/verification" className="text-primary underline underline-offset-2">Vérifier un certificat</Link>.</>,
    },
  ];

  const faq: { q: string; a: React.ReactNode }[] = [
    { q: "Combien coûte la publication d'un article ?", a: <>{fee} USD par article. Ce montant unique comprend la relecture et l'évaluation par des experts, la mise en page professionnelle et la délivrance du certificat de publication. Aucun autre frais n'est demandé pour la publication.</> },
    { q: "Quand dois-je payer ?", a: <>Après la soumission de votre dossier. L'administration vous communique les moyens de paiement acceptés ; l'article n'est publié qu'après confirmation du paiement.</> },
    { q: "Quels types d'articles puis-je publier ?", a: <>Des articles scientifiques originaux, dans toutes les disciplines : droit, économie, gestion, sciences sociales, santé, sciences exactes, lettres, théologie… Pour un mémoire ou un TFC, utilisez la page <Link to="/depot-memoire" className="text-primary underline underline-offset-2">Déposer un mémoire</Link> ; pour un livre, le <Link to="/guide-auteur" className="text-primary underline underline-offset-2">guide de l'auteur</Link>.</> },
    { q: "Mon article peut-il être refusé ?", a: <>Oui. Un article peut être refusé s'il ne respecte pas les exigences scientifiques, s'il reprend sans les citer des travaux existants (plagiat) ou s'il ne présente pas de bibliographie. Le plus souvent, les experts demandent d'abord des corrections, que vous pouvez apporter avant une nouvelle évaluation.</> },
    { q: "Puis-je publier un article écrit à plusieurs ?", a: <>Oui. Indiquez tous les co-auteurs et leurs institutions sur la première page de l'article. Le dossier est soumis par l'un des auteurs, qui devient l'interlocuteur de l'équipe KMG.</> },
    { q: "Est-ce que je perds mes droits d'auteur ?", a: <>Non. Vous restez l'auteur et le propriétaire de vos droits. Le contrat accorde à KMG le droit de diffuser votre article en version numérique, pour la durée indiquée dans le contrat que vous lisez et acceptez avant la soumission.</> },
    { q: "Comment vérifier un certificat de publication ?", a: <>Sur la page <Link to="/verification" className="text-primary underline underline-offset-2">Vérifier un certificat</Link>, en saisissant le numéro du certificat ou de la publication, ou en scannant le QR code imprimé sur le certificat.</> },
  ];

  return (
    <Layout>
      <SEO
        title="Publier un article scientifique chez KMG Bibliothèque — Guide de publication"
        description={`Guide de publication des articles scientifiques KMG Bibliothèque : frais de ${fee} USD incluant l'évaluation par des experts, la mise en page professionnelle et le certificat de publication ; normes de rédaction et étapes de soumission.`}
        path="/guide-article"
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
              <FlaskConical className="h-4 w-4" />
              <span className="text-sm font-medium">Guide de publication des articles scientifiques</span>
            </div>
            <h1 className="font-serif text-3xl md:text-4xl lg:text-5xl font-bold text-secondary-foreground mb-5">
              Publier votre article scientifique chez KMG Bibliothèque
            </h1>
            <p className="text-secondary-foreground/85 text-lg md:text-xl leading-relaxed">
              Évaluation par des experts, mise en page professionnelle et certificat de publication vérifiable :
              tout ce qu'il faut savoir pour faire connaître vos travaux de recherche, de la préparation de l'article à sa publication.
            </p>
            <div className="mt-7 flex flex-col sm:flex-row gap-3">
              <Button asChild size="lg" className="gap-2"><Link to="/espace-auteur">Soumettre un article <ArrowRight className="h-4 w-4" /></Link></Button>
              <Button asChild size="lg" variant="outline" className="bg-transparent text-secondary-foreground border-secondary-foreground/40 hover:bg-secondary-foreground/10 hover:text-secondary-foreground">
                <a href="#etapes">Voir les étapes</a>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* Frais et prestations incluses */}
      <section className="py-12 md:py-16 bg-background">
        <div className="container max-w-5xl">
          <div className="grid gap-6 lg:grid-cols-[280px_1fr] items-stretch">
            <div className="rounded-2xl bg-secondary text-secondary-foreground p-6 md:p-8 flex flex-col justify-center text-center">
              <p className="text-sm uppercase tracking-wide text-secondary-foreground/75">Frais de publication</p>
              <p className="font-serif text-5xl md:text-6xl font-bold my-2">{fee} <span className="text-2xl md:text-3xl">USD</span></p>
              <p className="text-sm text-secondary-foreground/85">par article, en une seule fois</p>
              <p className="mt-4 text-xs text-secondary-foreground/70">Publication après confirmation du paiement</p>
            </div>
            <div>
              <h2 className="font-serif text-2xl md:text-3xl font-bold mb-2">Ce que comprennent les {fee} USD</h2>
              <p className="text-muted-foreground mb-6">Un seul montant, trois prestations professionnelles.</p>
              <div className="grid gap-4 md:grid-cols-3">
                {included.map((c, i) => (
                  <div key={c.title} className="rounded-2xl border bg-card p-5">
                    <div className="flex items-center gap-3 mb-3">
                      <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0"><c.icon className="h-5 w-5 text-primary" /></div>
                      <span className="text-sm font-semibold text-primary">{i + 1}</span>
                    </div>
                    <h3 className="font-serif text-base font-semibold mb-1">{c.title}</h3>
                    <p className="text-sm text-muted-foreground leading-relaxed">{c.text}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* En bref */}
      <section className="pb-12 md:pb-16 bg-background">
        <div className="container grid gap-4 md:grid-cols-3">
          {[
            { icon: ShieldCheck, title: "Vous gardez vos droits", text: "Vous restez l'auteur et le propriétaire de votre article ; KMG le diffuse en version numérique." },
            { icon: BadgeCheck, title: "Évalué et vérifié", text: "Chaque article est contrôlé automatiquement, puis évalué par des experts avant sa mise en ligne." },
            { icon: QrCode, title: "Certificat vérifiable", text: "Numéro unique et QR code : l'authenticité de votre publication se vérifie en ligne, partout dans le monde." },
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
          <h2 className="font-serif text-2xl md:text-3xl font-bold mb-2">Les étapes, de la soumission à la publication</h2>
          <p className="text-muted-foreground mb-10">{steps.length} étapes, suivies depuis votre Espace Auteur.</p>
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

      {/* Normes de rédaction */}
      <section id="normes" className="py-12 md:py-16 bg-background scroll-mt-20">
        <div className="container max-w-4xl space-y-8">
          <div>
            <h2 className="font-serif text-2xl md:text-3xl font-bold mb-2 flex items-center gap-2"><FileText className="h-7 w-7 text-primary" />Structure attendue de l'article</h2>
            <p className="text-muted-foreground leading-relaxed">
              Pour faciliter l'évaluation, votre article doit présenter les parties suivantes, dans cet ordre.
            </p>
          </div>
          <ol className="grid gap-3 sm:grid-cols-2">
            {structure.map((s, i) => (
              <li key={s.title} className="rounded-xl border bg-card p-4 flex gap-3">
                <span className="h-7 w-7 rounded-full bg-secondary text-secondary-foreground text-sm font-bold flex items-center justify-center shrink-0">{i + 1}</span>
                <div className="min-w-0">
                  <p className="font-semibold">{s.title}</p>
                  <p className="text-sm text-muted-foreground leading-relaxed">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border bg-card p-6">
              <h3 className="font-serif text-lg font-semibold mb-2 flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-primary" />Exigences scientifiques</h3>
              <ul className="list-disc pl-5 space-y-1.5 text-sm text-muted-foreground">
                <li>un travail original, qui n'a pas déjà été publié ailleurs ;</li>
                <li>toutes les idées et données empruntées sont citées ; le plagiat entraîne le refus de l'article ;</li>
                <li>des sources fiables et une bibliographie complète ;</li>
                <li>l'accord de tous les co-auteurs pour la publication.</li>
              </ul>
            </div>
            <div className="rounded-2xl border bg-card p-6">
              <h3 className="font-serif text-lg font-semibold mb-2 flex items-center gap-2"><FileText className="h-5 w-5 text-primary" />Présentation du fichier</h3>
              <ul className="list-disc pl-5 space-y-1.5 text-sm text-muted-foreground">
                <li>un seul fichier PDF, au texte sélectionnable (pas une version scannée) ;</li>
                <li>au moins 4 pages ; tableaux et figures numérotés et titrés ;</li>
                <li>en français ou en anglais, avec un résumé dans les deux langues ;</li>
                <li>une image de couverture d'au moins 600 pixels de large.</li>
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
            <h2 className="font-serif text-2xl md:text-3xl font-bold flex items-center justify-center gap-2"><Users className="h-7 w-7" />Prêt à publier votre article ?</h2>
            <p className="text-secondary-foreground/85">
              Créez votre compte et ouvrez votre Espace Auteur. Pour toute question, l'équipe KMG vous répond du lundi au samedi, de 8 h à 18 h.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
              <Button asChild size="lg" className="gap-2"><Link to="/espace-auteur">Soumettre un article <ArrowRight className="h-4 w-4" /></Link></Button>
              <Button asChild size="lg" variant="outline" className="bg-transparent text-secondary-foreground border-secondary-foreground/40 hover:bg-secondary-foreground/10 hover:text-secondary-foreground">
                <Link to="/contact">Nous contacter</Link>
              </Button>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 sm:gap-6 justify-center text-sm text-secondary-foreground/80 pt-2">
              <a href="tel:+243998102000" className="inline-flex items-center justify-center gap-2 hover:text-secondary-foreground"><Phone className="h-4 w-4" />+243 998 102 000</a>
              <a href="mailto:kmgmultiservices98@gmail.com" className="inline-flex items-center justify-center gap-2 hover:text-secondary-foreground break-all"><Mail className="h-4 w-4" />kmgmultiservices98@gmail.com</a>
            </div>
            <p className="text-sm text-secondary-foreground/80 pt-1">
              Vous publiez un livre ? Consultez le <Link to="/guide-auteur" className="underline underline-offset-2 hover:text-secondary-foreground">guide de l'auteur</Link>.
            </p>
          </div>
        </div>
      </section>
    </Layout>
  );
}
