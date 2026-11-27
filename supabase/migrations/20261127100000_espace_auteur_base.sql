-- =====================================================================================
-- ESPACE AUTEUR — ÉTAPE 1 : structure de la base (tables, sécurité, contrat, réglages)
-- =====================================================================================
-- Objet : permettre aux auteurs de soumettre des ouvrages, mesurer les pages réellement
-- lues (validées par le serveur) et calculer leur rémunération (40 % des revenus nets
-- admissibles, répartis au prorata des pages admissibles lues).
--
-- Principes :
--  • Rien n'est supprimé ni modifié dans les données existantes. Seules des colonnes
--    facultatives sont AJOUTÉES à publications (auteur rattaché, nombre de pages, etc.).
--  • Un auteur ne voit que ses propres données et ne peut rien modifier d'argent.
--  • Toutes les opérations financières passent par le serveur (fonctions sécurisées,
--    étapes 2 à 5) ; aucune table d'argent n'est modifiable directement depuis le site.
--  • Les relevés clôturés, paiements, acceptations de contrat et journaux de calcul
--    sont protégés contre toute modification silencieuse (déclencheurs).
--  • Le comptage des pages (reading_*) n'est écrit QUE par le serveur (fonction
--    reading-track, étape 3) ; le navigateur n'y a aucun accès direct.
--
-- Période de rémunération = mois civil, heure de Lubumbashi (UTC+2).
-- Devise : USD (tous les paiements d'abonnement actuels sont en USD).
-- =====================================================================================

-- -------------------------------------------------------------------------------------
-- 0. Fonctions utilitaires
-- -------------------------------------------------------------------------------------

-- Qui a le droit d'agir « côté administration » ?
--  • un administrateur connecté ;
--  • le serveur (service_role : fonctions Edge) ;
--  • une connexion SQL directe de maintenance (aucun jeton d'utilisateur) ;
--  • une fonction serveur de confiance qui a posé le drapeau de transaction kmg.trusted
--    (ce réglage n'est pas accessible depuis le site : PostgREST n'expose pas set_config).
-- SECURITY INVOKER volontairement : current_user doit être celui de l'appelant.
CREATE OR REPLACE FUNCTION public.kmg_is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT
    coalesce(current_setting('kmg.trusted', true), '') = 'on'
    OR coalesce(auth.role(), '') = 'service_role'
    OR (auth.role() IS NULL AND current_user NOT IN ('anon', 'authenticated'))
    OR coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false);
$$;

COMMENT ON FUNCTION public.kmg_is_staff() IS
  'Vrai pour un administrateur, le serveur (service_role), la maintenance SQL directe, ou une fonction de confiance (kmg.trusted).';

-- Mois de rémunération (1er jour du mois, heure de Lubumbashi).
CREATE OR REPLACE FUNCTION public.kmg_period(_ts timestamptz DEFAULT now())
RETURNS date
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT date_trunc('month', _ts AT TIME ZONE 'Africa/Lubumbashi')::date;
$$;

-- Numéros de référence (AUT-2026-00001, RET-2026-00001). SECURITY DEFINER : les compteurs
-- ne sont pas accessibles directement depuis le site.
CREATE SEQUENCE IF NOT EXISTS public.author_submission_ref_seq;
CREATE SEQUENCE IF NOT EXISTS public.withdrawal_ref_seq;
CREATE OR REPLACE FUNCTION public.kmg_next_reference(_kind text)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN CASE _kind
    WHEN 'submission' THEN 'AUT-' || to_char(now() AT TIME ZONE 'Africa/Lubumbashi', 'YYYY') || '-'
                           || lpad(nextval('public.author_submission_ref_seq')::text, 5, '0')
    WHEN 'withdrawal' THEN 'RET-' || to_char(now() AT TIME ZONE 'Africa/Lubumbashi', 'YYYY') || '-'
                           || lpad(nextval('public.withdrawal_ref_seq')::text, 5, '0')
  END;
END;
$$;

-- Lecture d'un réglage du programme auteurs (site_settings, catégorie « auteurs » UNIQUEMENT),
-- avec valeur par défaut. SECURITY DEFINER : la politique existante de site_settings ne rend
-- pas ces clés lisibles par les utilisateurs ; elle reste inchangée.
CREATE OR REPLACE FUNCTION public.kmg_setting_text(_key text, _default text)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce((SELECT btrim(value) FROM public.site_settings WHERE key = _key AND category = 'auteurs'), _default);
$$;

-- Lecture d'un réglage numérique (site_settings), avec valeur par défaut.
CREATE OR REPLACE FUNCTION public.kmg_setting_num(_key text, _default numeric)
RETURNS numeric
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v text;
BEGIN
  v := public.kmg_setting_text(_key, NULL);
  IF v IS NULL OR v !~ '^\s*-?[0-9]+(\.[0-9]+)?\s*$' THEN RETURN _default; END IF;
  RETURN v::numeric;
END;
$$;

-- Vrai si la seule différence entre deux versions d'une ligne est la mise à NULL de
-- certaines colonnes (cas de la suppression d'un compte : ON DELETE SET NULL).
CREATE OR REPLACE FUNCTION public.kmg_only_nulled(_old jsonb, _new jsonb, _cols text[])
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM jsonb_each(_old) o
    WHERE o.value IS DISTINCT FROM (_new -> o.key)
      AND NOT (o.key = ANY (_cols) AND jsonb_typeof(_new -> o.key) = 'null')
  );
$$;

-- Bloque toute modification / suppression (journaux, paiements, acceptations…),
-- sauf : maintenance explicite (SET LOCAL kmg.maintenance = 'on' en SQL direct), ou mise à
-- NULL des colonnes passées en argument du déclencheur (suppression d'un compte utilisateur).
CREATE OR REPLACE FUNCTION public.kmg_forbid_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND TG_NARGS > 0
     AND public.kmg_only_nulled(to_jsonb(OLD), to_jsonb(NEW), TG_ARGV) THEN
    RETURN NEW;
  END IF;
  IF coalesce(current_setting('kmg.maintenance', true), '') = 'on'
     AND auth.role() IS NULL AND current_user NOT IN ('anon', 'authenticated') THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  RAISE EXCEPTION 'Enregistrement protégé (%) : il ne peut être ni modifié ni supprimé. Toute correction passe par une nouvelle écriture visible.', TG_TABLE_NAME
    USING ERRCODE = '42501';
END;
$$;

-- -------------------------------------------------------------------------------------
-- 1. Profils d'auteur (statut d'auteur demandé par l'utilisateur, validé par l'admin)
-- -------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.author_profiles (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  author_id     uuid REFERENCES public.authors(id) ON DELETE SET NULL,   -- fiche publique /auteur/<slug>
  pen_name      text NOT NULL CHECK (length(btrim(pen_name)) BETWEEN 2 AND 200),
  legal_name    text CHECK (legal_name IS NULL OR length(btrim(legal_name)) BETWEEN 2 AND 200),
  biography     text CHECK (biography IS NULL OR length(biography) <= 10000),
  phone         text CHECK (phone IS NULL OR length(phone) <= 40),
  country       text CHECK (country IS NULL OR length(country) <= 80),
  city          text CHECK (city IS NULL OR length(city) <= 80),
  status        text NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'approved', 'suspended', 'rejected')),
  admin_note    text CHECK (admin_note IS NULL OR length(admin_note) <= 4000),
  reviewed_by   uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.author_profiles IS 'Comptes auteurs : demande du statut, validation ou suspension par l''administration.';
CREATE INDEX IF NOT EXISTS author_profiles_status_idx ON public.author_profiles (status);
CREATE INDEX IF NOT EXISTS author_profiles_author_id_idx ON public.author_profiles (author_id);

-- L'utilisateur courant est-il un auteur validé ?
CREATE OR REPLACE FUNCTION public.is_approved_author(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.author_profiles WHERE user_id = _user_id AND status = 'approved');
$$;

