import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export interface Certificate {
  id: string;
  publication_id: string;
  certificate_number: string;
  publication_number: string;
  verification_url: string;
  qr_code_url: string | null;
  certificate_pdf_url: string | null;
  status: string;
  publication_title: string;
  publication_author: string;
  publication_category: string;
  publication_date: string;
  issued_at: string;
  created_at: string;
  revoked_at?: string | null;
  revocation_reason?: string | null;
}

/** Un certificat révoqué n'est plus valide. */
export const isRevoked = (c: Pick<Certificate, "status"> | null | undefined) => c?.status === "revoked";

export function useCertificate(publicationId?: string) {
  return useQuery({
    queryKey: ["certificate", publicationId],
    enabled: !!publicationId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("certificates")
        .select("*")
        .eq("publication_id", publicationId!)
        .maybeSingle();
      if (error) throw error;
      return data as Certificate | null;
    },
  });
}

export function useCertificateByNumber(number?: string) {
  return useQuery({
    queryKey: ["certificate-by-number", number],
    enabled: !!number,
    queryFn: async () => {
      // Compatibilité avec tous les certificats déjà délivrés : le QR code peut contenir
      // un numéro de certificat (CERT-2026-001, KMG-MEM-2026-001) ou un numéro de publication.
      const code = number!.trim().toUpperCase();
      if (!/^[A-Z0-9-]{3,40}$/.test(code)) return null;
      const { data, error } = await supabase
        .from("certificates")
        .select("*")
        .or(`certificate_number.eq.${code},publication_number.eq.${code}`)
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as Certificate | null;
    },
  });
}

export function useGenerateCertificate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: string | { publicationId: string; regenerate?: boolean }) => {
      const payload =
        typeof input === "string"
          ? { publication_id: input, regenerate: false }
          : { publication_id: input.publicationId, regenerate: !!input.regenerate };
      const { data, error } = await supabase.functions.invoke("generate-certificate", {
        body: payload,
      });
      if (error) throw new Error(error.message);
      if ((data as any)?.error) throw new Error((data as any).error);
      return { cert: (data as any).certificate as Certificate, regenerated: payload.regenerate };
    },
    onSuccess: ({ cert, regenerated }) => {
      toast.success(regenerated ? "Certificat régénéré" : "Certificat généré", {
        description: cert.certificate_number,
      });
      qc.invalidateQueries({ queryKey: ["certificate", cert.publication_id] });
      qc.invalidateQueries({ queryKey: ["publication", cert.publication_id] });
      qc.invalidateQueries({ queryKey: ["publications"] });
      qc.invalidateQueries({ queryKey: ["admin-publications"] });
      qc.invalidateQueries({ queryKey: ["recent-certificates"] });
      qc.invalidateQueries({ queryKey: ["certificates-count"] });
    },
    onError: (e: Error) => {
      toast.error("Échec de génération", { description: e.message });
    },
  });
}


export function useRecentCertificates(limit = 10) {
  return useQuery({
    queryKey: ["recent-certificates", limit],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("certificates")
        .select("*")
        .order("issued_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return data as Certificate[];
    },
  });
}

/** Nombre total de certificats émis (sans télécharger les fiches). */
export function useCertificatesCount() {
  return useQuery({
    queryKey: ["certificates-count"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("certificates")
        .select("id", { count: "exact", head: true });
      if (error) throw error;
      return count ?? 0;
    },
  });
}

type CertificateAction =
  | { action: "revoke"; publicationId: string; reason: string }
  | { action: "restore"; publicationId: string }
  | { action: "delete"; publicationId: string; confirm: string };

/** Révoquer, rétablir ou supprimer définitivement un certificat (administrateurs uniquement, contrôlé par le serveur). */
export function useCertificateAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CertificateAction) => {
      const { data, error } = await supabase.functions.invoke("generate-certificate", {
        body: {
          action: input.action,
          publication_id: input.publicationId,
          reason: input.action === "revoke" ? input.reason : undefined,
          confirm: input.action === "delete" ? input.confirm : undefined,
        },
      });
      if (error) {
        const ctx = (error as { context?: Response }).context;
        const body = ctx && typeof ctx.json === "function" ? await ctx.json().catch(() => null) : null;
        throw new Error(body?.error || error.message);
      }
      if ((data as { error?: string })?.error) throw new Error((data as { error: string }).error);
      return input;
    },
    onSuccess: (input) => {
      toast.success(
        input.action === "revoke" ? "Certificat révoqué" : input.action === "restore" ? "Certificat rétabli" : "Certificat supprimé",
      );
      qc.invalidateQueries({ queryKey: ["certificate", input.publicationId] });
      qc.invalidateQueries({ queryKey: ["certificate-by-number"] });
      qc.invalidateQueries({ queryKey: ["recent-certificates"] });
      qc.invalidateQueries({ queryKey: ["certificates-count"] });
      qc.invalidateQueries({ queryKey: ["publication", input.publicationId] });
    },
    onError: (e: Error) => toast.error("Action impossible", { description: e.message }),
  });
}
