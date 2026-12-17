import { createContext, useContext, useState, useEffect, ReactNode } from "react";

type Language = "fr" | "en";

const translations = {
  fr: {
    // Nav
    "nav.home": "Accueil",
    "nav.library": "Bibliothèque",
    "nav.about": "À propos",
    "nav.contact": "Contact",
    "nav.profile": "Profil",
    "nav.admin": "Admin",
    "nav.login": "Connexion",
    "nav.myProfile": "Mon profil",
    "nav.administration": "Administration",
    "nav.chat": "Chat",

    // Index hero
    "hero.badge": "Bibliothèque Numérique",
    "hero.title": "KMG",
    "hero.titleAccent": "Bibliothèque Numérique",
    "hero.description": "Votre passerelle vers le savoir. Explorez notre collection de livres, mémoires, TFC et articles académiques.",
    "hero.cta": "Explorer la bibliothèque",
    "hero.learnMore": "En savoir plus",

    // Stats
    "stats.books": "Livres",
    "stats.memoirs": "Mémoires",
    "stats.tfc": "TFC",
    "stats.articles": "Articles",

    // Features
    "features.title": "Pourquoi KMG Bibliothèque ?",
    "features.subtitle": "Une plateforme dédiée à la diffusion du savoir académique et à la valorisation des travaux de recherche.",
    "features.freeAccess": "Accès gratuit",
    "features.freeAccessDesc": "De nombreux contenus académiques sont gratuits ; certains ouvrages sont réservés aux abonnés Premium.",
    "features.resources": "Ressources académiques",
    "features.resourcesDesc": "Mémoires, TFC et articles rédigés par des étudiants et chercheurs.",
    "features.quality": "Qualité garantie",
    "features.qualityDesc": "Tous les contenus sont vérifiés et validés avant publication.",

    // Recent publications
    "recent.title": "Publications récentes",
    "recent.subtitle": "Découvrez les dernières additions à notre bibliothèque.",
    "recent.viewAll": "Voir tout",
    "recent.empty": "Aucune publication disponible pour le moment.",

    // CTA
    "cta.title": "Prêt à explorer ?",
    "cta.description": "Accédez à notre collection complète de ressources académiques et enrichissez vos connaissances.",
    "cta.button": "Parcourir la bibliothèque",

    // Bibliotheque
    "library.title": "Bibliothèque",
    "library.description": "Explorez notre collection de livres, mémoires, TFC et articles académiques.",
    "library.offline": "Mode hors ligne — Affichage des publications déjà consultées",
    "library.found_one": "publication trouvée",
    "library.found_many": "publications trouvées",
    "library.noResults": "Aucune publication trouvée",
    "library.loadError": "Impossible de charger les publications",
    "library.loadErrorDesc": "Le chargement a échoué pour le moment. Vérifiez votre connexion puis réessayez.",
    "library.cachedList": "Connexion instable : voici la dernière liste enregistrée. Nouvel essai automatique en cours.",
    "library.noResultsOffline": "Consultez des publications en ligne pour les rendre disponibles hors connexion.",
    "library.noResultsSearch": "Aucun résultat pour \"{search}\". Essayez avec d'autres termes.",
    "library.noResultsCategory": "Aucune publication disponible dans cette catégorie.",
    "library.openDiagnostic": "Ouvrir le diagnostic",
    "library.noConnection": "Aucune connexion internet.",
    "library.noConnectionDesc": "Veuillez vérifier votre connexion et réessayer.",
    "library.noConnectionHint": "Vous pouvez également consulter vos documents téléchargés hors ligne depuis votre profil.",
    "library.retry": "Réessayer",
    "library.viewOfflineDocs": "Voir mes documents hors ligne",

    // About
    "about.title": "À propos de KMG Bibliothèque",
    "about.description": "Une bibliothèque académique numérique dédiée à la diffusion du savoir et à la valorisation des travaux de recherche.",
    "about.missionBadge": "Notre mission",
    "about.missionTitle": "Démocratiser l'accès au savoir académique",
    "about.missionP1": "KMG Bibliothèque est née de la conviction que le savoir académique doit être accessible à tous. Notre plateforme rassemble des livres, mémoires, TFC et articles scientifiques pour offrir une ressource éducative de qualité.",
    "about.missionP2": "Nous accompagnons les étudiants, chercheurs et passionnés dans leur quête de connaissances en leur donnant accès à une bibliothèque numérique riche et variée.",
    "about.missionP3": "Chaque publication est soigneusement sélectionnée pour garantir la qualité et la pertinence des contenus proposés.",
    "about.qualityTitle": "Qualité garantie",
    "about.qualityDesc": "Tous nos contenus sont vérifiés et validés",
    "about.valuesTitle": "Nos valeurs",
    "about.valuesSubtitle": "Les principes qui guident notre mission de partage du savoir.",
    "about.val1Title": "Excellence académique",
    "about.val1Desc": "Nous promouvons la qualité et la rigueur dans tous les travaux publiés.",
    "about.val2Title": "Accessibilité",
    "about.val2Desc": "Le savoir doit être accessible à tous, sans barrières géographiques ou économiques.",
    "about.val3Title": "Partage du savoir",
    "about.val3Desc": "Nous croyons au pouvoir transformateur de la connaissance partagée.",
    "about.val4Title": "Innovation",
    "about.val4Desc": "Nous encourageons la créativité et les nouvelles perspectives de recherche.",
    "about.storyTitle": "Notre histoire",
    "about.storyP1": "Fondée avec la passion de rendre le savoir accessible, KMG Bibliothèque est le fruit d'une vision simple : créer un espace où les travaux académiques peuvent être partagés et consultés librement.",
    "about.storyP2": "Notre nom évoque la plume d'or, symbole de l'écriture noble et du savoir précieux. Nous aspirons à être cette plume qui trace le chemin de la connaissance pour les générations présentes et futures.",
    "about.storyP3": "Aujourd'hui, nous continuons de développer notre collection pour offrir toujours plus de ressources à notre communauté d'apprenants et de chercheurs.",

    // Contact
    "contact.title": "Contactez-nous",
    "contact.description": "Une question, une suggestion ou une demande de partenariat ? N'hésitez pas à nous contacter.",
    "contact.infoTitle": "Nos coordonnées",
    "contact.infoDesc": "Nous sommes disponibles pour répondre à toutes vos questions concernant notre bibliothèque académique.",
    "contact.phone": "Téléphone",
    "contact.email": "Email",
    "contact.hours": "Horaires",
    "contact.hoursValue": "Lun - Sam : 8h - 18h",
    "contact.formTitle": "Envoyez-nous un message",
    "contact.name": "Nom complet",
    "contact.namePlaceholder": "Votre nom",
    "contact.emailPlaceholder": "votre@email.com",
    "contact.subject": "Sujet",
    "contact.subjectPlaceholder": "Le sujet de votre message",
    "contact.message": "Message",
    "contact.messagePlaceholder": "Votre message...",
    "contact.send": "Envoyer le message",
    "contact.sending": "Envoi en cours...",
    "contact.success": "Message envoyé !",
    "contact.successDesc": "Nous vous répondrons dans les plus brefs délais.",
    "contact.error": "Erreur lors de l'envoi du message",
    "contact.errorDesc": "Veuillez réessayer plus tard.",

    // Publication detail
    "pub.back": "Retour à la bibliothèque",
    "pub.notFound": "Publication non trouvée",
    "pub.notFoundOnline": "Cette publication n'existe pas ou n'est plus disponible.",
    "pub.notFoundOffline": "Cette publication n'a pas été consultée en ligne auparavant et n'est pas disponible hors connexion.",
    "pub.offlineMode": "Mode hors ligne",
    "pub.offlineBanner": "Mode hors ligne — Lecture depuis le cache local",
    "pub.views": "consultations",
    "pub.description": "Description",
    "pub.document": "Document",
    "pub.protected": "Ce document est protégé. La copie est interdite.",
    "pub.download": "Télécharger le document",
    "pub.availableOffline": "Disponible hors ligne",
    "cite.button": "Citer",
    "cite.title": "Citer ce document",
    "cite.help": "Référence prête à coller dans votre mémoire, TFC ou article. Choisissez la norme demandée par votre établissement.",
    "cite.note": "Vérifiez la présentation du nom de l'auteur selon les règles de votre établissement.",
    "cite.copy": "Copier",
    "cite.copiedShort": "Copié",
    "cite.copied": "Référence copiée",
    "cite.copyFailed": "Copie impossible : sélectionnez le texte et copiez-le à la main.",
    "cite.help2": "Les formats RIS et Dublin Core s'importent dans Zotero, Mendeley, EndNote ou un catalogue de bibliothèque.",
    "notice.title": "Notice bibliographique",
    "notice.show": "Voir la notice",
    "notice.author": "Auteur",
    "notice.type": "Type de document",
    "notice.year": "Année",
    "notice.language": "Langue",
    "notice.publisher": "Éditeur",
    "notice.place": "Lieu",
    "notice.institution": "Établissement",
    "notice.faculty": "Faculté / département",
    "notice.supervisor": "Direction",
    "notice.dewey": "Discipline (Dewey)",
    "notice.keywords": "Mots-clés",
    "notice.pages": "Pages",
    "notice.reference": "Référence KMG",
    "reco.title": "Pour vous",
    "reco.titleVisitor": "À découvrir",
    "reco.subtitle": "Choisis d'après vos lectures, vos favoris et ce que lisent les lecteurs qui vous ressemblent.",
    "reco.subtitleVisitor": "Les ouvrages les plus lus en ce moment et les nouveautés. Connectez-vous pour des propositions personnalisées.",
    "reco.reason.gouts": "Selon vos goûts",
    "reco.reason.lecteurs": "Lu par des lecteurs comme vous",
    "reco.reason.tendance": "Tendance en ce moment",
    "reco.reason.nouveaute": "Nouveauté",
    "reco.reason.populaire": "Très lu",
    "reco.reason.reprendre": "À reprendre",
    "reco.similar": "Vous aimerez aussi",
    "reco.settingTitle": "Recommandations personnalisées",
    "reco.settingHelp": "Si cette option est active, la rubrique « Pour vous » utilise vos lectures et vos favoris. Désactivée, elle ne montre que les tendances et les nouveautés. Vos données restent dans KMG Bibliothèque.",
    "reco.settingOn": "Recommandations personnalisées activées",
    "reco.settingOff": "Recommandations personnalisées désactivées",
    "reco.settingError": "Impossible d'enregistrer ce réglage. Réessayez.",
    "catalog.browse": "Parcourir l'index du catalogue (disciplines, années, langues…)",
    "catalog.title": "Index du catalogue",
    "catalog.intro": "Parcourez la bibliothèque comme dans une grande bibliothèque : par discipline (classification décimale de Dewey), par année, par langue, par établissement, par mot-clé ou par auteur.",
    "catalog.works": "ouvrages",
    "catalog.all": "Voir toute la bibliothèque",
    "catalog.disciplines": "Disciplines (classification de Dewey)",
    "catalog.noDiscipline": "Le classement par discipline est en cours.",
    "catalog.unclassified": "ouvrage(s) pas encore classé(s) par discipline.",
    "catalog.years": "Années",
    "catalog.languages": "Langues",
    "catalog.institutions": "Universités et établissements",
    "catalog.keywords": "Mots-clés",
    "catalog.authors": "Auteurs",
    "catalog.oai": "Notices moissonnables (OAI-PMH, Dublin Core) :",

    // Footer
    "footer.description": "Votre bibliothèque académique numérique pour la publication et la consultation de livres, mémoires et articles scientifiques.",
    "footer.navigation": "Navigation",
    "footer.categories": "Catégories",
    "footer.contact": "Contact",
    "footer.rights": "Tous droits réservés.",
    "footer.books": "Livres",
    "footer.memoirs": "Mémoires",
    "footer.tfc": "TFC",
    "footer.articles": "Articles",

    // Theme suggestion banner
    "theme.nightSuggestion": "🌙 Il fait nuit. Activez le mode sombre pour un meilleur confort de lecture.",
    "theme.daySuggestion": "☀️ Il fait jour. Essayez le mode clair pour une meilleure visibilité.",
    "theme.activate": "Activer",
    "theme.dismiss": "Non merci",

    // Share
    "share.button": "Partager",
    "share.copied": "Lien copié !",
    "share.copyError": "Impossible de copier le lien",
    "share.copyLink": "Copier le lien",

    // Chat
    "chat.title": "Chat communautaire",
    "chat.subtitle": "Discutez avec la communauté KMG Bibliothèque",
    "chat.placeholder": "Écrire un message...",
    "chat.send": "Envoyer",
    "chat.login": "Connectez-vous pour participer au chat",
    "chat.loginBtn": "Se connecter",
    "chat.empty": "Aucun message pour le moment. Soyez le premier à écrire !",
    "chat.deleted": "Message supprimé",
    "chat.error": "Erreur lors de l'envoi du message",

    // Install PWA
    "install.title": "Installer KMG Bibliothèque",
    "install.description": "Installez l'application sur votre appareil pour un accès rapide, même hors connexion.",
    "install.alreadyInstalled": "L'application est déjà installée !",
    "install.installButton": "Installer l'application",
    "install.iosTitle": "Comment installer sur iPhone / iPad :",
    "install.iosStep1": "Appuyez sur le bouton Partager",
    "install.iosStep2": "Sélectionnez « Sur l'écran d'accueil »",
    "install.iosStep3": "Appuyez sur « Ajouter »",
    "install.androidTitle": "Comment installer sur Android :",
    "install.androidStep1": "Appuyez sur le menu",
    "install.androidStep2": "Sélectionnez « Installer l'application »",
    "install.feature1": "⚡ Chargement rapide",
    "install.feature2": "📱 Comme une app native",
    "install.feature3": "🔔 Notifications",
    "nav.install": "Installer",

    // Newsletter
    "newsletter.title": "Newsletter",
    "newsletter.subtitle": "Recevez les nouvelles publications chaque semaine",
    "newsletter.namePlaceholder": "Votre nom (optionnel)",
    "newsletter.emailPlaceholder": "Votre email",
    "newsletter.subscribe": "S'abonner",
    "newsletter.success": "Vous êtes abonné ! Merci 🎉",
    "newsletter.alreadySubscribed": "Vous êtes déjà abonné à la newsletter",
    "newsletter.error": "Erreur lors de l'inscription",
    // Accueil : vie privée (1re visite) et invitation Play Store (Android)
    "welcome.privacyTitle": "Le respect de votre vie privée est une priorité pour KMG Bibliothèque",
    "welcome.privacyIntro": "Bienvenue ! Pour vous offrir la meilleure expérience, nous conservons sur votre appareil votre session, vos préférences (thème, langue) et les livres lus hors ligne.",
    "welcome.privacyAccount": "Si vous créez un compte, nous enregistrons votre adresse e-mail, votre historique de lecture et vos favoris, uniquement pour faire fonctionner le service.",
    "welcome.privacyNoAds": "Aucune publicité, aucun traqueur, aucune revente de vos données.",
    "welcome.learnMore": "En savoir plus",
    "welcome.accept": "Accepter et continuer",
    "welcome.appTitle": "Téléchargez l'application KMG Bibliothèque",
    "welcome.appText": "Lisez vos livres plus facilement, même hors ligne, et recevez une notification à chaque nouvelle publication. L'application est gratuite sur Google Play.",
    "welcome.appDownload": "Télécharger sur Google Play",
    "welcome.appLater": "Plus tard",
  },
  en: {
    // Nav
    "nav.home": "Home",
    "nav.library": "Library",
    "nav.about": "About",
    "nav.contact": "Contact",
    "nav.profile": "Profile",
    "nav.admin": "Admin",
    "nav.login": "Sign In",
    "nav.myProfile": "My Profile",
    "nav.administration": "Administration",
    "nav.chat": "Chat",

    // Index hero
    "hero.badge": "Digital Library",
    "hero.title": "KMG",
    "hero.titleAccent": "Digital Library",
    "hero.description": "Your gateway to knowledge. Explore our collection of books, theses, research papers and academic articles.",
    "hero.cta": "Explore the library",
    "hero.learnMore": "Learn more",

    // Stats
    "stats.books": "Books",
    "stats.memoirs": "Theses",
    "stats.tfc": "Papers",
    "stats.articles": "Articles",

    // Features
    "features.title": "Why KMG Bibliothèque?",
    "features.subtitle": "A platform dedicated to spreading academic knowledge and showcasing research work.",
    "features.freeAccess": "Free Access",
    "features.freeAccessDesc": "Much of our academic content is free; some books are reserved for Premium subscribers.",
    "features.resources": "Academic Resources",
    "features.resourcesDesc": "Theses, papers and articles written by students and researchers.",
    "features.quality": "Guaranteed Quality",
    "features.qualityDesc": "All content is reviewed and validated before publication.",

    // Recent publications
    "recent.title": "Recent Publications",
    "recent.subtitle": "Discover the latest additions to our library.",
    "recent.viewAll": "View all",
    "recent.empty": "No publications available at the moment.",

    // CTA
    "cta.title": "Ready to explore?",
    "cta.description": "Access our complete collection of academic resources and enrich your knowledge.",
    "cta.button": "Browse the library",

    // Bibliotheque
    "library.title": "Library",
    "library.description": "Explore our collection of books, theses, research papers and academic articles.",
    "library.offline": "Offline mode — Showing previously viewed publications",
    "library.found_one": "publication found",
    "library.found_many": "publications found",
    "library.noResults": "No publications found",
    "library.loadError": "Unable to load publications",
    "library.loadErrorDesc": "Loading failed for now. Check your connection and try again.",
    "library.cachedList": "Unstable connection: showing the last saved list. Retrying automatically.",
    "library.noResultsOffline": "View publications online to make them available offline.",
    "library.noResultsSearch": "No results for \"{search}\". Try different terms.",
    "library.noResultsCategory": "No publications available in this category.",
    "library.openDiagnostic": "Open diagnostic",
    "library.noConnection": "No internet connection.",
    "library.noConnectionDesc": "Please check your connection and try again.",
    "library.noConnectionHint": "You can also view your downloaded documents offline from your profile.",
    "library.retry": "Retry",
    "library.viewOfflineDocs": "View my offline documents",

    // About
    "about.title": "About KMG Bibliothèque",
    "about.description": "A digital academic library dedicated to spreading knowledge and showcasing research work.",
    "about.missionBadge": "Our mission",
    "about.missionTitle": "Democratizing access to academic knowledge",
    "about.missionP1": "KMG Bibliothèque was born from the conviction that academic knowledge should be accessible to all. Our platform gathers books, theses, papers and scientific articles to provide quality educational resources.",
    "about.missionP2": "We support students, researchers and enthusiasts in their quest for knowledge by giving them access to a rich and diverse digital library.",
    "about.missionP3": "Each publication is carefully selected to ensure the quality and relevance of the content offered.",
    "about.qualityTitle": "Guaranteed Quality",
    "about.qualityDesc": "All our content is reviewed and validated",
    "about.valuesTitle": "Our values",
    "about.valuesSubtitle": "The principles that guide our mission of sharing knowledge.",
    "about.val1Title": "Academic Excellence",
    "about.val1Desc": "We promote quality and rigor in all published works.",
    "about.val2Title": "Accessibility",
    "about.val2Desc": "Knowledge should be accessible to all, without geographic or economic barriers.",
    "about.val3Title": "Knowledge Sharing",
    "about.val3Desc": "We believe in the transformative power of shared knowledge.",
    "about.val4Title": "Innovation",
    "about.val4Desc": "We encourage creativity and new research perspectives.",
    "about.storyTitle": "Our story",
    "about.storyP1": "Founded with a passion for making knowledge accessible, KMG Bibliothèque is the result of a simple vision: creating a space where academic works can be shared and consulted freely.",
    "about.storyP2": "Our name evokes the golden quill, a symbol of noble writing and precious knowledge. We aspire to be that quill that traces the path of knowledge for present and future generations.",
    "about.storyP3": "Today, we continue to develop our collection to offer even more resources to our community of learners and researchers.",

    // Contact
    "contact.title": "Contact Us",
    "contact.description": "A question, a suggestion or a partnership request? Don't hesitate to contact us.",
    "contact.infoTitle": "Our contact details",
    "contact.infoDesc": "We are available to answer all your questions about our academic library.",
    "contact.phone": "Phone",
    "contact.email": "Email",
    "contact.hours": "Hours",
    "contact.hoursValue": "Mon - Sat: 8am - 6pm",
    "contact.formTitle": "Send us a message",
    "contact.name": "Full name",
    "contact.namePlaceholder": "Your name",
    "contact.emailPlaceholder": "your@email.com",
    "contact.subject": "Subject",
    "contact.subjectPlaceholder": "Subject of your message",
    "contact.message": "Message",
    "contact.messagePlaceholder": "Your message...",
    "contact.send": "Send message",
    "contact.sending": "Sending...",
    "contact.success": "Message sent!",
    "contact.successDesc": "We will get back to you as soon as possible.",
    "contact.error": "Error sending message",
    "contact.errorDesc": "Please try again later.",

    // Publication detail
    "pub.back": "Back to library",
    "pub.notFound": "Publication not found",
    "pub.notFoundOnline": "This publication does not exist or is no longer available.",
    "pub.notFoundOffline": "This publication has not been viewed online before and is not available offline.",
    "pub.offlineMode": "Offline mode",
    "pub.offlineBanner": "Offline mode — Reading from local cache",
    "pub.views": "views",
    "pub.description": "Description",
    "pub.document": "Document",
    "pub.protected": "This document is protected. Copying is prohibited.",
    "pub.download": "Download document",
    "pub.availableOffline": "Available offline",
    "cite.button": "Cite",
    "cite.title": "Cite this document",
    "cite.help": "Reference ready to paste into your thesis or article. Choose the style required by your institution.",
    "cite.note": "Check how the author's name should be written under your institution's rules.",
    "cite.copy": "Copy",
    "cite.copiedShort": "Copied",
    "cite.copied": "Reference copied",
    "cite.copyFailed": "Copy failed: select the text and copy it manually.",
    "cite.help2": "RIS and Dublin Core can be imported into Zotero, Mendeley, EndNote or a library catalogue.",
    "notice.title": "Bibliographic record",
    "notice.show": "View the record",
    "notice.author": "Author",
    "notice.type": "Document type",
    "notice.year": "Year",
    "notice.language": "Language",
    "notice.publisher": "Publisher",
    "notice.place": "Place",
    "notice.institution": "Institution",
    "notice.faculty": "Faculty / department",
    "notice.supervisor": "Supervisor",
    "notice.dewey": "Subject (Dewey)",
    "notice.keywords": "Keywords",
    "notice.pages": "Pages",
    "notice.reference": "KMG reference",
    "reco.title": "For you",
    "reco.titleVisitor": "Discover",
    "reco.subtitle": "Picked from your reading, your favourites and what readers like you are reading.",
    "reco.subtitleVisitor": "The most-read titles right now and new arrivals. Sign in for personalised picks.",
    "reco.reason.gouts": "Based on your tastes",
    "reco.reason.lecteurs": "Read by readers like you",
    "reco.reason.tendance": "Trending now",
    "reco.reason.nouveaute": "New",
    "reco.reason.populaire": "Widely read",
    "reco.reason.reprendre": "Pick up where you left off",
    "reco.similar": "You may also like",
    "reco.settingTitle": "Personalised recommendations",
    "reco.settingHelp": "When on, the \"For you\" section uses your reading and favourites. When off, it only shows trending titles and new arrivals. Your data stays within KMG Bibliothèque.",
    "reco.settingOn": "Personalised recommendations turned on",
    "reco.settingOff": "Personalised recommendations turned off",
    "reco.settingError": "This setting could not be saved. Please try again.",
    "catalog.browse": "Browse the catalogue index (subjects, years, languages…)",
    "catalog.title": "Catalogue index",
    "catalog.intro": "Browse the library the way you would a major library: by subject (Dewey Decimal Classification), year, language, institution, keyword or author.",
    "catalog.works": "works",
    "catalog.all": "See the whole library",
    "catalog.disciplines": "Subjects (Dewey classification)",
    "catalog.noDiscipline": "Subject classification is in progress.",
    "catalog.unclassified": "work(s) not yet classified by subject.",
    "catalog.years": "Years",
    "catalog.languages": "Languages",
    "catalog.institutions": "Universities and institutions",
    "catalog.keywords": "Keywords",
    "catalog.authors": "Authors",
    "catalog.oai": "Harvestable records (OAI-PMH, Dublin Core):",

    // Footer
    "footer.description": "Your digital academic library for publishing and accessing books, theses and scientific articles.",
    "footer.navigation": "Navigation",
    "footer.categories": "Categories",
    "footer.contact": "Contact",
    "footer.rights": "All rights reserved.",
    "footer.books": "Books",
    "footer.memoirs": "Theses",
    "footer.tfc": "Papers",
    "footer.articles": "Articles",

    // Theme suggestion banner
    "theme.nightSuggestion": "🌙 It's nighttime. Switch to dark mode for a more comfortable reading experience.",
    "theme.daySuggestion": "☀️ It's daytime. Try light mode for better visibility.",
    "theme.activate": "Activate",
    "theme.dismiss": "No thanks",

    // Share
    "share.button": "Share",
    "share.copied": "Link copied!",
    "share.copyError": "Could not copy link",
    "share.copyLink": "Copy link",

    // Chat
    "chat.title": "Community Chat",
    "chat.subtitle": "Chat with the KMG Bibliothèque community",
    "chat.placeholder": "Write a message...",
    "chat.send": "Send",
    "chat.login": "Sign in to join the chat",
    "chat.loginBtn": "Sign in",
    "chat.empty": "No messages yet. Be the first to write!",
    "chat.deleted": "Message deleted",
    "chat.error": "Error sending message",

    // Install PWA
    "install.title": "Install KMG Bibliothèque",
    "install.description": "Install the app on your device for quick access, even offline.",
    "install.alreadyInstalled": "The app is already installed!",
    "install.installButton": "Install the app",
    "install.iosTitle": "How to install on iPhone / iPad:",
    "install.iosStep1": "Tap the Share button",
    "install.iosStep2": "Select 'Add to Home Screen'",
    "install.iosStep3": "Tap 'Add'",
    "install.androidTitle": "How to install on Android:",
    "install.androidStep1": "Tap the menu button",
    "install.androidStep2": "Select 'Install app'",
    "install.feature1": "⚡ Fast loading",
    "install.feature2": "📱 Native-like experience",
    "install.feature3": "🔔 Notifications",
    "nav.install": "Install",

    // Newsletter
    "newsletter.title": "Newsletter",
    "newsletter.subtitle": "Get new publications delivered weekly",
    "newsletter.namePlaceholder": "Your name (optional)",
    "newsletter.emailPlaceholder": "Your email",
    "newsletter.subscribe": "Subscribe",
    "newsletter.success": "You're subscribed! Thank you 🎉",
    "newsletter.alreadySubscribed": "You're already subscribed to the newsletter",
    "newsletter.error": "Subscription error",
    // Welcome: privacy (first visit) and Play Store invitation (Android)
    "welcome.privacyTitle": "Your privacy is a priority for KMG Bibliothèque",
    "welcome.privacyIntro": "Welcome! To give you the best experience, we keep your session, your preferences (theme, language) and the books you read offline on your device.",
    "welcome.privacyAccount": "If you create an account, we store your email address, your reading history and your favorites, only to run the service.",
    "welcome.privacyNoAds": "No ads, no trackers, and we never sell your data.",
    "welcome.learnMore": "Learn more",
    "welcome.accept": "Accept and continue",
    "welcome.appTitle": "Download the KMG Bibliothèque app",
    "welcome.appText": "Read your books more easily, even offline, and get notified of every new publication. The app is free on Google Play.",
    "welcome.appDownload": "Get it on Google Play",
    "welcome.appLater": "Later",
  },
} as const;

export type TranslationKey = keyof typeof translations.fr;

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: TranslationKey, vars?: Record<string, string>) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(() => {
    const saved = localStorage.getItem("plume-lang");
    return (saved === "en" || saved === "fr") ? saved : "fr";
  });

  useEffect(() => {
    localStorage.setItem("plume-lang", language);
    document.documentElement.lang = language;
  }, [language]);

  const t = (key: TranslationKey, vars?: Record<string, string>): string => {
    let text: string = translations[language][key] || translations.fr[key] || key;
    if (vars) {
      Object.entries(vars).forEach(([k, v]) => {
        text = text.replace(`{${k}}`, v);
      });
    }
    return text;
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useLanguage must be used within LanguageProvider");
  return context;
}