-- Identifiant du profil auteur de l'utilisateur connecté (NULL s'il n'en a pas).
CREATE OR REPLACE FUNCTION public.my_author_profile_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id FROM public.author_profiles WHERE user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.author_profiles_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  IF NOT public.kmg_is_staff() THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.user_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION 'Profil auteur : uniquement pour votre propre compte' USING ERRCODE = '42501';
      END IF;
      IF public.kmg_setting_text('author_program_open', 'false') <> 'true' THEN
        RAISE EXCEPTION 'L''Espace Auteur n''est pas encore ouvert aux nouvelles demandes.' USING ERRCODE = '42501';
      END IF;
      NEW.status := 'pending';
      NEW.admin_note := NULL; NEW.reviewed_by := NULL; NEW.reviewed_at := NULL;
      NEW.author_id := NULL;
    ELSE
      -- L'auteur peut corriger ses informations, jamais son statut ni les champs d'administration.
      NEW.user_id := OLD.user_id; NEW.status := OLD.status; NEW.admin_note := OLD.admin_note;
      NEW.reviewed_by := OLD.reviewed_by; NEW.reviewed_at := OLD.reviewed_at;
      NEW.author_id := OLD.author_id; NEW.created_at := OLD.created_at;
      -- Une demande refusée peut être renvoyée : elle repasse « en attente ».
      IF OLD.status = 'rejected' THEN NEW.status := 'pending'; END IF;
    END IF;
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.reviewed_by := coalesce(auth.uid(), NEW.reviewed_by);
    NEW.reviewed_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS author_profiles_guard ON public.author_profiles;
CREATE TRIGGER author_profiles_guard
  BEFORE INSERT OR UPDATE ON public.author_profiles
  FOR EACH ROW EXECUTE FUNCTION public.author_profiles_guard();

ALTER TABLE public.author_profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Auteur : voir son profil" ON public.author_profiles;
CREATE POLICY "Auteur : voir son profil" ON public.author_profiles
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.kmg_is_staff());
DROP POLICY IF EXISTS "Auteur : demander le statut" ON public.author_profiles;
CREATE POLICY "Auteur : demander le statut" ON public.author_profiles
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid() OR public.kmg_is_staff());
DROP POLICY IF EXISTS "Auteur : modifier son profil" ON public.author_profiles;
CREATE POLICY "Auteur : modifier son profil" ON public.author_profiles
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR public.kmg_is_staff())
  WITH CHECK (user_id = auth.uid() OR public.kmg_is_staff());
-- Aucune suppression depuis le site (un profil porte un historique financier).

-- -------------------------------------------------------------------------------------
-- 2. Contrats de distribution (versions) et acceptations
-- -------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.author_contracts (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version             text NOT NULL UNIQUE CHECK (length(btrim(version)) BETWEEN 1 AND 40),
  title               text NOT NULL,
  body                text NOT NULL CHECK (length(body) BETWEEN 100 AND 100000),
  exclusivity_months  integer NOT NULL CHECK (exclusivity_months BETWEEN 1 AND 120),
  author_share_rate   numeric(5,4) NOT NULL DEFAULT 0.40 CHECK (author_share_rate > 0 AND author_share_rate < 1),
  status              text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'archived')),
  activated_at        timestamptz,
  created_by          uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.author_contracts IS 'Versions du contrat de distribution exclusive. Une seule version active ; le texte d''une version acceptée ne change plus.';
CREATE UNIQUE INDEX IF NOT EXISTS author_contracts_one_active ON public.author_contracts ((true)) WHERE status = 'active';

CREATE TABLE IF NOT EXISTS public.author_contract_acceptances (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_profile_id  uuid NOT NULL REFERENCES public.author_profiles(id) ON DELETE RESTRICT,
  user_id            uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  contract_id        uuid NOT NULL REFERENCES public.author_contracts(id) ON DELETE RESTRICT,
  contract_version   text NOT NULL,
  contract_sha256    text NOT NULL,              -- empreinte du texte exact accepté
  submission_id      uuid,                       -- ouvrage concerné (clé étrangère ajoutée plus bas)
  accepted_at        timestamptz NOT NULL DEFAULT now(),
  ip_address         text,
  user_agent         text CHECK (user_agent IS NULL OR length(user_agent) <= 500)
);
COMMENT ON TABLE public.author_contract_acceptances IS 'Preuve d''acceptation du contrat : date et heure (serveur), version, empreinte du texte. Non modifiable.';
CREATE INDEX IF NOT EXISTS author_contract_acceptances_author_idx ON public.author_contract_acceptances (author_profile_id);

CREATE OR REPLACE FUNCTION public.author_contracts_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM public.author_contract_acceptances WHERE contract_id = OLD.id) THEN
      RAISE EXCEPTION 'Ce contrat a déjà été accepté par des auteurs : il ne peut pas être supprimé (archivez-le).' USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;
  NEW.updated_at := now();
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.body, NEW.version, NEW.exclusivity_months, NEW.author_share_rate, NEW.title)
       IS DISTINCT FROM (OLD.body, OLD.version, OLD.exclusivity_months, OLD.author_share_rate, OLD.title)
       AND (OLD.status <> 'draft'
            OR EXISTS (SELECT 1 FROM public.author_contract_acceptances WHERE contract_id = OLD.id)) THEN
      RAISE EXCEPTION 'Le texte d''un contrat activé ou accepté ne peut plus changer : créez une nouvelle version.' USING ERRCODE = '42501';
    END IF;
    IF OLD.status = 'archived' AND NEW.status <> 'archived' THEN
      RAISE EXCEPTION 'Un contrat archivé ne peut pas être réactivé : créez une nouvelle version.' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF NEW.status = 'active' AND (TG_OP = 'INSERT' OR OLD.status <> 'active') THEN
    NEW.activated_at := now();
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS author_contracts_guard ON public.author_contracts;
CREATE TRIGGER author_contracts_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.author_contracts
  FOR EACH ROW EXECUTE FUNCTION public.author_contracts_guard();

CREATE OR REPLACE FUNCTION public.author_contract_acceptances_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE c record;
BEGIN
  SELECT * INTO c FROM public.author_contracts WHERE id = NEW.contract_id;
  IF c.status <> 'active' THEN
    RAISE EXCEPTION 'Seule la version active du contrat peut être acceptée.' USING ERRCODE = '42501';
  END IF;
  NEW.accepted_at := now();                                  -- heure du serveur, jamais celle du navigateur
  NEW.contract_version := c.version;
  NEW.contract_sha256 := encode(extensions.digest(c.body, 'sha256'), 'hex');
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS author_contract_acceptances_guard ON public.author_contract_acceptances;
CREATE TRIGGER author_contract_acceptances_guard
  BEFORE INSERT ON public.author_contract_acceptances
  FOR EACH ROW EXECUTE FUNCTION public.author_contract_acceptances_guard();
DROP TRIGGER IF EXISTS author_contract_acceptances_lock ON public.author_contract_acceptances;
CREATE TRIGGER author_contract_acceptances_lock
  BEFORE UPDATE OR DELETE ON public.author_contract_acceptances
  FOR EACH ROW EXECUTE FUNCTION public.kmg_forbid_change('user_id');

ALTER TABLE public.author_contracts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Contrat actif lisible" ON public.author_contracts;
CREATE POLICY "Contrat actif lisible" ON public.author_contracts
  FOR SELECT TO anon, authenticated USING (status <> 'draft' OR public.kmg_is_staff());
DROP POLICY IF EXISTS "Admins gèrent les contrats" ON public.author_contracts;
CREATE POLICY "Admins gèrent les contrats" ON public.author_contracts
  FOR ALL TO authenticated USING (public.kmg_is_staff()) WITH CHECK (public.kmg_is_staff());

ALTER TABLE public.author_contract_acceptances ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Auteur : voir ses acceptations" ON public.author_contract_acceptances;
CREATE POLICY "Auteur : voir ses acceptations" ON public.author_contract_acceptances
  FOR SELECT TO authenticated
  USING (author_profile_id = public.my_author_profile_id() OR public.kmg_is_staff());
-- Pas d'écriture directe : l'acceptation est enregistrée par la fonction de soumission (étape 2).

-- -------------------------------------------------------------------------------------
-- 3. Ouvrages soumis par les auteurs
-- -------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.author_submissions (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference               text NOT NULL UNIQUE,
  author_profile_id       uuid NOT NULL REFERENCES public.author_profiles(id) ON DELETE RESTRICT,
  user_id                 uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  title                   text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 300),
  subtitle                text CHECK (subtitle IS NULL OR length(subtitle) <= 300),
  author_name             text NOT NULL CHECK (length(btrim(author_name)) BETWEEN 2 AND 300),
  author_bio              text CHECK (author_bio IS NULL OR length(author_bio) <= 10000),
  summary                 text CHECK (summary IS NULL OR length(summary) <= 20000),
  category                public.content_category NOT NULL DEFAULT 'livre',
  genre                   text CHECK (genre IS NULL OR length(genre) <= 120),    -- catégorie scientifique ou littéraire
  language                text NOT NULL DEFAULT 'fr' CHECK (length(language) BETWEEN 2 AND 40),
  page_count              integer CHECK (page_count IS NULL OR page_count BETWEEN 1 AND 20000),
  cover_path              text CHECK (cover_path IS NULL OR length(cover_path) <= 500),
  pdf_path                text CHECK (pdf_path IS NULL OR length(pdf_path) <= 500),
  keywords                text[] NOT NULL DEFAULT '{}' CHECK (cardinality(keywords) <= 30),
  status                  text NOT NULL DEFAULT 'draft'
                          CHECK (status IN ('draft', 'submitted', 'under_review', 'changes_requested',
                                            'approved', 'published', 'rejected')),
  version                 integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  admin_note              text CHECK (admin_note IS NULL OR length(admin_note) <= 10000),
  rejection_reason        text CHECK (rejection_reason IS NULL OR length(rejection_reason) <= 10000),
  contract_acceptance_id  uuid REFERENCES public.author_contract_acceptances(id) ON DELETE RESTRICT,
  publication_id          uuid REFERENCES public.publications(id) ON DELETE SET NULL,
  submitted_at            timestamptz,
  reviewed_by             uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at             timestamptz,
  published_at            timestamptz,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.author_submissions IS 'Ouvrages soumis depuis l''Espace Auteur, avec numéro de référence et suivi de validation.';
