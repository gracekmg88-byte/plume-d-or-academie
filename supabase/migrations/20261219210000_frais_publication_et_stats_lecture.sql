-- 1) FRAIS DE PUBLICATION (Espace Auteur)
--    Avant la mise en ligne, l'administration fixe un montant selon le volume de l'ouvrage et envoie à
--    l'auteur un message avec les coordonnées de paiement. Tant que le paiement n'est pas confirmé
--    (ou l'ouvrage dispensé, avec un motif), la base REFUSE la publication.
-- 2) STATISTIQUES DE LECTURE de l'administration, calculées par la base, sans les visites des admins.

-- ─── Tarif (0 = pas de montant proposé : l'administration le saisit elle-même) ───────────────────
INSERT INTO public.site_settings (key, value, label, category) VALUES
  ('publication_fee_per_page', '0', 'Frais de publication : prix par page en USD (0 = montant saisi à la main)', 'auteurs'),
  ('publication_fee_min',      '0', 'Frais de publication : montant minimum en USD', 'auteurs')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.author_publication_fees (
  submission_id      uuid PRIMARY KEY REFERENCES public.author_submissions(id) ON DELETE CASCADE,
  status             text NOT NULL CHECK (status IN ('requested', 'paid', 'waived')),
  amount             numeric(10,2) NOT NULL CHECK (amount >= 0 AND amount <= 10000),
  currency           text NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
  message            text CHECK (message IS NULL OR length(message) <= 5000),
  requested_at       timestamptz,
  requested_by       uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  email_sent_at      timestamptz,
  settled_at         timestamptz,
  settled_by         uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  payment_method     text CHECK (payment_method IS NULL OR length(payment_method) <= 40),
  payment_reference  text CHECK (payment_reference IS NULL OR length(payment_reference) <= 200),
  note               text CHECK (note IS NULL OR length(note) <= 1000),
  CHECK (status <> 'requested' OR (amount > 0 AND requested_at IS NOT NULL)),
  CHECK (status <> 'paid' OR (amount > 0 AND settled_at IS NOT NULL AND payment_method IS NOT NULL))
);
COMMENT ON TABLE public.author_publication_fees IS
  'Frais de publication d''un ouvrage : demandés, payés ou offerts. Écriture par les fonctions admin uniquement.';
ALTER TABLE public.author_publication_fees ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.author_publication_fees FROM anon, authenticated;
GRANT SELECT ON public.author_publication_fees TO authenticated;
GRANT ALL ON public.author_publication_fees TO service_role;
DROP POLICY IF EXISTS "Frais : auteur concerné ou administration" ON public.author_publication_fees;
CREATE POLICY "Frais : auteur concerné ou administration" ON public.author_publication_fees
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role) OR EXISTS (
    SELECT 1 FROM public.author_submissions s WHERE s.id = submission_id AND s.user_id = auth.uid()));

-- ─── Pas de publication sans paiement (un ouvrage déjà publié une fois peut être remis en ligne) ──
CREATE OR REPLACE FUNCTION public.author_publication_fee_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.published_at IS NULL AND NOT EXISTS (
       SELECT 1 FROM public.author_publication_fees f
       WHERE f.submission_id = NEW.id AND f.status IN ('paid', 'waived')) THEN
    RAISE EXCEPTION 'Publication impossible : les frais de publication ne sont pas encore payés.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.author_publication_fee_guard() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS author_publication_fee_guard ON public.author_submissions;
CREATE TRIGGER author_publication_fee_guard
  BEFORE UPDATE OF status ON public.author_submissions
  FOR EACH ROW WHEN (NEW.status = 'published' AND OLD.status IS DISTINCT FROM 'published')
  EXECUTE FUNCTION public.author_publication_fee_guard();

