import { KMG_WHATSAPP_URL } from "@/lib/author-messages";
import { Link } from "react-router-dom";
import { Feather, Mail, Phone } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { NewsletterForm } from "@/components/layout/NewsletterForm";

export function Footer() {
  const { t } = useLanguage();

  return (
    <footer className="bg-secondary text-secondary-foreground">
      <div className="container py-12 md:py-16">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-4">
            <Link to="/" className="flex items-center gap-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <Feather className="h-5 w-5" />
              </div>
              <div className="flex flex-col">
                <span className="font-serif text-lg font-bold leading-tight">KMG Bibliothèque</span>
                <span className="text-[10px] font-medium uppercase tracking-widest opacity-70">KMG</span>
              </div>
            </Link>
            <p className="text-sm opacity-80 leading-relaxed max-w-xs">{t("footer.description")}</p>
          </div>

          <div>
            <h3 className="font-serif text-lg font-semibold mb-4">{t("footer.navigation")}</h3>
            <ul className="space-y-2 text-sm opacity-80">
              <li><Link to="/" className="hover:text-primary transition-colors">{t("nav.home")}</Link></li>
              <li><Link to="/bibliotheque" className="hover:text-primary transition-colors">{t("nav.library")}</Link></li>
              <li><Link to="/catalogue" className="hover:text-primary transition-colors">{t("catalog.title")}</Link></li>
              <li><Link to="/a-propos" className="hover:text-primary transition-colors">{t("nav.about")}</Link></li>
              <li><Link to="/contact" className="hover:text-primary transition-colors">{t("nav.contact")}</Link></li>
              <li><Link to="/guide-auteur" className="hover:text-primary transition-colors">Publier chez KMG (guide de l'auteur)</Link></li>
              <li><Link to="/guide-article" className="hover:text-primary transition-colors">Publier un article scientifique</Link></li>
              <li><Link to="/partenariat-universites" className="hover:text-primary transition-colors">Partenariat universités</Link></li>
              <li><Link to="/verification" className="hover:text-primary transition-colors">Vérifier un certificat</Link></li>
              <li><Link to="/confidentialite" className="hover:text-primary transition-colors">Confidentialité & sécurité</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="font-serif text-lg font-semibold mb-4">{t("footer.categories")}</h3>
            <ul className="space-y-2 text-sm opacity-80">
              <li><Link to="/bibliotheque?categorie=livre" className="hover:text-primary transition-colors">{t("footer.books")}</Link></li>
              <li><Link to="/bibliotheque?categorie=memoire" className="hover:text-primary transition-colors">{t("footer.memoirs")}</Link></li>
              <li><Link to="/bibliotheque?categorie=tfc" className="hover:text-primary transition-colors">{t("footer.tfc")}</Link></li>
              <li><Link to="/bibliotheque?categorie=article" className="hover:text-primary transition-colors">{t("footer.articles")}</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="font-serif text-lg font-semibold mb-4">{t("footer.contact")}</h3>
            <ul className="space-y-3 text-sm opacity-80">
              <li className="flex items-center gap-2">
                <Phone className="h-4 w-4 text-primary" />
                <a href={KMG_WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="hover:text-primary transition-colors">+243 998 102 000</a>
              </li>
              <li className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-primary" />
                <a href="mailto:kmgmultiservices98@gmail.com" className="hover:text-primary transition-colors">kmgmultiservices98@gmail.com</a>
              </li>
            </ul>
          </div>
        </div>

        {/* Newsletter Section */}
        <div className="mt-10 pt-8 border-t border-secondary-foreground/10">
          <div className="max-w-md mx-auto text-center space-y-3">
            <h3 className="font-serif text-lg font-semibold">{t("newsletter.title")}</h3>
            <p className="text-sm opacity-80">{t("newsletter.subtitle")}</p>
            <NewsletterForm />
          </div>
        </div>

        <div className="mt-12 pt-8 border-t border-secondary-foreground/10">
          <p className="text-center text-sm opacity-60">
            © {new Date().getFullYear()} KMG Bibliothèque. {t("footer.rights")}
          </p>
          
        </div>
      </div>
    </footer>
  );
}
