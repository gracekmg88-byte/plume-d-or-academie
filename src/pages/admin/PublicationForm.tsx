import { useState, useEffect } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { BACK_TO_DASHBOARD_STATE } from "@/lib/admin-nav";
import { ArrowLeft, Upload, Save, Loader2, Sparkles, RefreshCw, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import { usePublication, useCreatePublication, useUpdatePublication } from "@/hooks/usePublications";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { compressImage } from "@/lib/compress-image";
import { CATALOG_LANGUAGES, DEWEY_CLASSES, DEWEY_DIVISIONS, isValidIsbn, MAX_KEYWORDS, parseKeywords } from "@/lib/catalog";

const categories = [
  { value: "livre", label: "Livre" },
  { value: "memoire", label: "Mémoire" },
  { value: "tfc", label: "TFC" },
  { value: "article", label: "Article" },
];

export default function PublicationForm() {
  const { id } = useParams<{ id: string }>();
  const isEditing = id && id !== "nouvelle";
  const navigate = useNavigate();
  const { user, isAdmin, loading: authLoading } = useAuth();
  
  const { data: existingPublication, isLoading: publicationLoading } = usePublication(isEditing ? id : "");
  const createPublication = useCreatePublication();
  const updatePublication = useUpdatePublication();

  const [formData, setFormData] = useState({
    title: "",
    author: "",
    description: "",
    category: "livre" as "livre" | "memoire" | "tfc" | "article",
    is_published: false,
    allow_download: false,
    is_featured: false,
  });
  // Catalogage bibliographique (notice de bibliothèque) : champs facultatifs.
  const [catalog, setCatalog] = useState({
    summary: "",
    language: "fr",
    keywords: "",
    dewey_class: "",
    publication_year: "",
    publisher: "",
    publication_place: "",
    isbn: "",
    institution: "",
    faculty: "",
    supervisor: "",
  });
  const setCat = (k: keyof typeof catalog, v: string) => setCatalog((c) => ({ ...c, [k]: v }));
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const [isGeneratingCover, setIsGeneratingCover] = useState(false);
  const [aiCoverUrl, setAiCoverUrl] = useState<string | null>(null);
  const [coverStyle, setCoverStyle] = useState("classique");

  const coverStyles = [
    { value: "minimaliste", label: "Minimaliste", desc: "Épuré et sobre" },
    { value: "colore", label: "Coloré", desc: "Vif et attractif" },
    { value: "classique", label: "Classique", desc: "Académique élégant" },
    { value: "futuriste", label: "Futuriste", desc: "Moderne et tech" },
  ];

  useEffect(() => {
    if (existingPublication) {
      setFormData({
        title: existingPublication.title,
        author: existingPublication.author,
        description: existingPublication.description || "",
        category: existingPublication.category as typeof formData.category,
        is_published: existingPublication.is_published,
        allow_download: (existingPublication as any).allow_download !== false,
        is_featured: (existingPublication as any).is_featured === true,
      });
      const e = existingPublication;
      setCatalog({
        summary: e.summary || "",
        language: e.language || "fr",
        keywords: (e.keywords || []).join(", "),
        dewey_class: e.dewey_class || "",
        publication_year: e.publication_year ? String(e.publication_year) : "",
        publisher: e.publisher || "",
        publication_place: e.publication_place || "",
        isbn: e.isbn || "",
        institution: e.institution || "",
        faculty: e.faculty || "",
        supervisor: e.supervisor || "",
      });
      if (existingPublication.cover_image_url) {
        setCoverPreview(existingPublication.cover_image_url);
      }
    }
  }, [existingPublication]);

  const uploadFile = async (file: File, folder: string) => {
    const fileExt = file.name.split(".").pop();
    const fileName = `${folder}/${Date.now()}.${fileExt}`;
    
    const { error } = await supabase.storage
      .from("publications")
      // Nom unique (horodatage) : le fichier ne change jamais, le navigateur peut le garder 1 an.
      .upload(fileName, file, { cacheControl: "31536000" });

    if (error) throw error;

    const { data } = supabase.storage
      .from("publications")
      .getPublicUrl(fileName);

    return data.publicUrl;
  };

  const handleCoverChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setCoverFile(file);
      setAiCoverUrl(null);
      setCoverPreview(URL.createObjectURL(file));
    }
  };

  const handleGenerateCover = async () => {
    if (!formData.title || !formData.author) {
      toast.error("Veuillez remplir le titre et l'auteur avant de générer la couverture");
      return;
    }

    setIsGeneratingCover(true);
    try {
      // IA d'abord, sinon couverture créée sans IA ; chaque étape a une durée maximale (cover-request.ts).
      const { requestCover } = await import("@/lib/cover-request");
      const result = await requestCover(supabase, {
        title: formData.title,
        author: formData.author,
        category: formData.category,
        style: coverStyle,
      });
      if (result.kind === "ai") {
        setCoverPreview(result.url);
        setAiCoverUrl(result.url);
        setCoverFile(null);
        toast.success("Couverture générée avec succès !");
        return;
      }
      setCoverFile(result.file);
      setCoverPreview(URL.createObjectURL(result.file));
      setAiCoverUrl(null);
      toast.success("Couverture créée (sans IA)", {
        description: result.reason === "billing_required"
          ? "La création d'images par IA nécessite d'activer la facturation du compte Google (Google AI Studio)."
          : "L'IA n'est pas disponible pour le moment.",
      });
    } catch (error: any) {
      console.error("AI cover error:", error);
      toast.error(error.message || "Erreur lors de la génération de la couverture");
    } finally {
      setIsGeneratingCover(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      // Catalogage : contrôlé avant tout envoi de fichier.
      const t = (v: string) => v.replace(/\s+/g, " ").trim();
      const year = catalog.publication_year.trim() ? Number(catalog.publication_year) : null;
      if (year !== null && (!Number.isInteger(year) || year < 1500 || year > new Date().getFullYear() + 1)) {
        toast.error("Année invalide : indiquez l'année d'édition ou de soutenance (ex. 2024).");
        return;
      }
      const isbn = t(catalog.isbn);
      if (isbn && !isValidIsbn(isbn)) {
        toast.error("ISBN invalide : vérifiez les 10 ou 13 chiffres (la clé de contrôle ne correspond pas).");
        return;
      }
      const catalogData = {
        summary: catalog.summary.trim() || null,
        language: catalog.language || "fr",
        keywords: parseKeywords(catalog.keywords),
        dewey_class: catalog.dewey_class || null,
        publication_year: year,
        publisher: t(catalog.publisher) || null,
        publication_place: t(catalog.publication_place) || null,
        isbn: isbn || null,
        institution: t(catalog.institution) || null,
        faculty: t(catalog.faculty) || null,
        supervisor: t(catalog.supervisor) || null,
      };

      let coverImageUrl = existingPublication?.cover_image_url || null;
      let fileUrl = existingPublication?.file_url || null;

      if (aiCoverUrl) {
        // Couverture créée par l'IA : image brute (PNG, souvent 1 à 3 Mo). On la compresse comme une
        // couverture envoyée (800 × 1200 au plus) et on l'enregistre avec la bonne durée de cache.
        // En cas d'échec, on garde l'image de l'IA telle quelle.
        coverImageUrl = aiCoverUrl;
        try {
          const res = await fetch(aiCoverUrl, { credentials: "omit" });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const raw = await res.blob();
          const original = new File([raw], "couverture-ia.png", { type: raw.type || "image/png" });
          const compressed = await compressImage(original, { maxWidth: 800, maxHeight: 1200, quality: 0.8 });
          if (compressed.size < raw.size) coverImageUrl = await uploadFile(compressed, "covers");
        } catch (err) {
          console.warn("AI cover compression failed, keeping original:", err);
        }
      } else if (coverFile) {
        let toUpload: File = coverFile;
        try {
          toUpload = await compressImage(coverFile, { maxWidth: 800, maxHeight: 1200, quality: 0.75 });
        } catch (err) {
          console.warn("Cover compression failed, uploading original:", err);
        }
        coverImageUrl = await uploadFile(toUpload, "covers");
      }

      if (pdfFile) {
        const { optimizePdf } = await import("@/lib/optimize-pdf");
        const optimizedPdf = await optimizePdf(pdfFile);
        fileUrl = await uploadFile(optimizedPdf, "files");
      }

      const publicationData = {
        ...formData,
        cover_image_url: coverImageUrl,
        file_url: fileUrl,
        ...catalogData,
      };

      if (isEditing) {
        await updatePublication.mutateAsync({ id, ...publicationData });
        // Livre réservé aux abonnés : le nouveau PDF (envoyé dans l'espace public) est aussitôt
        // déplacé dans le stockage privé, comme l'ancien.
        if (pdfFile && (existingPublication as { access_level?: string } | undefined)?.access_level === "premium") {
          const { error: moveError } = await supabase.functions.invoke("set-publication-access", {
            body: { publication_id: id, access_level: "premium" },
          });
          if (moveError) toast.error("Le nouveau PDF n'a pas pu être protégé : relancez « Livres Premium » dans Admin → Premium.");
        }
        toast.success("Publication mise à jour");
      } else {
        await createPublication.mutateAsync(publicationData);
        toast.success("Publication créée");
      }

      // Fire-and-forget: ping Google Search Console with the updated sitemap.
      void supabase.functions.invoke("gsc-admin", { body: { action: "auto" } }).catch(() => {});

      navigate("/admin/dashboard", { state: BACK_TO_DASHBOARD_STATE });
    } catch (error: any) {
      toast.error(error.message || "Une erreur est survenue");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (authLoading || (isEditing && publicationLoading)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user || !isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="text-center">
          <h1 className="font-serif text-2xl font-bold text-foreground mb-4">
            Accès non autorisé
          </h1>
          <Link to="/admin">
            <Button>Se connecter</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-card border-b border-border">
        <div className="container flex h-16 items-center gap-4">
          <Link to="/admin/dashboard" state={BACK_TO_DASHBOARD_STATE} className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <h1 className="font-serif text-xl font-bold text-foreground">
            {isEditing ? "Modifier la publication" : "Nouvelle publication"}
          </h1>
        </div>
      </header>

      <div className="container py-8">
        <form onSubmit={handleSubmit} className="max-w-2xl mx-auto space-y-8">
          {/* Basic Info */}
          <div className="bg-card rounded-xl border border-border p-6 space-y-6">
            <h2 className="font-serif text-lg font-semibold text-foreground">
              Informations générales
            </h2>

            <div className="space-y-2">
              <Label htmlFor="title">Titre *</Label>
              <Input
                id="title"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                placeholder="Titre de la publication"
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="author">Auteur *</Label>
              <Input
                id="author"
                value={formData.author}
                onChange={(e) => setFormData({ ...formData, author: e.target.value })}
                placeholder="Nom de l'auteur"
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="category">Catégorie *</Label>
              <Select
                value={formData.category}
                onValueChange={(value: typeof formData.category) =>
                  setFormData({ ...formData, category: value })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner une catégorie" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((cat) => (
                    <SelectItem key={cat.value} value={cat.value}>
                      {cat.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="description">Description</Label>
              <Textarea
                id="description"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Description de la publication..."
                rows={5}
              />
            </div>
          </div>

          {/* Catalogage bibliographique */}
          <div className="bg-card rounded-xl border border-border p-6 space-y-6">
            <div>
              <h2 className="font-serif text-lg font-semibold text-foreground">Catalogage</h2>
              <p className="text-sm text-muted-foreground">
                Notice de bibliothèque : affichée sur la fiche et lue par Google Scholar et les catalogues
                (Dublin Core). Tout est facultatif ; remplissez ce que vous savez.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="summary">Résumé</Label>
              <Textarea
                id="summary"
                value={catalog.summary}
                onChange={(e) => setCat("summary", e.target.value)}
                placeholder="Résumé de l'ouvrage (5 à 15 lignes) : objet, méthode, principaux résultats…"
                rows={5}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="keywords">Mots-clés</Label>
              <Input
                id="keywords"
                value={catalog.keywords}
                onChange={(e) => setCat("keywords", e.target.value)}
                placeholder="ex. éducation, Kinshasa, décrochage scolaire"
              />
              <p className="text-xs text-muted-foreground">
                Séparés par des virgules ; {parseKeywords(catalog.keywords).length}/{MAX_KEYWORDS}. Ils servent aussi à la recherche dans la bibliothèque.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Discipline (classification Dewey)</Label>
                <Select value={catalog.dewey_class || "none"} onValueChange={(v) => setCat("dewey_class", v === "none" ? "" : v)}>
                  <SelectTrigger><SelectValue placeholder="Choisir une discipline" /></SelectTrigger>
                  <SelectContent className="max-h-80">
                    <SelectItem value="none">Non classé</SelectItem>
                    {Object.entries(DEWEY_CLASSES).map(([digit, title]) => (
                      <SelectGroup key={digit}>
                        <SelectLabel>{title}</SelectLabel>
                        {DEWEY_DIVISIONS.filter((d) => d.code.startsWith(digit)).map((d) => (
                          <SelectItem key={d.code} value={d.code}>{d.code} {d.label}</SelectItem>
                        ))}
                      </SelectGroup>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Langue du document</Label>
                <Select value={catalog.language} onValueChange={(v) => setCat("language", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CATALOG_LANGUAGES.map((l) => (
                      <SelectItem key={l.code} value={l.code}>{l.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="publication_year">
                  {formData.category === "memoire" || formData.category === "tfc" ? "Année de soutenance" : "Année d'édition"}
                </Label>
                <Input
                  id="publication_year"
                  inputMode="numeric"
                  maxLength={4}
                  value={catalog.publication_year}
                  onChange={(e) => setCat("publication_year", e.target.value.replace(/\D/g, ""))}
                  placeholder="Vide = année de mise en ligne"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="publication_place">Lieu</Label>
                <Input
                  id="publication_place"
                  value={catalog.publication_place}
                  onChange={(e) => setCat("publication_place", e.target.value)}
                  placeholder="ex. Kinshasa"
                />
              </div>
            </div>

            {formData.category === "livre" ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="publisher">Éditeur</Label>
                  <Input
                    id="publisher"
                    value={catalog.publisher}
                    onChange={(e) => setCat("publisher", e.target.value)}
                    placeholder="Vide = KMG Bibliothèque"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="isbn">ISBN</Label>
                  <Input
                    id="isbn"
                    value={catalog.isbn}
                    onChange={(e) => setCat("isbn", e.target.value)}
                    placeholder="ex. 978-2-1234-5680-3"
                  />
                  {catalog.isbn.trim() && !isValidIsbn(catalog.isbn) && (
                    <p className="text-xs text-destructive">ISBN invalide (clé de contrôle).</p>
                  )}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="institution">Université / établissement</Label>
                  <Input
                    id="institution"
                    value={catalog.institution}
                    onChange={(e) => setCat("institution", e.target.value)}
                    placeholder="ex. Université de Kinshasa"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="faculty">Faculté / département</Label>
                  <Input
                    id="faculty"
                    value={catalog.faculty}
                    onChange={(e) => setCat("faculty", e.target.value)}
                    placeholder="ex. Faculté de psychologie et des sciences de l'éducation"
                  />
                </div>
                {formData.category !== "article" && (
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="supervisor">Directeur / encadreur</Label>
                    <Input
                      id="supervisor"
                      value={catalog.supervisor}
                      onChange={(e) => setCat("supervisor", e.target.value)}
                      placeholder="ex. Prof. Jean Mbuyi"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Files */}
          <div className="bg-card rounded-xl border border-border p-6 space-y-6">
            <h2 className="font-serif text-lg font-semibold text-foreground">
              Fichiers
            </h2>

            {/* Cover Image */}
            <div className="space-y-3">
              <Label>Image de couverture</Label>
              
              {coverPreview && (
                <div className="flex items-start gap-4">
                  <div className="w-32 h-44 rounded-lg overflow-hidden bg-muted shrink-0 border border-border shadow-sm">
                    <img src={coverPreview} alt="Couverture" className="w-full h-full object-cover" />
                  </div>
                  <div className="flex flex-col gap-2 pt-1">
                    <p className="text-xs text-muted-foreground">
                      {aiCoverUrl ? "✨ Générée par IA" : "📁 Image téléversée"}
                    </p>
                    {aiCoverUrl && (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={handleGenerateCover}
                          disabled={isGeneratingCover}
                          className="gap-1.5"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${isGeneratingCover ? "animate-spin" : ""}`} />
                          Régénérer
                        </Button>
                        <a href={aiCoverUrl} download={`couverture-${formData.title || "cover"}.png`} target="_blank" rel="noopener noreferrer">
                          <Button type="button" variant="outline" size="sm" className="gap-1.5 w-full">
                            <Download className="h-3.5 w-3.5" />
                            Télécharger
                          </Button>
                        </a>
                      </>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Option 1: Upload manual */}
                <label className="flex flex-col items-center justify-center w-full h-28 border-2 border-dashed border-border rounded-lg cursor-pointer hover:bg-accent transition-colors">
                  <Upload className="h-6 w-6 text-muted-foreground mb-1.5" />
                  <p className="text-sm font-medium text-muted-foreground">Téléverser</p>
                  <p className="text-xs text-muted-foreground">PNG, JPG (max 5MB)</p>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleCoverChange}
                  />
                </label>

                {/* Option 2: AI Generation */}
                <button
                  type="button"
                  onClick={handleGenerateCover}
                  disabled={isGeneratingCover || !formData.title || !formData.author}
                  className="flex flex-col items-center justify-center w-full h-28 border-2 border-dashed border-primary/40 rounded-lg hover:bg-primary/5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isGeneratingCover ? (
                    <>
                      <Loader2 className="h-6 w-6 text-primary animate-spin mb-1.5" />
                      <p className="text-sm font-medium text-primary">Génération en cours...</p>
                      <p className="text-xs text-muted-foreground">~15-30 secondes</p>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-6 w-6 text-primary mb-1.5" />
                      <p className="text-sm font-medium text-primary">Générer avec l'IA</p>
                      <p className="text-xs text-muted-foreground">Couverture automatique</p>
                    </>
                  )}
                </button>
              </div>
              {(!formData.title || !formData.author) && (
                <p className="text-xs text-muted-foreground italic">
                  💡 Remplissez le titre et l'auteur pour activer la génération IA
                </p>
              )}

              {/* Style selector */}
              <div className="space-y-2">
                <Label className="text-sm">Style de couverture IA</Label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {coverStyles.map((s) => (
                    <button
                      key={s.value}
                      type="button"
                      onClick={() => setCoverStyle(s.value)}
                      className={`flex flex-col items-center p-2.5 rounded-lg border-2 transition-all text-center ${
                        coverStyle === s.value
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border hover:border-primary/30 text-muted-foreground"
                      }`}
                    >
                      <span className="text-sm font-medium">{s.label}</span>
                      <span className="text-[10px] leading-tight mt-0.5">{s.desc}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* PDF File */}
            <div className="space-y-2">
              <Label>Fichier PDF</Label>
              <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-border rounded-lg cursor-pointer hover:bg-accent transition-colors">
                <div className="flex flex-col items-center justify-center py-4">
                  <Upload className="h-8 w-8 text-muted-foreground mb-2" />
                  {pdfFile ? (
                    <p className="text-sm text-foreground font-medium">{pdfFile.name}</p>
                  ) : existingPublication?.file_url ? (
                    <p className="text-sm text-muted-foreground">Fichier existant - Cliquer pour remplacer</p>
                  ) : (
                    <>
                      <p className="text-sm text-muted-foreground">
                        Cliquer pour téléverser un PDF
                      </p>
                      <p className="text-xs text-muted-foreground">
                        PDF (max 50MB)
                      </p>
                    </>
                  )}
                </div>
                <input
                  type="file"
                  accept=".pdf"
                  className="hidden"
                  onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>
          </div>

          {/* Publishing */}
          <div className="bg-card rounded-xl border border-border p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <Label htmlFor="published" className="text-base">Publier</Label>
                <p className="text-sm text-muted-foreground">
                  Rendre cette publication visible sur le site
                </p>
              </div>
              <Switch
                id="published"
                checked={formData.is_published}
                onCheckedChange={(checked) => setFormData({ ...formData, is_published: checked })}
              />
            </div>
            <div className="border-t border-border pt-4 flex items-center justify-between">
              <div>
                <Label htmlFor="allow_download" className="text-base">Autoriser le téléchargement</Label>
                <p className="text-sm text-muted-foreground">
                  Permettre le téléchargement de ce document
                </p>
              </div>
              <Switch
                id="allow_download"
                checked={formData.allow_download}
                onCheckedChange={(checked) => setFormData({ ...formData, allow_download: checked })}
              />
            </div>
            <div className="border-t border-border pt-4 flex items-center justify-between">
              <div>
                <Label htmlFor="is_featured" className="text-base">Mettre à la une ⭐</Label>
                <p className="text-sm text-muted-foreground">
                  Afficher cette publication dans le carrousel de la page d'accueil
                </p>
              </div>
              <Switch
                id="is_featured"
                checked={formData.is_featured}
                onCheckedChange={(checked) => setFormData({ ...formData, is_featured: checked })}
              />
            </div>
          </div>

          {/* Submit */}
          <div className="flex gap-4">
            <Link to="/admin/dashboard" state={BACK_TO_DASHBOARD_STATE} className="flex-1">
              <Button type="button" variant="outline" className="w-full">
                Annuler
              </Button>
            </Link>
            <Button type="submit" className="flex-1 gap-2" disabled={isSubmitting}>
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {isEditing ? "Mettre à jour" : "Créer"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
