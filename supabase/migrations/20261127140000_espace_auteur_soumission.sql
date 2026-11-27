-- =====================================================================================
-- ESPACE AUTEUR — ÉTAPE 2 : soumission avec contrat, notifications, vue d'administration
-- =====================================================================================
-- • author_submit() : seul chemin pour envoyer un ouvrage. Vérifie l'auteur, le contrat
--   actif, la présence réelle des fichiers dans le stockage privé, enregistre l'acceptation
--   (heure serveur, version, empreinte, adresse IP, navigateur) puis passe l'ouvrage en
--   « Soumis ». Renvoie le numéro de référence.
-- • Notifications dans l'application (cloche) : à l'auteur à chaque décision, aux
--   administrateurs pour chaque demande d'auteur ou ouvrage soumis. Aucune notification
--   push générale n'est envoyée.
-- • admin_author_overview() : liste des auteurs pour l'administration (avec e-mail).
-- =====================================================================================

CREATE OR REPLACE FUNCTION public.author_submit(_submission_id uuid, _contract_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  prof record;
  sub record;
  ctr record;
  acc_id uuid;
  headers jsonb;
  ip text;
  ua text;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Connectez-vous pour soumettre un ouvrage.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO prof FROM public.author_profiles WHERE user_id = uid;
  IF prof IS NULL OR prof.status <> 'approved' THEN
    RAISE EXCEPTION 'Votre compte auteur doit être validé avant de soumettre un ouvrage.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO sub FROM public.author_submissions WHERE id = _submission_id FOR UPDATE;
  IF sub IS NULL OR sub.author_profile_id <> prof.id THEN
    RAISE EXCEPTION 'Ouvrage introuvable.' USING ERRCODE = '42501';
  END IF;
  IF sub.status NOT IN ('draft', 'changes_requested') THEN
    RAISE EXCEPTION 'Cet ouvrage a déjà été soumis.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO ctr FROM public.author_contracts WHERE id = _contract_id;
  IF ctr IS NULL OR ctr.status <> 'active' THEN
    RAISE EXCEPTION 'Le contrat présenté n''est plus en vigueur : rechargez la page pour lire la version actuelle.' USING ERRCODE = '22023';
  END IF;

  -- Les fichiers doivent exister dans le dossier privé de l'auteur, pour cet ouvrage.
  IF sub.pdf_path IS NULL OR sub.pdf_path NOT LIKE uid::text || '/' || sub.id::text || '/%'
     OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'author-submissions' AND name = sub.pdf_path) THEN
    RAISE EXCEPTION 'Le fichier PDF de l''ouvrage est introuvable : envoyez-le à nouveau.' USING ERRCODE = '23514';
  END IF;
  IF sub.cover_path IS NULL OR sub.cover_path NOT LIKE uid::text || '/' || sub.id::text || '/%'
     OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'author-submissions' AND name = sub.cover_path) THEN
    RAISE EXCEPTION 'La couverture de l''ouvrage est introuvable : envoyez-la à nouveau.' USING ERRCODE = '23514';
  END IF;

  BEGIN
    headers := nullif(current_setting('request.headers', true), '')::jsonb;
  EXCEPTION WHEN others THEN headers := NULL;
  END;
  ip := left(coalesce(headers ->> 'cf-connecting-ip', split_part(headers ->> 'x-forwarded-for', ',', 1)), 64);
  ua := left(headers ->> 'user-agent', 500);

  PERFORM set_config('kmg.trusted', 'on', true);
  INSERT INTO public.author_contract_acceptances
    (author_profile_id, user_id, contract_id, contract_version, contract_sha256, submission_id, ip_address, user_agent)
  VALUES (prof.id, uid, ctr.id, ctr.version, '-', sub.id, nullif(btrim(ip), ''), ua)
  RETURNING id INTO acc_id;

  UPDATE public.author_submissions
     SET status = 'submitted', contract_acceptance_id = acc_id
   WHERE id = sub.id;
  PERFORM set_config('kmg.trusted', '', true);

  RETURN sub.reference;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.author_submit(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.author_submit(uuid, uuid) TO authenticated;

-- -------------------------------------------------------------------------------------
-- Notifications (cloche de l'application)
-- -------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.kmg_notify_admins(_title text, _message text, _ref uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.notifications (user_id, title, message, type, reference_id)
  SELECT ur.user_id, _title, _message, 'author_admin', _ref
  FROM public.user_roles ur WHERE ur.role = 'admin'::public.app_role;
$$;
REVOKE EXECUTE ON FUNCTION public.kmg_notify_admins(text, text, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.author_profiles_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' OR (NEW.status = 'pending' AND OLD.status = 'rejected') THEN
    PERFORM public.kmg_notify_admins('✍️ Nouvelle demande d''auteur',
      NEW.pen_name || ' demande à rejoindre l''Espace Auteur.', NEW.id);
  ELSIF NEW.status IS DISTINCT FROM OLD.status AND NEW.user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, type, reference_id)
    VALUES (NEW.user_id,
      CASE NEW.status WHEN 'approved' THEN '✅ Compte auteur validé'
                      WHEN 'suspended' THEN '⏸️ Compte auteur suspendu'
                      WHEN 'rejected' THEN 'Demande d''auteur non retenue'
                      ELSE 'Compte auteur mis à jour' END,
      CASE NEW.status WHEN 'approved' THEN 'Vous pouvez maintenant soumettre vos ouvrages depuis votre Espace Auteur.'
                      ELSE coalesce(NEW.admin_note, 'Consultez votre Espace Auteur pour plus de détails.') END,
      'author', NEW.id);
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS author_profiles_notify ON public.author_profiles;
CREATE TRIGGER author_profiles_notify
  AFTER INSERT OR UPDATE OF status ON public.author_profiles
  FOR EACH ROW EXECUTE FUNCTION public.author_profiles_notify();

CREATE OR REPLACE FUNCTION public.author_submissions_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  IF NEW.status = 'submitted' THEN
    PERFORM public.kmg_notify_admins('📘 Ouvrage soumis',
      '« ' || NEW.title || ' » (' || NEW.reference || ', version ' || NEW.version || ') attend votre vérification.', NEW.id);
  ELSIF NEW.user_id IS NOT NULL AND NEW.status IN ('under_review', 'changes_requested', 'approved', 'published', 'rejected') THEN
    INSERT INTO public.notifications (user_id, title, message, type, reference_id)
    VALUES (NEW.user_id,
      CASE NEW.status WHEN 'under_review' THEN '🔎 Ouvrage en cours de vérification'
                      WHEN 'changes_requested' THEN '✏️ Corrections demandées'
                      WHEN 'approved' THEN '✅ Ouvrage approuvé'
                      WHEN 'published' THEN '🎉 Ouvrage publié'
                      WHEN 'rejected' THEN 'Ouvrage refusé' END,
      '« ' || NEW.title || ' » (' || NEW.reference || ') : ' ||
      CASE NEW.status WHEN 'under_review' THEN 'l''équipe KMG examine votre ouvrage.'
                      WHEN 'changes_requested' THEN 'consultez les observations et envoyez une nouvelle version.'
                      WHEN 'approved' THEN 'il sera bientôt publié dans le catalogue.'
                      WHEN 'published' THEN 'il est maintenant disponible dans le catalogue KMG.'
                      WHEN 'rejected' THEN coalesce(NEW.rejection_reason, 'consultez votre Espace Auteur.') END,
      'author', NEW.id);
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS author_submissions_notify ON public.author_submissions;
CREATE TRIGGER author_submissions_notify
  AFTER UPDATE OF status ON public.author_submissions
  FOR EACH ROW EXECUTE FUNCTION public.author_submissions_notify();

-- -------------------------------------------------------------------------------------
-- Administration : liste des auteurs avec e-mail et compteurs
-- -------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_author_overview()
RETURNS TABLE (
  id uuid, user_id uuid, email text, pen_name text, legal_name text, biography text, phone text,
  country text, city text, status text, admin_note text, created_at timestamptz, reviewed_at timestamptz,
  submissions_count bigint, published_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Réservé aux administrateurs' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT p.id, p.user_id, u.email::text, p.pen_name, p.legal_name, p.biography, p.phone, p.country, p.city,
         p.status, p.admin_note, p.created_at, p.reviewed_at,
         (SELECT count(*) FROM public.author_submissions s WHERE s.author_profile_id = p.id AND s.status <> 'draft'),
         (SELECT count(*) FROM public.author_submissions s WHERE s.author_profile_id = p.id AND s.status = 'published')
  FROM public.author_profiles p
  LEFT JOIN auth.users u ON u.id = p.user_id
  ORDER BY (p.status = 'pending') DESC, p.created_at DESC;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_author_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_author_overview() TO authenticated;
