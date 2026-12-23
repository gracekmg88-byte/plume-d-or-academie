// @ts-nocheck
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import QRCode from "npm:qrcode@1.5.4";
import { buildCertificatePdf, buildCommitteePdf, pickTemplate } from "./pdf.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
// Domaine public des liens de vérification (QR codes). Format inchangé : /publication/<numéro>.
const PUBLIC_BASE_URL = (Deno.env.get("SITE_URL") ?? "https://www.kmgbibliotheque.com").replace(/\/+$/, "");

function publicationPrefix(category?: string) {
  const c = category?.toLowerCase();
  const year = new Date().getFullYear();
  const catCode = c === "livre" ? "LIV" : c === "memoire" ? "MEM" : c === "tfc" ? "TFC" : c === "article" ? "ART" : "PUB";
  return `KMG-${catCode}-${year}-`;
}

async function nextAvailablePublicationNumber(admin: ReturnType<typeof createClient>, category?: string) {
  const prefix = publicationPrefix(category);

  const [{ data: publications }, { data: certificates }] = await Promise.all([
    admin.from("publications").select("publication_number").like("publication_number", `${prefix}%`),
    admin.from("certificates").select("publication_number").like("publication_number", `${prefix}%`),
  ]);

  const maxSeq = [...(publications ?? []), ...(certificates ?? [])]
    .map((row) => row.publication_number)
    .filter((value): value is string => typeof value === "string")
    .reduce((max, value) => {
      const match = value.match(/(\d+)$/);
      if (!match) return max;
      return Math.max(max, Number.parseInt(match[1], 10) || 0);
    }, 0);

  return `${prefix}${String(maxSeq + 1).padStart(3, "0")}`;
}

