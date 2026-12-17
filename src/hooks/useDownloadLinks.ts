// Liens de téléchargement à usage unique (administration).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const SITE_URL = (import.meta.env.VITE_SITE_URL || "https://www.kmgbibliotheque.com").replace(/\/+$/, "");

export const downloadLinkUrl = (token: string) => `${SITE_URL}/telecharger/${token}`;

export interface DownloadLinkRow {
  id: string;
  token: string;
  publication_id: string;
  created_at: string;
  expires_at: string;
  used_at: string | null;
  used_user_agent: string | null;
  revoked_at: string | null;
  publication_title: string | null;
}

export type DownloadLinkState = "unused" | "used" | "expired" | "revoked";

export function linkState(l: Pick<DownloadLinkRow, "used_at" | "revoked_at" | "expires_at">, now = Date.now()): DownloadLinkState {
  if (l.revoked_at) return "revoked";
  if (l.used_at) return "used";
  if (new Date(l.expires_at).getTime() <= now) return "expired";
  return "unused";
}

export function useCreateDownloadLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (publicationId: string): Promise<string> => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Non connecté");
      const { data, error } = await supabase
        .from("download_links")
        .insert({ publication_id: publicationId, created_by: user.id })
        .select("token")
        .single();
      if (error) throw error;
      return downloadLinkUrl(data.token);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-download-links"] }),
  });
}

export function useDownloadLinks() {
  return useQuery({
    queryKey: ["admin-download-links"],
    queryFn: async (): Promise<DownloadLinkRow[]> => {
      const { data, error } = await supabase
        .from("download_links")
        .select("id, token, publication_id, created_at, expires_at, used_at, used_user_agent, revoked_at, publications(title)")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []).map((r) => ({
        ...(r as Omit<DownloadLinkRow, "publication_title">),
        publication_title: (r as unknown as { publications?: { title?: string } | null }).publications?.title ?? null,
      }));
    },
  });
}

export function useRevokeDownloadLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("download_links").update({ revoked_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-download-links"] }),
  });
}