CREATE INDEX IF NOT EXISTS author_submissions_author_idx ON public.author_submissions (author_profile_id, created_at DESC);
CREATE INDEX IF NOT EXISTS author_submissions_status_idx ON public.author_submissions (status, submitted_at);
CREATE UNIQUE INDEX IF NOT EXISTS author_submissions_publication_uidx
  ON public.author_submissions (publication_id) WHERE publication_id IS NOT NULL;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'author_contract_acceptances_submission_fkey') THEN
    ALTER TABLE public.author_contract_acceptances
      ADD CONSTRAINT author_contract_acceptances_submission_fkey
      FOREIGN KEY (submission_id) REFERENCES public.author_submissions(id) ON DELETE RESTRICT;
  END IF;
END $$;

-- Historique de chaque changement de statut (et des versions de fichiers envoyées).
CREATE TABLE IF NOT EXISTS public.author_submission_events (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  submission_id  uuid NOT NULL REFERENCES public.author_submissions(id) ON DELETE CASCADE,
  actor_id       uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  from_status    text,
  to_status      text NOT NULL,
  version        integer NOT NULL,
  note           text,
  pdf_path       text,
  cover_path     text,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS author_submission_events_sub_idx ON public.author_submission_events (submission_id, created_at);

CREATE OR REPLACE FUNCTION public.author_submissions_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  staff boolean := public.kmg_is_staff();
  trusted boolean := coalesce(current_setting('kmg.trusted', true), '') = 'on';
  owner_user uuid;
BEGIN
  NEW.updated_at := now();

  IF TG_OP = 'INSERT' THEN
    NEW.created_at := now();
    SELECT user_id INTO owner_user FROM public.author_profiles WHERE id = NEW.author_profile_id;
    NEW.user_id := owner_user;
    IF NOT staff THEN
      IF owner_user IS DISTINCT FROM auth.uid() OR NOT public.is_approved_author(auth.uid()) THEN
        RAISE EXCEPTION 'Seul un auteur validé peut créer une soumission, pour son propre compte.' USING ERRCODE = '42501';
      END IF;
      NEW.status := 'draft'; NEW.version := 1;
      NEW.admin_note := NULL; NEW.rejection_reason := NULL; NEW.contract_acceptance_id := NULL;
      NEW.publication_id := NULL; NEW.submitted_at := NULL; NEW.reviewed_by := NULL;
      NEW.reviewed_at := NULL; NEW.published_at := NULL;
    END IF;
    NEW.reference := public.kmg_next_reference('submission');
    RETURN NEW;
  END IF;

  -- UPDATE
  NEW.id := OLD.id; NEW.reference := OLD.reference; NEW.created_at := OLD.created_at;
  NEW.author_profile_id := OLD.author_profile_id;
  IF NOT (staff AND NEW.user_id IS NULL) THEN NEW.user_id := OLD.user_id; END IF;

  IF NOT staff THEN
    IF OLD.status NOT IN ('draft', 'changes_requested') THEN
      RAISE EXCEPTION 'Cet ouvrage est en cours de traitement : il ne peut plus être modifié.' USING ERRCODE = '42501';
    END IF;
    -- Champs réservés à l'administration ou au circuit de soumission.
    NEW.status := OLD.status; NEW.version := OLD.version; NEW.admin_note := OLD.admin_note;
    NEW.rejection_reason := OLD.rejection_reason; NEW.contract_acceptance_id := OLD.contract_acceptance_id;
    NEW.publication_id := OLD.publication_id; NEW.submitted_at := OLD.submitted_at;
    NEW.reviewed_by := OLD.reviewed_by; NEW.reviewed_at := OLD.reviewed_at; NEW.published_at := OLD.published_at;
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    -- Transitions autorisées.
    IF NOT (
         (OLD.status IN ('draft', 'changes_requested') AND NEW.status = 'submitted')
      OR (OLD.status = 'submitted'    AND NEW.status IN ('under_review', 'changes_requested', 'rejected'))
      OR (OLD.status = 'under_review' AND NEW.status IN ('approved', 'changes_requested', 'rejected'))
      OR (OLD.status = 'approved'     AND NEW.status IN ('published', 'changes_requested', 'rejected'))
      OR (OLD.status = 'published'    AND NEW.status = 'approved')          -- dépublication
    ) THEN
      RAISE EXCEPTION 'Changement de statut impossible : % → %', OLD.status, NEW.status USING ERRCODE = '22023';
    END IF;

    IF NEW.status = 'submitted' THEN
      -- Seul le circuit de soumission (fonction serveur de confiance) envoie un ouvrage, avec le contrat accepté.
      IF NOT trusted AND auth.role() IS NOT NULL THEN
        RAISE EXCEPTION 'La soumission passe par la fonction dédiée (acceptation du contrat).' USING ERRCODE = '42501';
      END IF;
      IF NEW.contract_acceptance_id IS NULL THEN
        RAISE EXCEPTION 'Le contrat de distribution doit être accepté avant la soumission.' USING ERRCODE = '42501';
      END IF;
      IF NEW.pdf_path IS NULL OR NEW.cover_path IS NULL OR NEW.page_count IS NULL
         OR NEW.summary IS NULL OR NEW.genre IS NULL THEN
        RAISE EXCEPTION 'Soumission incomplète : PDF, couverture, nombre de pages, résumé et catégorie sont obligatoires.' USING ERRCODE = '23514';
      END IF;
      IF OLD.status = 'changes_requested' THEN NEW.version := OLD.version + 1; END IF;
      NEW.submitted_at := now();
    ELSE
      -- Décision de l'administration : jamais sur son propre ouvrage.
      IF auth.uid() IS NOT NULL AND auth.uid() = OLD.user_id AND NOT trusted THEN
        RAISE EXCEPTION 'Un auteur ne peut pas valider son propre ouvrage.' USING ERRCODE = '42501';
      END IF;
      NEW.reviewed_by := coalesce(auth.uid(), NEW.reviewed_by);
      NEW.reviewed_at := now();
      IF NEW.status = 'rejected' AND coalesce(btrim(NEW.rejection_reason), '') = '' THEN
        RAISE EXCEPTION 'Indiquez le motif du refus.' USING ERRCODE = '23514';
      END IF;
      IF NEW.status = 'changes_requested' AND coalesce(btrim(NEW.admin_note), '') = '' THEN
        RAISE EXCEPTION 'Indiquez les corrections demandées.' USING ERRCODE = '23514';
      END IF;
      IF NEW.status = 'published' THEN
        IF NEW.publication_id IS NULL THEN
          RAISE EXCEPTION 'Publication impossible : aucune fiche du catalogue n''est rattachée.' USING ERRCODE = '23514';
        END IF;
        NEW.published_at := now();
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS author_submissions_guard ON public.author_submissions;
CREATE TRIGGER author_submissions_guard
  BEFORE INSERT OR UPDATE ON public.author_submissions
  FOR EACH ROW EXECUTE FUNCTION public.author_submissions_guard();

CREATE OR REPLACE FUNCTION public.author_submissions_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.author_submission_events
      (submission_id, actor_id, from_status, to_status, version, note, pdf_path, cover_path)
    VALUES (NEW.id, auth.uid(), CASE WHEN TG_OP = 'UPDATE' THEN OLD.status END, NEW.status, NEW.version,
            CASE NEW.status WHEN 'rejected' THEN NEW.rejection_reason
                            WHEN 'changes_requested' THEN NEW.admin_note END,
            NEW.pdf_path, NEW.cover_path);
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS author_submissions_history ON public.author_submissions;
CREATE TRIGGER author_submissions_history
  AFTER INSERT OR UPDATE ON public.author_submissions
  FOR EACH ROW EXECUTE FUNCTION public.author_submissions_history();

DROP TRIGGER IF EXISTS author_submission_events_lock ON public.author_submission_events;
CREATE TRIGGER author_submission_events_lock
  BEFORE UPDATE ON public.author_submission_events
  FOR EACH ROW EXECUTE FUNCTION public.kmg_forbid_change('actor_id');

ALTER TABLE public.author_submissions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Auteur : voir ses ouvrages" ON public.author_submissions;
CREATE POLICY "Auteur : voir ses ouvrages" ON public.author_submissions
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.kmg_is_staff());
DROP POLICY IF EXISTS "Auteur : créer un brouillon" ON public.author_submissions;
CREATE POLICY "Auteur : créer un brouillon" ON public.author_submissions
  FOR INSERT TO authenticated
  WITH CHECK (author_profile_id = public.my_author_profile_id() OR public.kmg_is_staff());