-- ─── Une demande de paiement approuve l'ouvrage : un seul message part, celui des frais ──────────
DROP TRIGGER IF EXISTS author_submission_decision_email ON public.author_submissions;
CREATE TRIGGER author_submission_decision_email
  AFTER UPDATE OF status ON public.author_submissions
  FOR EACH ROW
  WHEN (NEW.status IS DISTINCT FROM OLD.status
        AND NEW.status IN ('under_review', 'changes_requested', 'approved', 'published', 'rejected')
        AND coalesce(current_setting('kmg.fee_request', true), '') <> 'on')
  EXECUTE FUNCTION public.author_submission_decision_email();
DROP TRIGGER IF EXISTS author_submissions_notify ON public.author_submissions;
CREATE TRIGGER author_submissions_notify
  AFTER UPDATE OF status ON public.author_submissions
  FOR EACH ROW
  WHEN (coalesce(current_setting('kmg.fee_request', true), '') <> 'on')
  EXECUTE FUNCTION public.author_submissions_notify();

-- ─── Demander le paiement (ou renvoyer la demande) ───────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_request_publication_fee(_submission_id uuid, _amount numeric, _message text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  sub public.author_submissions%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Réservé aux administrateurs' USING ERRCODE = '42501';
  END IF;
  IF _amount IS NULL OR _amount <= 0 OR _amount > 10000 THEN
    RAISE EXCEPTION 'Indiquez un montant valable (en USD).' USING ERRCODE = '23514';
  END IF;
  IF coalesce(length(btrim(_message)), 0) NOT BETWEEN 20 AND 5000 THEN
    RAISE EXCEPTION 'Le message à l''auteur est vide ou trop long.' USING ERRCODE = '23514';
  END IF;
  SELECT * INTO sub FROM public.author_submissions WHERE id = _submission_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ouvrage introuvable.' USING ERRCODE = 'P0002'; END IF;
  IF sub.user_id = auth.uid() THEN
    RAISE EXCEPTION 'Un autre administrateur doit traiter votre propre ouvrage.' USING ERRCODE = '42501';
  END IF;
  IF sub.status NOT IN ('submitted', 'under_review', 'approved') THEN
    RAISE EXCEPTION 'Le paiement ne peut pas être demandé à cette étape.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.author_publication_fees WHERE submission_id = sub.id AND status IN ('paid', 'waived')) THEN
    RAISE EXCEPTION 'Les frais de cet ouvrage sont déjà réglés.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.author_publication_fees (submission_id, status, amount, message, requested_at, requested_by)
  VALUES (sub.id, 'requested', round(_amount, 2), btrim(_message), now(), auth.uid())
  ON CONFLICT (submission_id) DO UPDATE SET
    amount = EXCLUDED.amount, message = EXCLUDED.message, requested_at = EXCLUDED.requested_at,
    requested_by = EXCLUDED.requested_by, email_sent_at = NULL;

  PERFORM set_config('kmg.fee_request', 'on', true);
  IF sub.status = 'submitted' THEN
    UPDATE public.author_submissions SET status = 'under_review' WHERE id = sub.id;
  END IF;
  IF sub.status <> 'approved' THEN
    UPDATE public.author_submissions SET status = 'approved' WHERE id = sub.id;
  END IF;
  PERFORM set_config('kmg.fee_request', '', true);

  INSERT INTO public.audit_log (user_id, action, table_name, record_id, new_value)
  VALUES (auth.uid(), 'publication_fee_requested', 'author_publication_fees', sub.id::text,
          jsonb_build_object('amount', round(_amount, 2))::text);
  IF sub.user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, type, reference_id)
    VALUES (sub.user_id, '✅ Ouvrage approuvé : frais de publication',
      '« ' || sub.title || ' » (' || sub.reference || ') est approuvé. Il sera mis en ligne après le paiement des frais de publication : les instructions sont dans votre e-mail.',
      'author', sub.id);
    BEGIN
      PERFORM private.call_edge_function('author-submission-receipt', jsonb_build_object(
        'kind', 'payment_request', 'submission_id', sub.id, 'key', 'fee:' || sub.id || ':' || txid_current()));
    EXCEPTION WHEN others THEN
      RAISE WARNING 'admin_request_publication_fee : appel e-mail impossible (%)', SQLERRM;
    END;
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_request_publication_fee(uuid, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_request_publication_fee(uuid, numeric, text) TO authenticated;

-- ─── Paiement reçu, ou ouvrage dispensé de frais ─────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_settle_publication_fee(
  _submission_id uuid, _status text, _method text DEFAULT NULL, _reference text DEFAULT NULL, _note text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  sub public.author_submissions%ROWTYPE;
  fee public.author_publication_fees%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Réservé aux administrateurs' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO sub FROM public.author_submissions WHERE id = _submission_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ouvrage introuvable.' USING ERRCODE = 'P0002'; END IF;
  IF sub.user_id = auth.uid() THEN
    RAISE EXCEPTION 'Un autre administrateur doit traiter votre propre ouvrage.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO fee FROM public.author_publication_fees WHERE submission_id = sub.id FOR UPDATE;
  IF fee.status IN ('paid', 'waived') THEN
    RAISE EXCEPTION 'Les frais de cet ouvrage sont déjà réglés.' USING ERRCODE = '22023';
  END IF;

  IF _status = 'paid' THEN
    IF fee.submission_id IS NULL THEN
      RAISE EXCEPTION 'Demandez d''abord le paiement à l''auteur.' USING ERRCODE = '22023';
    END IF;
    IF coalesce(btrim(_method), '') = '' THEN
      RAISE EXCEPTION 'Indiquez le moyen de paiement.' USING ERRCODE = '23514';
    END IF;
    IF _method <> 'cash' AND coalesce(btrim(_reference), '') = '' THEN
      RAISE EXCEPTION 'Indiquez la référence de la transaction.' USING ERRCODE = '23514';
    END IF;
    UPDATE public.author_publication_fees SET status = 'paid', settled_at = now(), settled_by = auth.uid(),
      payment_method = btrim(_method), payment_reference = nullif(btrim(_reference), ''), note = nullif(btrim(_note), '')
    WHERE submission_id = sub.id;
    IF sub.user_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, title, message, type, reference_id)
      VALUES (sub.user_id, '💳 Paiement reçu',
        'Nous avons bien reçu les frais de publication de « ' || sub.title || ' » (' || sub.reference || '). Merci !', 'author', sub.id);
    END IF;
  ELSIF _status = 'waived' THEN
    IF coalesce(length(btrim(_note)), 0) < 5 THEN
      RAISE EXCEPTION 'Indiquez pourquoi les frais sont offerts (5 caractères au moins).' USING ERRCODE = '23514';
    END IF;
    INSERT INTO public.author_publication_fees (submission_id, status, amount, settled_at, settled_by, note)
    VALUES (sub.id, 'waived', 0, now(), auth.uid(), btrim(_note))
    ON CONFLICT (submission_id) DO UPDATE SET status = 'waived', amount = 0,
      settled_at = now(), settled_by = auth.uid(), note = EXCLUDED.note;
  ELSE
    RAISE EXCEPTION 'Statut de paiement inconnu.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.audit_log (user_id, action, table_name, record_id, new_value)
  VALUES (auth.uid(), 'publication_fee_' || _status, 'author_publication_fees', sub.id::text,
          jsonb_build_object('method', _method, 'reference', _reference, 'note', _note)::text);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_settle_publication_fee(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_settle_publication_fee(uuid, text, text, text, text) TO authenticated;

-- ─── Statistiques de lecture ─────────────────────────────────────────────────────────────────────
-- Une « ouverture » = un lecteur connecté ouvre la page d'un ouvrage. Une « lecture » = il y reste 30 s
-- ou plus (anciennes lignes sans durée : il a tourné au moins une page). Une session compte 3 h au maximum.
-- _days NULL = depuis le début (courbe par mois) ; sinon 7 à 90 jours (courbe par jour).
CREATE OR REPLACE FUNCTION public.admin_reading_stats(_days integer DEFAULT 30, _authors_only boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  tz constant text := 'Africa/Lubumbashi';
  today date := (now() AT TIME ZONE tz)::date;
  first_day date;
  result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Réservé aux administrateurs' USING ERRCODE = '42501';
  END IF;
  IF _days IS NOT NULL THEN
    _days := least(greatest(_days, 7), 90);
    first_day := today - (_days - 1);
  END IF;

  WITH base AS (
    SELECT h.user_id, h.publication_id, (h.started_at AT TIME ZONE tz)::date AS day,
           least(greatest(h.reading_duration_seconds, 0), 10800) AS secs,
           (h.reading_duration_seconds >= 30
            OR (h.reading_duration_seconds = 0 AND coalesce(h.last_page_read, 0) >= 2)) AS is_read,
           p.title, p.author, p.category::text AS category
    FROM public.reading_history h
    JOIN public.publications p ON p.id = h.publication_id
    WHERE (NOT _authors_only OR p.royalty_eligible)
      AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = h.user_id AND r.role = 'admin'::public.app_role)
  ),
  cur AS (SELECT * FROM base WHERE first_day IS NULL OR day >= first_day),
  prev AS (SELECT * FROM base WHERE first_day IS NOT NULL AND day >= first_day - _days AND day < first_day),
  buckets AS (
    SELECT d::date AS b FROM generate_series(
      CASE WHEN first_day IS NULL THEN date_trunc('month', coalesce((SELECT min(day) FROM cur), today)::timestamp) ELSE first_day::timestamp END,
      today::timestamp,
      CASE WHEN first_day IS NULL THEN interval '1 month' ELSE interval '1 day' END) d
  ),
  series AS (
    SELECT bk.b, count(c.day) AS opens, count(c.day) FILTER (WHERE c.is_read) AS reads
    FROM buckets bk
    LEFT JOIN cur c ON bk.b = CASE WHEN first_day IS NULL THEN date_trunc('month', c.day::timestamp)::date ELSE c.day END
    GROUP BY bk.b
  )
  SELECT jsonb_build_object(
    'bucket', CASE WHEN first_day IS NULL THEN 'month' ELSE 'day' END,
    'totals', (SELECT jsonb_build_object('opens', count(*), 'reads', count(*) FILTER (WHERE is_read),
                 'readers', count(DISTINCT user_id), 'books', count(DISTINCT publication_id), 'seconds', coalesce(sum(secs), 0)) FROM cur),
    'previous', CASE WHEN first_day IS NULL THEN NULL ELSE
                (SELECT jsonb_build_object('opens', count(*), 'reads', count(*) FILTER (WHERE is_read),
                 'readers', count(DISTINCT user_id), 'books', count(DISTINCT publication_id), 'seconds', coalesce(sum(secs), 0)) FROM prev) END,
    'series', (SELECT coalesce(jsonb_agg(jsonb_build_object('day', b, 'opens', opens, 'reads', reads) ORDER BY b), '[]'::jsonb) FROM series),
    'categories', (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.opens DESC), '[]'::jsonb) FROM (
                 SELECT category, count(*) AS opens, count(*) FILTER (WHERE is_read) AS reads FROM cur GROUP BY 1) x),
    'top', (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.reads DESC, x.opens DESC, x.title), '[]'::jsonb) FROM (
                 SELECT publication_id, title, author, count(*) AS opens, count(*) FILTER (WHERE is_read) AS reads,
                        count(DISTINCT user_id) AS readers, sum(secs) AS seconds
                 FROM cur GROUP BY 1, 2, 3 ORDER BY reads DESC, opens DESC, title LIMIT 10) x)
  ) INTO result;
  RETURN result;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_reading_stats(integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reading_stats(integer, boolean) TO authenticated;
