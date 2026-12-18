import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./useAuth";

export type AnnotationKind = "note" | "bookmark";

export interface Annotation {
  id: string;
  user_id: string;
  publication_id: string;
  page_number: number;
  content: string;
  color: string;
  kind: AnnotationKind;
  created_at: string;
  updated_at: string;
}

/** Longueur maximale d'une note (même limite côté serveur). */
export const NOTE_MAX_LENGTH = 5000;

const sortByPage = (a: Annotation, b: Annotation) =>
  a.page_number - b.page_number || a.created_at.localeCompare(b.created_at);

const normalizeKind = <T extends { kind?: string | null }>(a: T) =>
  ({ ...a, kind: a.kind === "bookmark" ? "bookmark" : "note" }) as T & { kind: AnnotationKind };

/** Notes et signets du lecteur connecté pour un ouvrage. */
export function useAnnotations(publicationId: string) {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data: all = [], isLoading } = useQuery({
    queryKey: ["annotations", publicationId, user?.id],
    enabled: !!user && !!publicationId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("annotations")
        .select("*")
        .eq("publication_id", publicationId)
        .eq("user_id", user!.id)
        .order("page_number", { ascending: true });
      if (error) throw error;
      return (data ?? []).map(normalizeKind) as Annotation[];
    },
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["annotations", publicationId] });
    void queryClient.invalidateQueries({ queryKey: ["my-annotations"] });
  };

  const notes = all.filter((a) => a.kind === "note").sort(sortByPage);
  const bookmarks = all.filter((a) => a.kind === "bookmark").sort(sortByPage);

  const addAnnotation = useMutation({
    mutationFn: async ({ pageNumber, content, color }: { pageNumber: number; content: string; color?: string }) => {
      if (!user) throw new Error("Non connecté");
      const { data, error } = await supabase
        .from("annotations")
        .insert({
          user_id: user.id,
          publication_id: publicationId,
          page_number: pageNumber,
          content: content.slice(0, NOTE_MAX_LENGTH),
          color: color || "#FDE047",
          kind: "note",
        })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: invalidate,
  });

  const updateAnnotation = useMutation({
    mutationFn: async ({ id, content, color }: { id: string; content: string; color?: string }) => {
      const updates: { content: string; color?: string } = { content: content.slice(0, NOTE_MAX_LENGTH) };
      if (color) updates.color = color;
      const { error } = await supabase.from("annotations").update(updates).eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  const deleteAnnotation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("annotations").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  /** Ajoute ou retire le signet de la page. Renvoie true si la page est maintenant marquée. */
  const toggleBookmark = useMutation({
    mutationFn: async (pageNumber: number) => {
      if (!user) throw new Error("Non connecté");
      const existing = all.find((a) => a.kind === "bookmark" && a.page_number === pageNumber);
      if (existing) {
        const { error } = await supabase.from("annotations").delete().eq("id", existing.id);
        if (error) throw error;
        return false;
      }
      const { error } = await supabase.from("annotations").insert({
        user_id: user.id,
        publication_id: publicationId,
        page_number: pageNumber,
        content: "",
        kind: "bookmark",
      });
      // Doublon (double appui rapide) : le signet existe déjà, c'est le résultat voulu.
      if (error && error.code !== "23505") throw error;
      return true;
    },
    onSuccess: invalidate,
  });

  const getPageAnnotations = (page: number) => notes.filter((a) => a.page_number === page);
  const getAnnotationCount = (page: number) => getPageAnnotations(page).length;
  const isBookmarked = (page: number) => bookmarks.some((b) => b.page_number === page);

  return {
    /** Notes seulement (sans les signets), triées par page. */
    annotations: notes,
    notes,
    bookmarks,
    all,
    isLoading,
    addAnnotation,
    updateAnnotation,
    deleteAnnotation,
    toggleBookmark,
    getPageAnnotations,
    getAnnotationCount,
    isBookmarked,
  };
}

export interface MyAnnotation extends Annotation {
  publications: {
    id: string;
    title: string;
    author: string | null;
    category: string | null;
    publication_year: number | null;
  } | null;
}

/** Toutes les notes et tous les signets du lecteur, tous ouvrages confondus (page « Mes notes »). */
export function useMyAnnotations() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["my-annotations", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("annotations")
        .select("*, publications(id, title, author, category, publication_year)")
        .eq("user_id", user!.id)
        .order("updated_at", { ascending: false })
        .limit(2000);
      if (error) throw error;
      return (data ?? []).map(normalizeKind) as unknown as MyAnnotation[];
    },
  });
}