DROP POLICY IF EXISTS "Auteur : modifier un brouillon" ON public.author_submissions;
CREATE POLICY "Auteur : modifier un brouillon" ON public.author_submissions
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR public.kmg_is_staff())
  WITH CHECK (user_id = auth.uid() OR public.kmg_is_staff());
DROP POLICY IF EXISTS "Auteur : supprimer un brouillon" ON public.author_submissions;
CREATE POLICY "Auteur : supprimer un brouillon" ON public.author_submissions
  FOR DELETE TO authenticated
  USING (user_id = auth.uid() AND status = 'draft' AND contract_acceptance_id IS NULL);

ALTER TABLE public.author_submission_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Auteur : historique de ses ouvrages" ON public.author_submission_events;
CREATE POLICY "Auteur : historique de ses ouvrages" ON public.author_submission_events
  FOR SELECT TO authenticated
  USING (public.kmg_is_staff() OR EXISTS (
    SELECT 1 FROM public.author_submissions s WHERE s.id = submission_id AND s.user_id = auth.uid()));

-- -------------------------------------------------------------------------------------
-- 4. Catalogue : rattacher une publication à son auteur (colonnes facultatives)
-- -------------------------------------------------------------------------------------
ALTER TABLE public.publications
  ADD COLUMN IF NOT EXISTS author_profile_id    uuid REFERENCES public.author_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source_submission_id uuid REFERENCES public.author_submissions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS page_count           integer CHECK (page_count IS NULL OR page_count BETWEEN 1 AND 20000),
  ADD COLUMN IF NOT EXISTS royalty_eligible     boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.publications.royalty_eligible IS
  'Vrai pour un ouvrage du programme auteurs : ses pages lues comptent dans la rémunération.';
CREATE INDEX IF NOT EXISTS publications_author_profile_idx ON public.publications (author_profile_id) WHERE author_profile_id IS NOT NULL;

-- -------------------------------------------------------------------------------------
-- 5. Mesure des pages lues (écrite UNIQUEMENT par le serveur)
-- -------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reading_sessions (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  publication_id     uuid REFERENCES public.publications(id) ON DELETE SET NULL,
  client_session_key text NOT NULL CHECK (length(client_session_key) BETWEEN 8 AND 80),
  platform           text CHECK (platform IS NULL OR platform IN ('web', 'android', 'ios')),
  app_version        text CHECK (app_version IS NULL OR length(app_version) <= 40),
  user_agent         text CHECK (user_agent IS NULL OR length(user_agent) <= 500),
  ip_hash            text,
  premium_at_start   boolean NOT NULL DEFAULT false,
  started_at         timestamptz NOT NULL DEFAULT now(),
  last_event_at      timestamptz,
  ended_at           timestamptz,
  events_count       integer NOT NULL DEFAULT 0,
  pages_counted      integer NOT NULL DEFAULT 0,
  flagged            boolean NOT NULL DEFAULT false,
  flag_reasons       text[] NOT NULL DEFAULT '{}',
  UNIQUE (user_id, client_session_key)
);
COMMENT ON TABLE public.reading_sessions IS 'Sessions de lecture (une par ouverture du lecteur), créées par le serveur.';
CREATE INDEX IF NOT EXISTS reading_sessions_user_idx ON public.reading_sessions (user_id, started_at DESC);
CREATE INDEX IF NOT EXISTS reading_sessions_pub_idx ON public.reading_sessions (publication_id, started_at DESC);

-- Chaque signal reçu du lecteur, avec la décision du serveur (journal détaillé, vérifiable).
CREATE TABLE IF NOT EXISTS public.reading_events (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id         uuid NOT NULL REFERENCES public.reading_sessions(id) ON DELETE CASCADE,
  seq                integer NOT NULL CHECK (seq >= 0),
  page               integer NOT NULL CHECK (page >= 1),
  reported_visible_ms integer NOT NULL CHECK (reported_visible_ms >= 0),
  server_elapsed_ms  integer,                      -- temps mesuré par le serveur depuis le signal précédent
  active             boolean NOT NULL DEFAULT false,
  outcome            text NOT NULL CHECK (outcome IN ('counted', 'already_counted', 'too_short', 'inactive',
                                                      'rate_limited', 'not_premium', 'own_book', 'not_eligible',
                                                      'page_out_of_range', 'flagged', 'duplicate')),
  received_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, seq)                         -- un signal renvoyé deux fois n'est enregistré qu'une fois
);
CREATE INDEX IF NOT EXISTS reading_events_session_idx ON public.reading_events (session_id, received_at);

-- Pages admissibles : une ligne = une page lue par un lecteur, pour un ouvrage, sur un mois.
-- La contrainte UNIQUE interdit de compter deux fois la même page (même lecteur, même ouvrage, même mois).
CREATE TABLE IF NOT EXISTS public.reading_pages (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  period             date NOT NULL CHECK (period = date_trunc('month', period)::date),
  user_id            uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  publication_id     uuid NOT NULL REFERENCES public.publications(id) ON DELETE RESTRICT,
  author_profile_id  uuid NOT NULL REFERENCES public.author_profiles(id) ON DELETE RESTRICT,
  page               integer NOT NULL CHECK (page >= 1),
  session_id         uuid REFERENCES public.reading_sessions(id) ON DELETE SET NULL,
  event_id           bigint REFERENCES public.reading_events(id) ON DELETE SET NULL,
  counted_at         timestamptz NOT NULL DEFAULT now(),
  is_eligible        boolean NOT NULL DEFAULT true,
  ineligible_reason  text,
  invalidated_by     uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  invalidated_at     timestamptz,
  UNIQUE (period, user_id, publication_id, page)
);
COMMENT ON TABLE public.reading_pages IS 'Pages admissibles validées par le serveur ; base du calcul de rémunération.';
CREATE INDEX IF NOT EXISTS reading_pages_author_period_idx ON public.reading_pages (period, author_profile_id) WHERE is_eligible;
CREATE INDEX IF NOT EXISTS reading_pages_pub_period_idx ON public.reading_pages (publication_id, period);

-- -------------------------------------------------------------------------------------
-- 6. Rémunération : fonds mensuel, relevés, ajustements, journal de calcul
-- -------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.monthly_revenue_pools (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period                date NOT NULL UNIQUE CHECK (period = date_trunc('month', period)::date),
  currency              text NOT NULL DEFAULT 'USD',
  gross_revenue         numeric(14,2) NOT NULL DEFAULT 0 CHECK (gross_revenue >= 0),
  channel_fees          numeric(14,2) NOT NULL DEFAULT 0 CHECK (channel_fees >= 0),
  other_deductions      numeric(14,2) NOT NULL DEFAULT 0 CHECK (other_deductions >= 0),
  net_eligible_revenue  numeric(14,2) NOT NULL DEFAULT 0 CHECK (net_eligible_revenue >= 0),
  author_share_rate     numeric(5,4) NOT NULL DEFAULT 0.40 CHECK (author_share_rate > 0 AND author_share_rate < 1),
  author_fund           numeric(14,2) NOT NULL DEFAULT 0 CHECK (author_fund >= 0),
  kmg_share             numeric(14,2) NOT NULL DEFAULT 0 CHECK (kmg_share >= 0),
  total_pages_read      bigint NOT NULL DEFAULT 0,
  eligible_pages        bigint NOT NULL DEFAULT 0,
  authors_count         integer NOT NULL DEFAULT 0,
  status                text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'calculated', 'closed')),
  deductions_note       text,
  details               jsonb NOT NULL DEFAULT '{}'::jsonb,   -- détail par canal de paiement, réglages utilisés
  calculated_at         timestamptz,
  closed_at             timestamptz,
  closed_by             uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CHECK (author_fund + kmg_share <= net_eligible_revenue + 0.01)
);
COMMENT ON TABLE public.monthly_revenue_pools IS 'Fonds mensuel : revenus nets admissibles, 40 % auteurs / 60 % KMG. Figé à la clôture.';