/** Clé de service (ancien format JWT ou nouveau sb_secret_…) : appels automatiques de la base. */
async function isServiceKey(token: string): Promise<boolean> {
  if (!token) return false;
  if (token === SUPABASE_SERVICE_ROLE_KEY) return true;
  if (!token.startsWith("sb_secret_") && !token.startsWith("eyJ")) return false;
  try {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?page=1&per_page=1`, {
      headers: { apikey: token, Authorization: `Bearer ${token}` },
    });
    return r.ok;
  } catch {
    return false;
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const COMMITTEE_BUCKET = "committee-attestations";

/** Lien de téléchargement temporaire (10 min) vers l'attestation, espace privé. */
async function committeeSignedUrl(admin: ReturnType<typeof createClient>, path: string, certificateNumber: string) {
  const { data, error } = await admin.storage.from(COMMITTEE_BUCKET)
    .createSignedUrl(path, 600, { download: `Comite-encadrement-${certificateNumber}.pdf` });
  if (error || !data?.signedUrl) throw new Error("Lien de téléchargement impossible : " + (error?.message ?? "inconnu"));
  return data.signedUrl;
}

/**
 * Attestation du Comité d'encadrement scientifique et éditorial (articles certifiés seulement).
 * action « committee » : génère (ou régénère) avec les membres cochés ; « committee_download » : lien.
 */
async function handleCommittee(admin: ReturnType<typeof createClient>, body: any, userId: string) {
  const publicationId = body?.publication_id;
  if (!publicationId || !UUID_RE.test(publicationId)) return json({ error: "publication_id requis" }, 400);
  const { data: cert } = await admin.from("certificates").select("*").eq("publication_id", publicationId).maybeSingle();
  if (!cert) return json({ error: "Générez d'abord le certificat de cet article" }, 404);
  if (cert.status === "revoked") return json({ error: "Ce certificat est révoqué : rétablissez-le d'abord" }, 409);
  if (String(cert.publication_category).toLowerCase() !== "article") {
    return json({ error: "L'attestation du comité concerne uniquement les articles scientifiques" }, 400);
  }
  const { data: existing } = await admin.from("committee_attestations").select("*").eq("publication_id", publicationId).maybeSingle();

  if (body.action === "committee_download") {
    if (!existing) return json({ error: "Aucune attestation pour cet article" }, 404);
    return json({ success: true, url: await committeeSignedUrl(admin, existing.pdf_path, cert.certificate_number), attestation: existing });
  }

  const ids = Array.isArray(body?.member_ids) ? body.member_ids.filter((x: unknown) => typeof x === "string" && UUID_RE.test(x)) : [];
  if (!ids.length) return json({ error: "Cochez au moins un membre du comité" }, 400);
  if (ids.length > 12) return json({ error: "12 membres au maximum sur l'attestation" }, 400);
  const { data: rows, error: mErr } = await admin.from("editorial_committee_members")
    .select("id, honorific, full_name, role, affiliation, sort_order, created_at")
    .in("id", ids).eq("active", true)
    .order("sort_order", { ascending: true }).order("created_at", { ascending: true });
  if (mErr) throw mErr;
  if (!rows?.length) return json({ error: "Membres introuvables ou désactivés" }, 400);
  const members = rows.map((m) => ({ id: m.id, honorific: m.honorific ?? "", full_name: m.full_name, role: m.role ?? "Membre", affiliation: m.affiliation ?? "" }));

  const { data: pub } = await admin.from("publications").select("title, author, category, created_at").eq("id", publicationId).maybeSingle();
  const verificationUrl = cert.verification_url || `${PUBLIC_BASE_URL}/publication/${cert.publication_number}`;
  const qrDataUrl = await QRCode.toDataURL(verificationUrl, {
    errorCorrectionLevel: "H", margin: 1, width: 512, color: { dark: "#0B1B33", light: "#FFFFFF" },
  });
  const qrBytes = Uint8Array.from(atob(qrDataUrl.split(",")[1]), (c) => c.charCodeAt(0));
  const issuedAt = existing?.issued_at ?? new Date().toISOString();
  const pdfBytes = await buildCommitteePdf({
    title: pub?.title ?? cert.publication_title,
    author: pub?.author ?? cert.publication_author,
    category: "article",
    publicationDate: pub?.created_at ?? cert.publication_date,
    certificateNumber: cert.certificate_number,
    publicationNumber: cert.publication_number,
    verificationUrl,
    qrBytes,
    members,
    issuedAt,
  });
  const pdfPath = `${cert.certificate_number}/comite.pdf`;
  const { error: upErr } = await admin.storage.from(COMMITTEE_BUCKET)
    .upload(pdfPath, pdfBytes, { contentType: "application/pdf", upsert: true });
  if (upErr) throw upErr;
  const row = {
    publication_id: publicationId, certificate_number: cert.certificate_number, members, pdf_path: pdfPath,
    issued_at: issuedAt, updated_at: new Date().toISOString(), issued_by: userId,
  };
  const { data: saved, error: sErr } = await admin.from("committee_attestations")
    .upsert(row, { onConflict: "publication_id" }).select().single();
  if (sErr) throw sErr;
  await admin.from("audit_log").insert({
    user_id: userId, action: existing ? "regenerate_committee_attestation" : "generate_committee_attestation",
    table_name: "committee_attestations", record_id: saved.id,
    new_value: `${cert.certificate_number} : ${members.length} membre(s)`,
  });
  return json({ success: true, url: await committeeSignedUrl(admin, pdfPath, cert.certificate_number), attestation: saved });
}

/** Retire le PDF et le QR code publics d'un certificat. */
async function removeCertificateFiles(admin: ReturnType<typeof createClient>, certificateNumber: string) {
  const { error } = await admin.storage.from("certificates")
    .remove([`${certificateNumber}/certificate.pdf`, `${certificateNumber}/qr.png`]);
  if (error) console.error("Suppression des fichiers du certificat :", error.message);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  let publicationId: string | null = null;
  let publicationNumberAssigned = false;
  let wasRegeneration = false;

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!token) return json({ error: "Non authentifié" }, 401);

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const body = await req.json().catch(() => ({}));

    // Appel automatique de la base (clé de service) : seulement la régénération après modification.
    const service = await isServiceKey(token);
    let userId: string | null = null;
    if (service) {
      userId = UUID_RE.test(body?.requested_by ?? "") ? body.requested_by : null;
    } else {
      const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        global: { headers: { Authorization: `Bearer ${token}` } },
      });
      const { data: userData, error: userErr } = await userClient.auth.getUser();
      if (userErr || !userData.user) return json({ error: "Session invalide" }, 401);
      userId = userData.user.id;
      const { data: roleRow } = await admin
        .from("user_roles").select("role")
        .eq("user_id", userId).eq("role", "admin").maybeSingle();
      if (!roleRow) return json({ error: "Accès réservé aux administrateurs" }, 403);
    }

    if (!service && (body?.action === "committee" || body?.action === "committee_download")) {
      return await handleCommittee(admin, body, userId!);
    }
    const action = service ? "generate" : (["revoke", "restore", "delete"].includes(body?.action) ? body.action : "generate");
    publicationId = body?.publication_id;
    const regenerate = body?.regenerate === true || action === "restore";
    wasRegeneration = regenerate;
    if (!publicationId || typeof publicationId !== "string" || !UUID_RE.test(publicationId)) {
      return json({ error: "publication_id requis" }, 400);
    }

    const { data: existing } = await admin
      .from("certificates").select("*")
      .eq("publication_id", publicationId).maybeSingle();

    const audit = async (what: string, recordId: string, value: string | null) => {
      if (!userId) return;
      await admin.from("audit_log").insert({ user_id: userId, action: what, table_name: "certificates", record_id: recordId, new_value: value });
    };

    // ---------------------------------------------------------------- révocation / suppression
    if (action === "revoke") {
      if (!existing) return json({ error: "Aucun certificat pour ce document" }, 404);
      if (existing.status === "revoked") return json({ error: "Ce certificat est déjà révoqué" }, 409);
      const reason = String(body?.reason ?? "").trim().slice(0, 500);
      if (reason.length < 5) return json({ error: "Indiquez le motif de la révocation" }, 400);
      await removeCertificateFiles(admin, existing.certificate_number);
      const { data: cert, error } = await admin.from("certificates").update({
        status: "revoked", revocation_reason: reason, revoked_by: userId, revoked_at: new Date().toISOString(),
        certificate_pdf_url: null, qr_code_url: null,
      }).eq("id", existing.id).select().single();
      if (error) throw error;
      await admin.from("publications").update({ certification_status: "not_certified" }).eq("id", publicationId);
      await audit("revoke_certificate", existing.id, `${existing.certificate_number} : ${reason}`);
      return json({ success: true, certificate: cert });
    }

    if (action === "delete") {
      if (!existing) return json({ error: "Aucun certificat pour ce document" }, 404);
      if (String(body?.confirm ?? "").trim().toUpperCase() !== existing.certificate_number.toUpperCase()) {
        return json({ error: "Confirmation incorrecte : recopiez le numéro du certificat" }, 400);
      }
      await removeCertificateFiles(admin, existing.certificate_number);
      const { error } = await admin.from("certificates").delete().eq("id", existing.id);
      if (error) throw error;
      await admin.from("publications").update({ certification_status: "not_certified" }).eq("id", publicationId);
      await audit("delete_certificate", existing.id, `${existing.certificate_number} / ${existing.publication_number} — ${existing.publication_title}`);
      return json({ success: true, deleted: existing.certificate_number });
    }

    if (action === "restore") {
      if (!existing) return json({ error: "Aucun certificat pour ce document" }, 404);
      if (existing.status !== "revoked") return json({ error: "Ce certificat n'est pas révoqué" }, 409);
    } else {
      if (existing && !regenerate) {
        return json({ error: "Cette publication possède déjà un certificat", certificate: existing }, 409);
      }
      if (existing?.status === "revoked") {
        return json({ error: "Ce certificat est révoqué : rétablissez-le d'abord" }, 409);
      }
    }


    const { data: pub, error: pubErr } = await admin
      .from("publications").select("*").eq("id", publicationId).maybeSingle();
    if (pubErr || !pub) return json({ error: "Publication introuvable" }, 404);
    if (!pub.is_published) return json({ error: "La publication doit être publiée avant certification" }, 400);

    await admin.from("publications").update({ certification_status: "pending" }).eq("id", publicationId);

    // Numéro de publication : réutilise s'il est réellement libre, sinon régénère
    let publicationNumber: string = pub.publication_number;
    if (existing?.publication_number) {
      publicationNumber = existing.publication_number;
    }

    if (publicationNumber) {
      const { data: conflictingCert } = await admin
        .from("certificates")
        .select("id, publication_id")
        .eq("publication_number", publicationNumber)
        .neq("publication_id", publicationId)
        .maybeSingle();

      const { data: conflictingPublication } = await admin
        .from("publications")
        .select("id")
        .eq("publication_number", publicationNumber)
        .neq("id", publicationId)
        .maybeSingle();

      if (conflictingCert || conflictingPublication) {
        publicationNumber = "";
      }
    }

    if (!publicationNumber) {
      publicationNumber = await nextAvailablePublicationNumber(admin, pub.category);
      await admin.from("publications").update({ publication_number: publicationNumber }).eq("id", publicationId);
      publicationNumberAssigned = true;
    } else if (pub.publication_number !== publicationNumber) {
      await admin.from("publications").update({ publication_number: publicationNumber }).eq("id", publicationId);
    }

    // Numéro de certificat : réutilise celui existant si régénération, sinon en génère un nouveau
    let certificateNumber: string;
    if (existing?.certificate_number) {
      certificateNumber = existing.certificate_number;
    } else {
      const { data: certNum, error: numErr } = await admin
        .rpc("next_certificate_number", { _category: pub.category });
      if (numErr || !certNum) throw new Error("Erreur numéro cert: " + numErr?.message);
      certificateNumber = certNum;
    }

    // L'URL publique pointe vers la page de la publication par son numéro
    const verificationUrl = `${PUBLIC_BASE_URL}/publication/${publicationNumber}`;

    const qrDataUrl = await QRCode.toDataURL(verificationUrl, {
      errorCorrectionLevel: "H", margin: 1, width: 512,
      color: { dark: "#0B1B33", light: "#FFFFFF" },
    });
    const qrBytes = Uint8Array.from(atob(qrDataUrl.split(",")[1]), (c) => c.charCodeAt(0));

    const qrPath = `${certificateNumber}/qr.png`;
    const { error: qrUpErr } = await admin.storage.from("certificates")
      .upload(qrPath, qrBytes, { contentType: "image/png", upsert: true });
    if (qrUpErr) throw qrUpErr;
    // Le paramètre ?v= force les navigateurs et le CDN à prendre la nouvelle version après une mise à jour.
    const version = Date.now();
    const qrCodeUrl = `${admin.storage.from("certificates").getPublicUrl(qrPath).data.publicUrl}?v=${version}`;

    // Choix du modèle selon catégorie
    const template = pickTemplate(pub.category);

    const pdfBytes = await buildCertificatePdf({
      template,
      title: pub.title,
      author: pub.author,
      category: pub.category,
      publicationDate: pub.created_at,
      certificateNumber,
      publicationNumber,
      verificationUrl,
      qrBytes,
      // Régénération : on garde la date de délivrance d'origine
      issuedAt: existing?.issued_at ?? undefined,
    });

    const pdfPath = `${certificateNumber}/certificate.pdf`;
    const { error: pdfUpErr } = await admin.storage.from("certificates")
      .upload(pdfPath, pdfBytes, { contentType: "application/pdf", upsert: true });
    if (pdfUpErr) throw pdfUpErr;
    const certificatePdfUrl = `${admin.storage.from("certificates").getPublicUrl(pdfPath).data.publicUrl}?v=${version}`;

    let cert;
    if (existing) {
      const { data: updated, error: updErr } = await admin
        .from("certificates").update({
          publication_number: publicationNumber,
          verification_url: verificationUrl,
          qr_code_url: qrCodeUrl,
          certificate_pdf_url: certificatePdfUrl,
          publication_title: pub.title,
          publication_author: pub.author,
          publication_category: pub.category,
          publication_date: pub.created_at,
          status: "certified",
          updated_at: new Date().toISOString(),
        }).eq("id", existing.id).select().single();
      if (updErr) throw updErr;
      cert = updated;
    } else {
      const { data: inserted, error: insErr } = await admin
        .from("certificates").insert({
          publication_id: publicationId,
          certificate_number: certificateNumber,
          publication_number: publicationNumber,
          verification_url: verificationUrl,
          qr_code_url: qrCodeUrl,
          certificate_pdf_url: certificatePdfUrl,
          status: "certified",
          publication_title: pub.title,
          publication_author: pub.author,
          publication_category: pub.category,
          publication_date: pub.created_at,
          issued_by: userId,
        }).select().single();
      if (insErr) throw insErr;
      cert = inserted;
    }

    await admin.from("publications").update({ certification_status: "certified" }).eq("id", publicationId);

    await audit(
      action === "restore" ? "restore_certificate" : service ? "auto_update_certificate" : existing ? "regenerate_certificate" : "generate_certificate",
      cert.id, `${publicationNumber} / ${certificateNumber}`);

    return json({ success: true, certificate: cert });

  } catch (e) {
    console.error("generate-certificate error", e);

    if (publicationId) {
      try {
        const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
        await admin
          .from("publications")
          .update({
            certification_status: wasRegeneration ? "certified" : "not_certified",
            ...(publicationNumberAssigned ? { publication_number: null } : {}),
          })
          .eq("id", publicationId);
      } catch (rollbackError) {
        console.error("generate-certificate rollback error", rollbackError);
      }
    }

    return json({ error: e instanceof Error ? e.message : "Erreur inconnue" }, 500);
  }
});

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// Les helpers PDF (templates, polices Unicode, dessin) sont dans ./pdf.ts

