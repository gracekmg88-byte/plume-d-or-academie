-- =====================================================================================
-- ESPACE AUTEUR — ÉTAPE 5 : demandes de retrait et paiements des auteurs
-- =====================================================================================
-- Rappel des garde-fous posés à l'étape 1 (table withdrawal_requests) :
--   • l'auteur ne demande que pour son compte validé, au moins withdrawal_min_amount USD,
--     jamais au-delà du solde disponible (contrôle serveur avec verrou par auteur) ;
--   • statuts : pending → processing → approved → paid, ou rejected (motif obligatoire) ;
--   • « paid » seulement si un paiement réel a été enregistré ; montant et coordonnées figés.
--
-- Ajouts :
--   • admin_record_author_payment() : seul chemin pour enregistrer un paiement EFFECTUÉ
--     (moyen, référence de transaction, date, observation), puis passer la demande à « Payé ».
--     Aucun paiement automatique : c'est la confirmation de l'administrateur.
--   • admin_withdrawals() : demandes avec l'auteur, ses coordonnées et son solde.
--   • Notifications : aux administrateurs pour chaque demande, à l'auteur à chaque changement.
-- =====================================================================================

CREATE OR REPLACE FUNCTION public.admin_record_author_payment(
  _withdrawal_id uuid, _method text, _transaction_reference text, _paid_at timestamptz DEFAULT now(), _note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  w record;
  pay_id uuid;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Réservé aux administrateurs' USING ERRCODE = '42501';
  END IF;
  IF coalesce(length(btrim(_transaction_reference)), 0) < 3 THEN
    RAISE EXCEPTION 'Indiquez la référence de la transaction.' USING ERRCODE = '23514';
  END IF;
  IF coalesce(btrim(_method), '') = '' THEN
    RAISE EXCEPTION 'Indiquez le moyen de paiement utilisé.' USING ERRCODE = '23514';
  END IF;
  SELECT * INTO w FROM public.withdrawal_requests WHERE id = _withdrawal_id FOR UPDATE;
  IF w IS NULL THEN RAISE EXCEPTION 'Demande introuvable' USING ERRCODE = '22023'; END IF;

  PERFORM set_config('kmg.trusted', 'on', true);
  INSERT INTO public.author_payments
    (withdrawal_request_id, author_profile_id, amount, method, transaction_reference, note, paid_at, recorded_by)
  VALUES (w.id, w.author_profile_id, w.amount, btrim(_method), btrim(_transaction_reference),
          nullif(btrim(coalesce(_note, '')), ''), coalesce(_paid_at, now()), auth.uid())
  RETURNING id INTO pay_id;
  UPDATE public.withdrawal_requests
     SET status = 'paid', admin_note = coalesce(nullif(btrim(coalesce(_note, '')), ''), admin_note)
   WHERE id = w.id;
  PERFORM set_config('kmg.trusted', '', true);

  INSERT INTO public.royalty_calculation_logs (period, action, actor_id, input, output)
  VALUES (public.kmg_period(now()), 'record_payment', auth.uid(),
          jsonb_build_object('withdrawal_id', w.id, 'reference', w.reference, 'method', btrim(_method)),
          jsonb_build_object('payment_id', pay_id, 'amount', w.amount, 'transaction_reference', btrim(_transaction_reference)));
  RETURN pay_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_record_author_payment(uuid, text, text, timestamptz, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_record_author_payment(uuid, text, text, timestamptz, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_withdrawals()
RETURNS TABLE (
  id uuid, reference text, author_profile_id uuid, pen_name text, legal_name text, email text,
  amount numeric, method text, beneficiary_name text, payment_details jsonb, status text, admin_note text,
  created_at timestamptz, reviewed_at timestamptz, available numeric, in_progress numeric, paid_total numeric,
  payment_reference text, payment_method text, paid_at timestamptz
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
  SELECT w.id, w.reference, w.author_profile_id, ap.pen_name, ap.legal_name, u.email::text,
         w.amount, w.method, w.beneficiary_name, w.payment_details, w.status, w.admin_note, w.created_at, w.reviewed_at,
         b.available, b.in_progress, b.paid,
         p.transaction_reference, p.method, p.paid_at
    FROM public.withdrawal_requests w
    JOIN public.author_profiles ap ON ap.id = w.author_profile_id
    LEFT JOIN auth.users u ON u.id = ap.user_id
    LEFT JOIN public.author_payments p ON p.withdrawal_request_id = w.id
    CROSS JOIN LATERAL public.author_balance(w.author_profile_id) b
   ORDER BY (w.status IN ('pending', 'processing', 'approved')) DESC, w.created_at DESC;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_withdrawals() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_withdrawals() TO authenticated;

CREATE OR REPLACE FUNCTION public.withdrawal_requests_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE amt text := to_char(NEW.amount, 'FM999G990D00') || ' USD';
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.kmg_notify_admins('💸 Demande de retrait',
      (SELECT pen_name FROM public.author_profiles WHERE id = NEW.author_profile_id) || ' demande un retrait de ' || amt
      || ' (' || NEW.reference || ').', NEW.id);
  ELSIF NEW.status IS DISTINCT FROM OLD.status AND NEW.user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, type, reference_id)
    VALUES (NEW.user_id,
      CASE NEW.status WHEN 'processing' THEN '⏳ Retrait en cours de traitement'
                      WHEN 'approved' THEN '✅ Retrait approuvé'
                      WHEN 'paid' THEN '💰 Retrait payé'
                      WHEN 'rejected' THEN 'Retrait rejeté' ELSE 'Retrait mis à jour' END,
      'Demande ' || NEW.reference || ' (' || amt || ') : ' ||
      CASE NEW.status WHEN 'processing' THEN 'votre demande est en cours de traitement.'
                      WHEN 'approved' THEN 'le paiement sera effectué dans les délais prévus.'
                      WHEN 'paid' THEN 'le paiement a été effectué.'
                      WHEN 'rejected' THEN coalesce(NEW.admin_note, 'consultez votre Espace Auteur.')
                      ELSE 'consultez votre Espace Auteur.' END,
      'author', NEW.id);
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS withdrawal_requests_notify ON public.withdrawal_requests;
CREATE TRIGGER withdrawal_requests_notify
  AFTER INSERT OR UPDATE OF status ON public.withdrawal_requests
  FOR EACH ROW EXECUTE FUNCTION public.withdrawal_requests_notify();