CREATE TABLE IF NOT EXISTS public.monthly_author_statements (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id              uuid NOT NULL REFERENCES public.monthly_revenue_pools(id) ON DELETE RESTRICT,
  period               date NOT NULL,
  author_profile_id    uuid NOT NULL REFERENCES public.author_profiles(id) ON DELETE RESTRICT,
  author_name          text NOT NULL,                   -- nom au moment du relevé
  eligible_pages       bigint NOT NULL DEFAULT 0 CHECK (eligible_pages >= 0),
  total_eligible_pages bigint NOT NULL DEFAULT 0 CHECK (total_eligible_pages >= 0),
  share_ratio          numeric(14,12) NOT NULL DEFAULT 0 CHECK (share_ratio >= 0 AND share_ratio <= 1),
  author_fund          numeric(14,2) NOT NULL DEFAULT 0,
  amount_earned        numeric(14,2) NOT NULL DEFAULT 0 CHECK (amount_earned >= 0),
  paid_to_date         numeric(14,2) NOT NULL DEFAULT 0,  -- instantané au moment de la clôture
  balance_after        numeric(14,2) NOT NULL DEFAULT 0,  -- instantané au moment de la clôture
  books                jsonb NOT NULL DEFAULT '[]'::jsonb, -- [{publication_id, title, pages_read, eligible_pages, amount}]
  status               text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'closed')),
  closed_at            timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pool_id, author_profile_id)
);
COMMENT ON TABLE public.monthly_author_statements IS 'Relevé mensuel de chaque auteur. Non modifiable après clôture.';
CREATE INDEX IF NOT EXISTS monthly_author_statements_author_idx ON public.monthly_author_statements (author_profile_id, period DESC);

