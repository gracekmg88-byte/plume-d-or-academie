import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getAuthUser, isAdmin, unauthorized, forbidden } from "../_shared/auth.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

/**
 * Liste des couvertures pour « Compresser les couvertures » (Admin › Réglages).
 * Renvoie, pour chaque publication, l'adresse de sa couverture et — si elle est dans le dossier
 * public publications/covers — sa taille et son nom de fichier. Le navigateur de l'admin ne
 * télécharge ainsi que les grosses images, au lieu de toutes.
 */
serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const caller = await getAuthUser(req);
    if (!caller) return unauthorized(corsHeaders);
    if (!(await isAdmin(caller.userId))) return forbidden(corsHeaders, "Admin only");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceKey);

    const { data: publications, error } = await supabase
      .from("publications")
      .select("id, title, cover_image_url")
      .not("cover_image_url", "is", null);
    if (error) throw error;

    // Tailles des fichiers du dossier covers (par pages de 1000).
    const sizes = new Map<string, number>();
    for (let offset = 0; ; offset += 1000) {
      const { data: files, error: listError } = await supabase.storage
        .from("publications")
        .list("covers", { limit: 1000, offset });
      if (listError) throw listError;
      for (const f of files ?? []) {
        const size = Number((f.metadata as { size?: number } | null)?.size);
        if (Number.isFinite(size)) sizes.set(`covers/${f.name}`, size);
      }
      if (!files || files.length < 1000) break;
    }

    const publicPrefix = `${supabaseUrl}/storage/v1/object/public/publications/`;
    const covers = (publications || [])
      .filter((p) => p.cover_image_url)
      .map((p) => {
        const url = p.cover_image_url as string;
        const path = url.startsWith(publicPrefix) ? decodeURIComponent(url.slice(publicPrefix.length).split("?")[0]) : null;
        return {
          id: p.id,
          title: p.title,
          url,
          path,
          size: path && sizes.has(path) ? sizes.get(path)! : null,
          // Déjà passée par cet outil : on évite de la recompresser (perte de qualité à chaque passage).
          already_compressed: !!path && /^covers\/compressed_/.test(path),
        };
      });

    return new Response(JSON.stringify({ covers }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: (error as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