-- Retenues ou corrections : toujours une nouvelle ligne justifiée, jamais une modification.
CREATE TABLE IF NOT EXISTS public.author_adjustments (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_profile_id  uuid NOT NULL REFERENCES public.author_profiles(id) ON DELETE RESTRICT,
  period             date CHECK (period IS NULL OR period = date_trunc('month', period)::date),
  amount             numeric(14,2) NOT NULL CHECK (amount <> 0),   -- négatif = retenue
  reason             text NOT NULL CHECK (length(btrim(reason)) BETWEEN 5 AND 2000),
  created_by         uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at         timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.author_adjustments IS 'Retenues et corrections justifiées (montant négatif = retenue). Non modifiables.';
CREATE INDEX IF NOT EXISTS author_adjustments_author_idx ON public.author_adjustments (author_profile_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.royalty_calculation_logs (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  pool_id     uuid REFERENCES public.monthly_revenue_pools(id) ON DELETE RESTRICT,
  period      date,
  action      text NOT NULL,      -- calculate, recalculate, close, adjust, invalidate_pages…
  actor_id    uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  input       jsonb NOT NULL DEFAULT '{}'::jsonb,
  output      jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.royalty_calculation_logs IS 'Journal de chaque calcul de rémunération (données d''entrée et résultat). Non modifiable.';
CREATE INDEX IF NOT EXISTS royalty_calculation_logs_period_idx ON public.royalty_calculation_logs (period, created_at);

-- Un fonds clôturé est figé ; un relevé clôturé aussi.
CREATE OR REPLACE FUNCTION public.monthly_pools_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'closed' THEN
      RAISE EXCEPTION 'Mois clôturé : le fonds ne peut pas être supprimé.' USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'closed' AND public.kmg_only_nulled(to_jsonb(OLD), to_jsonb(NEW), ARRAY['closed_by']) THEN
    RETURN NEW;
  END IF;
  IF OLD.status = 'closed' THEN
    RAISE EXCEPTION 'Mois clôturé : le fonds ne peut plus être modifié (corrigez par un ajustement).' USING ERRCODE = '42501';
  END IF;
  NEW.updated_at := now();
  IF NEW.status = 'closed' THEN NEW.closed_at := now(); NEW.closed_by := coalesce(auth.uid(), NEW.closed_by); END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS monthly_pools_guard ON public.monthly_revenue_pools;
CREATE TRIGGER monthly_pools_guard
  BEFORE UPDATE OR DELETE ON public.monthly_revenue_pools
  FOR EACH ROW EXECUTE FUNCTION public.monthly_pools_guard();

CREATE OR REPLACE FUNCTION public.monthly_statements_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'closed' THEN
      RAISE EXCEPTION 'Relevé clôturé : il ne peut pas être supprimé.' USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'closed' THEN
    RAISE EXCEPTION 'Relevé clôturé : il ne peut plus être modifié (corrigez par un ajustement).' USING ERRCODE = '42501';
  END IF;
  NEW.updated_at := now();
  IF NEW.status = 'closed' THEN NEW.closed_at := now(); END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS monthly_statements_guard ON public.monthly_author_statements;
CREATE TRIGGER monthly_statements_guard
  BEFORE UPDATE OR DELETE ON public.monthly_author_statements
  FOR EACH ROW EXECUTE FUNCTION public.monthly_statements_guard();

DROP TRIGGER IF EXISTS author_adjustments_lock ON public.author_adjustments;
CREATE TRIGGER author_adjustments_lock
  BEFORE UPDATE OR DELETE ON public.author_adjustments
  FOR EACH ROW EXECUTE FUNCTION public.kmg_forbid_change('created_by');
DROP TRIGGER IF EXISTS royalty_calculation_logs_lock ON public.royalty_calculation_logs;
CREATE TRIGGER royalty_calculation_logs_lock
  BEFORE UPDATE OR DELETE ON public.royalty_calculation_logs
  FOR EACH ROW EXECUTE FUNCTION public.kmg_forbid_change('actor_id');

-- Pages admissibles : seules l'invalidation (fraude) est permise, et seulement tant que le mois n'est pas clôturé.
CREATE OR REPLACE FUNCTION public.reading_pages_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND public.kmg_only_nulled(to_jsonb(OLD), to_jsonb(NEW),
                                                  ARRAY['user_id', 'session_id', 'event_id', 'invalidated_by']) THEN
    RETURN NEW;   -- suppression d'un compte ou d'une session : la page comptée reste
  END IF;
  IF EXISTS (SELECT 1 FROM public.monthly_revenue_pools p
             WHERE p.period = OLD.period AND p.status = 'closed') THEN
    RAISE EXCEPTION 'Mois clôturé : les pages comptées ne peuvent plus changer.' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Une page comptée ne se supprime pas : elle peut être déclarée non admissible, avec un motif.' USING ERRCODE = '42501';
  END IF;
  IF (NEW.period, NEW.user_id, NEW.publication_id, NEW.author_profile_id, NEW.page, NEW.counted_at,
      NEW.session_id, NEW.event_id)
     IS DISTINCT FROM (OLD.period, OLD.user_id, OLD.publication_id, OLD.author_profile_id, OLD.page, OLD.counted_at,
      OLD.session_id, OLD.event_id) THEN
    RAISE EXCEPTION 'Seule l''admissibilité d''une page peut être changée.' USING ERRCODE = '42501';
  END IF;
  IF NEW.is_eligible IS DISTINCT FROM OLD.is_eligible THEN
    IF NOT NEW.is_eligible AND coalesce(btrim(NEW.ineligible_reason), '') = '' THEN
      RAISE EXCEPTION 'Indiquez le motif de non-admissibilité.' USING ERRCODE = '23514';
    END IF;
    NEW.invalidated_by := auth.uid(); NEW.invalidated_at := now();
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS reading_pages_guard ON public.reading_pages;
CREATE TRIGGER reading_pages_guard
  BEFORE UPDATE OR DELETE ON public.reading_pages
  FOR EACH ROW EXECUTE FUNCTION public.reading_pages_guard();

-- -------------------------------------------------------------------------------------
-- 7. Retraits et paiements
-- -------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.withdrawal_requests (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference          text NOT NULL UNIQUE,
  author_profile_id  uuid NOT NULL REFERENCES public.author_profiles(id) ON DELETE RESTRICT,
  user_id            uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  amount             numeric(14,2) NOT NULL CHECK (amount > 0),
  currency           text NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
  method             text NOT NULL CHECK (method IN ('mpesa', 'airtel_money', 'orange_money', 'bank_transfer', 'other')),
  beneficiary_name   text NOT NULL CHECK (length(btrim(beneficiary_name)) BETWEEN 2 AND 200),
  payment_details    jsonb NOT NULL DEFAULT '{}'::jsonb,     -- numéro mobile money ou coordonnées bancaires
  status             text NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending', 'processing', 'approved', 'paid', 'rejected')),
  admin_note         text CHECK (admin_note IS NULL OR length(admin_note) <= 4000),
  reviewed_by        uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at        timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.withdrawal_requests IS 'Demandes de retrait des auteurs. Jamais au-delà du solde disponible (contrôlé par la base).';
CREATE INDEX IF NOT EXISTS withdrawal_requests_author_idx ON public.withdrawal_requests (author_profile_id, created_at DESC);
CREATE INDEX IF NOT EXISTS withdrawal_requests_status_idx ON public.withdrawal_requests (status, created_at);

CREATE TABLE IF NOT EXISTS public.author_payments (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  withdrawal_request_id  uuid NOT NULL UNIQUE REFERENCES public.withdrawal_requests(id) ON DELETE RESTRICT,
  author_profile_id      uuid NOT NULL REFERENCES public.author_profiles(id) ON DELETE RESTRICT,
  amount                 numeric(14,2) NOT NULL CHECK (amount > 0),
  currency               text NOT NULL DEFAULT 'USD',
  method                 text NOT NULL,
  transaction_reference  text NOT NULL CHECK (length(btrim(transaction_reference)) BETWEEN 3 AND 200),
  note                   text CHECK (note IS NULL OR length(note) <= 4000),
  paid_at                timestamptz NOT NULL,
  recorded_by            uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at             timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.author_payments IS 'Paiements réellement effectués, confirmés par un administrateur. Non modifiables.';
CREATE INDEX IF NOT EXISTS author_payments_author_idx ON public.author_payments (author_profile_id, paid_at DESC);

DROP TRIGGER IF EXISTS author_payments_lock ON public.author_payments;
CREATE TRIGGER author_payments_lock
  BEFORE UPDATE OR DELETE ON public.author_payments
  FOR EACH ROW EXECUTE FUNCTION public.kmg_forbid_change('recorded_by');

-- Solde d'un auteur (relevés clôturés + ajustements − retraits demandés ou payés).
CREATE OR REPLACE FUNCTION public.author_balance(_author_profile_id uuid)
RETURNS TABLE (earned numeric, adjustments numeric, paid numeric, in_progress numeric, available numeric)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE e numeric; a numeric; p numeric; r numeric;
BEGIN
  IF NOT public.kmg_is_staff()
     AND NOT EXISTS (SELECT 1 FROM public.author_profiles WHERE id = _author_profile_id AND user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501';
  END IF;
  SELECT coalesce(sum(amount_earned), 0) INTO e FROM public.monthly_author_statements
    WHERE author_profile_id = _author_profile_id AND status = 'closed';
  SELECT coalesce(sum(amount), 0) INTO a FROM public.author_adjustments WHERE author_profile_id = _author_profile_id;
  SELECT coalesce(sum(amount), 0) INTO p FROM public.author_payments WHERE author_profile_id = _author_profile_id;
  SELECT coalesce(sum(amount), 0) INTO r FROM public.withdrawal_requests
    WHERE author_profile_id = _author_profile_id AND status IN ('pending', 'processing', 'approved');
  RETURN QUERY SELECT e, a, p, r, greatest(round(e + a - p - r, 2), 0);
END;
$$;

CREATE OR REPLACE FUNCTION public.withdrawal_requests_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  staff boolean := public.kmg_is_staff();
  trusted boolean := coalesce(current_setting('kmg.trusted', true), '') = 'on';
  owner_user uuid; owner_status text; avail numeric; min_amount numeric;
BEGIN
  NEW.updated_at := now();
  IF TG_OP = 'INSERT' THEN
    SELECT user_id, status INTO owner_user, owner_status FROM public.author_profiles WHERE id = NEW.author_profile_id;
    NEW.user_id := owner_user;
    NEW.created_at := now();
    NEW.status := 'pending'; NEW.admin_note := NULL; NEW.reviewed_by := NULL; NEW.reviewed_at := NULL;
    NEW.currency := 'USD';
    IF NOT staff AND (owner_user IS DISTINCT FROM auth.uid()) THEN
      RAISE EXCEPTION 'Demande de retrait : uniquement pour votre propre compte.' USING ERRCODE = '42501';
    END IF;
    IF owner_status <> 'approved' THEN
      RAISE EXCEPTION 'Compte auteur non validé ou suspendu : retrait impossible.' USING ERRCODE = '42501';
    END IF;
    -- Verrou par auteur : deux demandes simultanées ne peuvent pas dépasser le solde.
    PERFORM pg_advisory_xact_lock(hashtextextended('withdrawal:' || NEW.author_profile_id::text, 0));
    SELECT b.available INTO avail FROM public.author_balance(NEW.author_profile_id) b;
    min_amount := public.kmg_setting_num('withdrawal_min_amount', 10);
    IF NEW.amount < min_amount THEN
      RAISE EXCEPTION 'Montant minimum de retrait : % USD.', min_amount USING ERRCODE = '23514';
    END IF;
    IF NEW.amount > avail THEN
      RAISE EXCEPTION 'Montant supérieur au solde disponible (% USD).', avail USING ERRCODE = '23514';
    END IF;
    NEW.reference := public.kmg_next_reference('withdrawal');
    RETURN NEW;
  END IF;

  -- UPDATE : réservé à l'administration, montant et bénéficiaire figés.
  IF NOT staff THEN
    RAISE EXCEPTION 'Seule l''administration traite les demandes de retrait.' USING ERRCODE = '42501';
  END IF;
  IF (NEW.amount, NEW.author_profile_id, NEW.user_id, NEW.reference, NEW.method, NEW.beneficiary_name,
      NEW.payment_details, NEW.currency, NEW.created_at)
     IS DISTINCT FROM (OLD.amount, OLD.author_profile_id, OLD.user_id, OLD.reference, OLD.method,
                       OLD.beneficiary_name, OLD.payment_details, OLD.currency, OLD.created_at)
     AND NOT (OLD.user_id IS NOT NULL AND NEW.user_id IS NULL) THEN
    RAISE EXCEPTION 'Le montant et les coordonnées d''une demande ne peuvent pas être modifiés.' USING ERRCODE = '42501';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
         (OLD.status = 'pending'    AND NEW.status IN ('processing', 'approved', 'rejected'))
      OR (OLD.status = 'processing' AND NEW.status IN ('approved', 'rejected'))
      OR (OLD.status = 'approved'   AND NEW.status IN ('paid', 'rejected'))
    ) THEN
      RAISE EXCEPTION 'Changement de statut impossible : % → %', OLD.status, NEW.status USING ERRCODE = '22023';
    END IF;
    IF auth.uid() IS NOT NULL AND auth.uid() = OLD.user_id THEN
      RAISE EXCEPTION 'Un administrateur ne traite pas sa propre demande de retrait.' USING ERRCODE = '42501';
    END IF;
    IF NEW.status = 'paid' AND NOT EXISTS (SELECT 1 FROM public.author_payments WHERE withdrawal_request_id = OLD.id) THEN
      RAISE EXCEPTION 'Enregistrez d''abord le paiement effectué (référence de transaction).' USING ERRCODE = '23514';
    END IF;
    IF NEW.status = 'rejected' AND coalesce(btrim(NEW.admin_note), '') = '' THEN
      RAISE EXCEPTION 'Indiquez le motif du rejet.' USING ERRCODE = '23514';
    END IF;
    NEW.reviewed_by := coalesce(auth.uid(), NEW.reviewed_by);
    NEW.reviewed_at := now();
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS withdrawal_requests_guard ON public.withdrawal_requests;
CREATE TRIGGER withdrawal_requests_guard
  BEFORE INSERT OR UPDATE ON public.withdrawal_requests
  FOR EACH ROW EXECUTE FUNCTION public.withdrawal_requests_guard();
DROP TRIGGER IF EXISTS withdrawal_requests_nodelete ON public.withdrawal_requests;
CREATE TRIGGER withdrawal_requests_nodelete
  BEFORE DELETE ON public.withdrawal_requests
  FOR EACH ROW EXECUTE FUNCTION public.kmg_forbid_change();

-- Un paiement ne s'enregistre que pour une demande approuvée, du même montant, par l'administration.
CREATE OR REPLACE FUNCTION public.author_payments_check()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE w record;
BEGIN
  IF NOT public.kmg_is_staff() THEN
    RAISE EXCEPTION 'Seule l''administration enregistre un paiement.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO w FROM public.withdrawal_requests WHERE id = NEW.withdrawal_request_id FOR UPDATE;
  IF w.status <> 'approved' THEN
    RAISE EXCEPTION 'La demande doit être approuvée avant l''enregistrement du paiement.' USING ERRCODE = '23514';
  END IF;
  IF auth.uid() IS NOT NULL AND auth.uid() = w.user_id THEN
    RAISE EXCEPTION 'Un administrateur n''enregistre pas son propre paiement.' USING ERRCODE = '42501';
  END IF;
  NEW.author_profile_id := w.author_profile_id;
  NEW.amount := w.amount;
  NEW.currency := w.currency;
  NEW.recorded_by := coalesce(auth.uid(), NEW.recorded_by);
  NEW.created_at := now();
  IF NEW.paid_at > now() + interval '1 hour' THEN
    RAISE EXCEPTION 'La date de paiement ne peut pas être dans le futur.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS author_payments_check ON public.author_payments;
CREATE TRIGGER author_payments_check
  BEFORE INSERT ON public.author_payments
  FOR EACH ROW EXECUTE FUNCTION public.author_payments_check();

-- -------------------------------------------------------------------------------------
-- 8. Sécurité d'accès (RLS) des tables financières et de lecture
-- -------------------------------------------------------------------------------------
ALTER TABLE public.reading_sessions          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reading_events            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reading_pages             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_revenue_pools     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_author_statements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.author_adjustments        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.royalty_calculation_logs  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.withdrawal_requests       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.author_payments           ENABLE ROW LEVEL SECURITY;

-- Lecture : administrateurs uniquement (les auteurs passent par des fonctions qui agrègent).
DROP POLICY IF EXISTS "Admins : sessions de lecture" ON public.reading_sessions;
CREATE POLICY "Admins : sessions de lecture" ON public.reading_sessions FOR SELECT TO authenticated USING (public.kmg_is_staff());
DROP POLICY IF EXISTS "Admins : signaux de lecture" ON public.reading_events;
CREATE POLICY "Admins : signaux de lecture" ON public.reading_events FOR SELECT TO authenticated USING (public.kmg_is_staff());
DROP POLICY IF EXISTS "Admins : pages lues" ON public.reading_pages;
CREATE POLICY "Admins : pages lues" ON public.reading_pages FOR SELECT TO authenticated USING (public.kmg_is_staff());
DROP POLICY IF EXISTS "Admins : fonds mensuels" ON public.monthly_revenue_pools;
CREATE POLICY "Admins : fonds mensuels" ON public.monthly_revenue_pools FOR SELECT TO authenticated USING (public.kmg_is_staff());
DROP POLICY IF EXISTS "Admins : journal des calculs" ON public.royalty_calculation_logs;
CREATE POLICY "Admins : journal des calculs" ON public.royalty_calculation_logs FOR SELECT TO authenticated USING (public.kmg_is_staff());

-- Auteurs : leurs relevés clôturés, leurs ajustements, leurs retraits, leurs paiements.
DROP POLICY IF EXISTS "Auteur : ses relevés" ON public.monthly_author_statements;
CREATE POLICY "Auteur : ses relevés" ON public.monthly_author_statements FOR SELECT TO authenticated
  USING (public.kmg_is_staff() OR (status = 'closed' AND author_profile_id = public.my_author_profile_id()));
DROP POLICY IF EXISTS "Auteur : ses ajustements" ON public.author_adjustments;
CREATE POLICY "Auteur : ses ajustements" ON public.author_adjustments FOR SELECT TO authenticated
  USING (public.kmg_is_staff() OR author_profile_id = public.my_author_profile_id());
DROP POLICY IF EXISTS "Auteur : ses retraits" ON public.withdrawal_requests;
CREATE POLICY "Auteur : ses retraits" ON public.withdrawal_requests FOR SELECT TO authenticated
  USING (public.kmg_is_staff() OR author_profile_id = public.my_author_profile_id());
DROP POLICY IF EXISTS "Auteur : demander un retrait" ON public.withdrawal_requests;
CREATE POLICY "Auteur : demander un retrait" ON public.withdrawal_requests FOR INSERT TO authenticated
  WITH CHECK (author_profile_id = public.my_author_profile_id());
DROP POLICY IF EXISTS "Admins : traiter les retraits" ON public.withdrawal_requests;
CREATE POLICY "Admins : traiter les retraits" ON public.withdrawal_requests FOR UPDATE TO authenticated
  USING (public.kmg_is_staff()) WITH CHECK (public.kmg_is_staff());
DROP POLICY IF EXISTS "Auteur : ses paiements" ON public.author_payments;
CREATE POLICY "Auteur : ses paiements" ON public.author_payments FOR SELECT TO authenticated
  USING (public.kmg_is_staff() OR author_profile_id = public.my_author_profile_id());
-- Pas de politique d'écriture sur reading_*, fonds, relevés, ajustements, journaux, paiements :
-- seules les fonctions serveur (étapes 3 à 5) y écrivent.

-- Droits SQL : rien pour les visiteurs anonymes, lecture seule pour les tables écrites par le serveur.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['author_profiles', 'author_contract_acceptances', 'author_submissions',
    'author_submission_events', 'reading_sessions', 'reading_events', 'reading_pages', 'monthly_revenue_pools',
    'monthly_author_statements', 'author_adjustments', 'royalty_calculation_logs', 'withdrawal_requests',
    'author_payments']
  LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['author_contract_acceptances', 'author_submission_events', 'reading_sessions',
    'reading_events', 'reading_pages', 'monthly_revenue_pools', 'monthly_author_statements',
    'author_adjustments', 'royalty_calculation_logs', 'author_payments']
  LOOP
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.%I FROM authenticated', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
  END LOOP;
  REVOKE DELETE, TRUNCATE ON public.author_profiles FROM authenticated;
  REVOKE DELETE, TRUNCATE ON public.withdrawal_requests FROM authenticated;
  REVOKE TRUNCATE ON public.author_submissions FROM authenticated;
  GRANT SELECT, INSERT, UPDATE ON public.author_profiles TO authenticated;
  GRANT SELECT, INSERT, UPDATE ON public.withdrawal_requests TO authenticated;
  GRANT SELECT, INSERT, UPDATE, DELETE ON public.author_submissions TO authenticated;
  REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.author_contracts FROM anon;
  GRANT SELECT ON public.author_contracts TO anon;
  GRANT SELECT, INSERT, UPDATE, DELETE ON public.author_contracts TO authenticated;
END $$;
REVOKE ALL ON SEQUENCE public.author_submission_ref_seq, public.withdrawal_ref_seq FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.kmg_next_reference(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.kmg_next_reference(text) TO authenticated, service_role;

-- Fonctions : pas d'exécution anonyme pour celles qui touchent aux comptes.
REVOKE EXECUTE ON FUNCTION public.author_balance(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.author_balance(uuid) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.my_author_profile_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_author_profile_id() TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.is_approved_author(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_approved_author(uuid) TO authenticated, service_role;
-- Réglages « auteurs » : lisibles par les comptes connectés (ils ne contiennent aucun secret).
REVOKE EXECUTE ON FUNCTION public.kmg_setting_num(text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.kmg_setting_num(text, numeric) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.kmg_setting_text(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.kmg_setting_text(text, text) TO authenticated, service_role;

-- -------------------------------------------------------------------------------------
-- 9. Réglages du programme auteurs (modifiables dans l'administration)
-- -------------------------------------------------------------------------------------
INSERT INTO public.site_settings (key, value, label, category) VALUES
  ('royalty_author_share',            '0.40', 'Part des revenus nets admissibles reversée aux auteurs (0.40 = 40 %)', 'auteurs'),
  ('reading_min_visible_seconds',     '20',   'Durée minimale d''affichage d''une page pour qu''elle compte (secondes)', 'auteurs'),
  ('reading_activity_window_seconds', '90',   'Activité de lecture exigée dans les N dernières secondes', 'auteurs'),
  ('reading_max_pages_per_hour',      '120',  'Nombre maximal de pages comptées par lecteur et par heure', 'auteurs'),
  ('reading_count_premium_only',      'true', 'Ne compter que les lectures des abonnés Premium actifs', 'auteurs'),
  ('fee_rate_google_play',            '0.15', 'Commission Google Play déduite (0.15 = 15 %)', 'auteurs'),
  ('fee_rate_app_store',              '0.15', 'Commission Apple App Store déduite (0.15 = 15 %)', 'auteurs'),
  ('fee_rate_opt_gateway',            '0',    'Commission OPT Gateway déduite (taux à confirmer)', 'auteurs'),
  ('withdrawal_min_amount',           '10',   'Montant minimum d''un retrait (USD)', 'auteurs'),
  ('withdrawal_payout_days',          '30',   'Délai maximal de paiement d''un retrait approuvé (jours)', 'auteurs'),
  ('author_program_open',             'false','Espace Auteur ouvert aux nouvelles demandes', 'auteurs')
ON CONFLICT (key) DO NOTHING;

-- Réglages utiles à l'Espace Auteur (lecture publique d'un sous-ensemble, sans toucher
-- à la politique existante de site_settings).
CREATE OR REPLACE FUNCTION public.author_program_settings()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
  FROM public.site_settings
  WHERE key IN ('royalty_author_share', 'reading_min_visible_seconds', 'reading_activity_window_seconds',
                'withdrawal_min_amount', 'withdrawal_payout_days', 'author_program_open');
$$;
GRANT EXECUTE ON FUNCTION public.author_program_settings() TO anon, authenticated, service_role;

-- -------------------------------------------------------------------------------------
-- 10. Stockage privé des manuscrits et couvertures soumis
--     Chemin : <id de l'utilisateur>/<id de la soumission>/<fichier>
-- -------------------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('author-submissions', 'author-submissions', false, 52428800,
        ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Auteurs : déposer leurs fichiers" ON storage.objects;
CREATE POLICY "Auteurs : déposer leurs fichiers" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'author-submissions'
              AND (storage.foldername(name))[1] = auth.uid()::text
              AND public.is_approved_author(auth.uid()));
DROP POLICY IF EXISTS "Auteurs : remplacer leurs fichiers" ON storage.objects;
CREATE POLICY "Auteurs : remplacer leurs fichiers" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'author-submissions' AND (storage.foldername(name))[1] = auth.uid()::text
         AND public.is_approved_author(auth.uid()))
  WITH CHECK (bucket_id = 'author-submissions' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS "Auteurs et admins : lire les fichiers soumis" ON storage.objects;
CREATE POLICY "Auteurs et admins : lire les fichiers soumis" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'author-submissions'
         AND ((storage.foldername(name))[1] = auth.uid()::text
              OR public.has_role(auth.uid(), 'admin'::public.app_role)));
DROP POLICY IF EXISTS "Auteurs : retirer un fichier de brouillon" ON storage.objects;
CREATE POLICY "Auteurs : retirer un fichier de brouillon" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'author-submissions' AND (storage.foldername(name))[1] = auth.uid()::text
         AND public.is_approved_author(auth.uid()));

-- -------------------------------------------------------------------------------------
-- 11. Contrat de distribution — version 1 (PROJET, non actif)
--     Il reste en « draft » : l'administration l'active après relecture par un juriste.
-- -------------------------------------------------------------------------------------
INSERT INTO public.author_contracts (version, title, exclusivity_months, author_share_rate, status, body)
VALUES ('1.0', 'Contrat de licence exclusive de distribution numérique — KMG Bibliothèque', 24, 0.40, 'draft',
$contrat$
CONTRAT DE LICENCE EXCLUSIVE DE DISTRIBUTION NUMÉRIQUE
Version 1.0 — PROJET À FAIRE VALIDER PAR UN CONSEIL JURIDIQUE AVANT MISE EN SERVICE

Entre KMG Bibliothèque (ci-après « KMG »), éditrice de la plateforme www.kmgbibliotheque.com et de ses applications mobiles,
et l'auteur identifié dans son Espace Auteur (ci-après « l'Auteur »), pour l'ouvrage désigné lors de la soumission (ci-après « l'Ouvrage »).

Article 1 — Objet
L'Auteur concède à KMG une licence exclusive de distribution numérique de l'Ouvrage, aux conditions ci-dessous. Le présent contrat n'emporte AUCUNE cession de propriété : l'Auteur conserve sa qualité d'auteur et la titularité de l'ensemble de ses droits d'auteur, y compris son droit moral.

Article 2 — Étendue de la licence
KMG est autorisée, pendant la durée du contrat et dans le monde entier, à : reproduire l'Ouvrage sous forme numérique ; le mettre à disposition des lecteurs sur le site et les applications KMG, en lecture en ligne ou hors ligne protégée, gratuitement ou dans le cadre d'un abonnement ; utiliser le titre, la couverture, le nom, la photo et la biographie de l'Auteur ainsi que des extraits de l'Ouvrage pour sa présentation et sa promotion. KMG peut adapter le format technique du fichier sans modifier le contenu de l'Ouvrage.

Article 3 — Exclusivité
Pendant la période d'exclusivité, l'Auteur s'engage à ne pas distribuer lui-même, ni autoriser un tiers à distribuer, la version numérique de l'Ouvrage sur une autre plateforme (librairie numérique, bibliothèque en ligne, service d'abonnement ou de téléchargement). Restent libres : l'édition imprimée, la diffusion de courts extraits à des fins de promotion, et l'usage académique personnel de l'Auteur.

Article 4 — Durée
Le contrat prend effet à la publication de l'Ouvrage sur KMG pour une durée de 24 mois. Il se renouvelle ensuite par périodes de 12 mois, sauf dénonciation par l'une des parties au moins 3 mois avant l'échéance.

Article 5 — Rémunération
5.1. Chaque mois, KMG réserve aux auteurs 40 % des revenus nets admissibles de la plateforme. KMG conserve 60 %.
5.2. Revenus nets admissibles : sommes effectivement encaissées au titre des abonnements pendant le mois, déduction faite des commissions des canaux de paiement (Google Play, Apple App Store, opérateurs de paiement), des taxes applicables et des remboursements.
5.3. Ce fonds est réparti entre les auteurs au prorata du nombre de pages admissibles lues dans leurs ouvrages : rémunération de l'Auteur = fonds des auteurs × (pages admissibles de ses ouvrages / total des pages admissibles lues sur la plateforme).
5.4. Une page est admissible lorsqu'elle a été réellement consultée par un lecteur, selon les critères techniques publiés dans l'Espace Auteur (durée minimale d'affichage, activité de lecture). Une même page n'est comptée qu'une fois par lecteur, par ouvrage et par mois. Les lectures artificielles, frauduleuses, répétitives ou effectuées par l'Auteur lui-même sont exclues.
5.5. Aucune rémunération n'est garantie : elle dépend des abonnements encaissés et des lectures réelles.

Article 6 — Relevés et paiements
6.1. Un relevé mensuel, consultable et téléchargeable dans l'Espace Auteur, détaille pour chaque ouvrage les pages admissibles lues, le fonds des auteurs, le pourcentage attribué, le montant gagné, les sommes déjà versées et le solde.
6.2. Un relevé clôturé n'est plus modifié ; toute correction fait l'objet d'un ajustement motivé et visible.
6.3. L'Auteur peut demander le retrait de son solde disponible à partir de 10 USD, par mobile money ou virement bancaire. KMG procède au paiement dans un délai maximal de 30 jours après approbation de la demande. Les frais de transfert éventuels sont indiqués à l'Auteur.
6.4. L'Auteur dispose de 90 jours après la publication d'un relevé pour formuler une réclamation motivée.

Article 7 — Garanties de l'Auteur
L'Auteur garantit être le titulaire des droits sur l'Ouvrage, que celui-ci est original, et qu'il ne porte atteinte ni aux droits de tiers (plagiat, contrefaçon, vie privée, image) ni à la loi. Il garantit KMG contre toute réclamation à ce titre.

Article 8 — Validation et retrait de l'Ouvrage
KMG examine chaque Ouvrage avant publication et peut le refuser ou demander des corrections. KMG peut suspendre ou retirer un Ouvrage en cas de contenu illicite, de réclamation sérieuse d'un tiers ou de fraude aux lectures.

Article 9 — Résiliation et fin de l'exclusivité
9.1. Chaque partie peut résilier le contrat à l'échéance selon l'article 4.
9.2. En cas de manquement grave de l'autre partie non réparé dans les 30 jours d'une mise en demeure, la partie lésée peut résilier le contrat de plein droit.
9.3. À la fin du contrat, l'exclusivité cesse, l'Ouvrage est retiré du catalogue dans un délai de 30 jours et l'Auteur recouvre la libre disposition de sa version numérique. Les sommes acquises jusqu'à la date de fin restent dues et sont versées selon l'article 6.

Article 10 — Données personnelles
KMG traite les données de l'Auteur (identité, coordonnées de paiement, statistiques) uniquement pour l'exécution du contrat, conformément à sa politique de confidentialité.

Article 11 — Droit applicable et litiges
Le contrat est régi par le droit de la République démocratique du Congo. Les parties rechercheront une solution amiable avant toute action devant les juridictions compétentes.

Article 12 — Acceptation électronique
L'acceptation du présent contrat dans l'Espace Auteur vaut signature. KMG conserve la date, l'heure, la version et l'empreinte du texte accepté.
$contrat$)
ON CONFLICT (version) DO NOTHING;
