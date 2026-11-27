-- =====================================================================================
-- ESPACE AUTEUR — ÉTAPE 4 : calcul mensuel des rémunérations, relevés, tableaux de bord
-- =====================================================================================
-- Règle (contrat, article 5) :
--   Revenus nets admissibles du mois = paiements d'abonnement réellement encaissés dans le mois
--     (statut « succeeded », date de confirmation dans le mois, heure de Lubumbashi)
--     − commissions des canaux (taux réglables : Google Play, App Store, OPT)
--     − remboursements du mois portant sur des paiements de mois antérieurs (à leur valeur nette).
--   Fonds des auteurs = revenus nets × part auteurs (0,40) ; part KMG = le reste (60 %).
--   Rémunération d'un auteur = fonds × (pages admissibles de ses ouvrages / total des pages admissibles).
--   Les montants sont arrondis au centime INFÉRIEUR : la somme versée ne dépasse jamais le fonds ;
--   le reliquat d'arrondi est indiqué dans le détail du calcul.
--
-- • admin_calculate_month(mois) : (re)calcule un mois non clôturé — fonds + relevés provisoires.
-- • admin_close_month(mois)     : recalcule puis clôture un mois TERMINÉ. Relevés figés, auteurs notifiés.
-- • Chaque calcul est inscrit au journal (données d'entrée, réglages utilisés, résultat).
-- • Les auteurs ne voient que leurs relevés clôturés et des statistiques agrégées de leurs ouvrages.
-- =====================================================================================

CREATE OR REPLACE FUNCTION public.kmg_month_revenue(_period date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t0 timestamptz := (_period::timestamp AT TIME ZONE 'Africa/Lubumbashi');
  t1 timestamptz := ((_period + interval '1 month')::timestamp AT TIME ZONE 'Africa/Lubumbashi');
  by_provider jsonb;
  gross numeric := 0;
  fees numeric := 0;
  refunds numeric := 0;
  rate numeric;
  r record;
BEGIN
  by_provider := '{}'::jsonb;
  FOR r IN
    SELECT p.payment_provider AS provider, count(*) AS n, coalesce(sum(p.amount), 0) AS amount
      FROM public.payments p
     WHERE p.status = 'succeeded' AND p.confirmed_at >= t0 AND p.confirmed_at < t1
       AND coalesce(p.currency, 'USD') = 'USD'
     GROUP BY 1
  LOOP
    rate := CASE r.provider
      WHEN 'google_play' THEN public.kmg_setting_num('fee_rate_google_play', 0.15)
      WHEN 'app_store'   THEN public.kmg_setting_num('fee_rate_app_store', 0.15)
      WHEN 'opt_gateway' THEN public.kmg_setting_num('fee_rate_opt_gateway', 0)
      ELSE 0 END;
    gross := gross + r.amount;
    fees := fees + round(r.amount * rate, 2);
    by_provider := by_provider || jsonb_build_object(r.provider, jsonb_build_object(
      'payments', r.n, 'gross', r.amount, 'fee_rate', rate, 'fees', round(r.amount * rate, 2)));
  END LOOP;

  -- Remboursements enregistrés ce mois-ci sur des paiements encaissés AVANT ce mois.
  SELECT coalesce(sum(round(p.amount * (1 - CASE p.payment_provider
           WHEN 'google_play' THEN public.kmg_setting_num('fee_rate_google_play', 0.15)
           WHEN 'app_store'   THEN public.kmg_setting_num('fee_rate_app_store', 0.15)
           WHEN 'opt_gateway' THEN public.kmg_setting_num('fee_rate_opt_gateway', 0)
           ELSE 0 END), 2)), 0)
    INTO refunds
    FROM public.payments p
   WHERE p.status = 'refunded' AND p.updated_at >= t0 AND p.updated_at < t1 AND p.confirmed_at < t0
     AND coalesce(p.currency, 'USD') = 'USD';

  RETURN jsonb_build_object('gross', gross, 'fees', fees, 'refunds', refunds,
    'net', greatest(gross - fees - refunds, 0), 'by_provider', by_provider);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.kmg_month_revenue(date) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_calculate_month(_period date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p date := date_trunc('month', _period)::date;
  pool record;
  rev jsonb;
  rate numeric := public.kmg_setting_num('royalty_author_share', 0.40);
  net numeric;
  fund numeric;
  total_pages bigint;
  eligible_total bigint;
  distributed numeric := 0;
  n_authors int := 0;
  a record;
  amount numeric;
  books jsonb;
  result jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) AND NOT public.kmg_is_staff() THEN
    RAISE EXCEPTION 'Réservé aux administrateurs' USING ERRCODE = '42501';
  END IF;
  IF p > public.kmg_period(now()) THEN
    RAISE EXCEPTION 'Ce mois n''a pas encore commencé.' USING ERRCODE = '22023';
  END IF;
  IF rate <= 0 OR rate >= 1 THEN
    RAISE EXCEPTION 'Part des auteurs invalide dans les réglages (%).', rate USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('royalties:' || p::text, 0));

  SELECT * INTO pool FROM public.monthly_revenue_pools WHERE period = p FOR UPDATE;
  IF pool.status = 'closed' THEN
    RAISE EXCEPTION 'Ce mois est clôturé : il ne peut plus être recalculé.' USING ERRCODE = '42501';
  END IF;

  rev := public.kmg_month_revenue(p);
  net := (rev ->> 'net')::numeric;
  fund := round(net * rate, 2);
  SELECT count(*), count(*) FILTER (WHERE is_eligible) INTO total_pages, eligible_total
    FROM public.reading_pages WHERE period = p;

  IF pool IS NULL THEN
    INSERT INTO public.monthly_revenue_pools (period) VALUES (p) RETURNING * INTO pool;
  END IF;

  -- Les relevés provisoires sont recalculés de zéro.
  DELETE FROM public.monthly_author_statements WHERE pool_id = pool.id AND status = 'draft';

  IF eligible_total > 0 AND fund > 0 THEN
    FOR a IN
      SELECT rp.author_profile_id, ap.pen_name, count(*) AS pages
        FROM public.reading_pages rp JOIN public.author_profiles ap ON ap.id = rp.author_profile_id
       WHERE rp.period = p AND rp.is_eligible
       GROUP BY 1, 2
       ORDER BY 3 DESC
    LOOP
      amount := trunc(fund * a.pages / eligible_total, 2);
      SELECT coalesce(jsonb_agg(jsonb_build_object(
               'publication_id', b.publication_id, 'title', b.title,
               'pages_read', b.pages_read, 'eligible_pages', b.eligible_pages,
               'amount', trunc(fund * b.eligible_pages / eligible_total, 2)) ORDER BY b.eligible_pages DESC), '[]'::jsonb)
        INTO books
        FROM (SELECT rp.publication_id, pu.title, count(*) AS pages_read, count(*) FILTER (WHERE rp.is_eligible) AS eligible_pages
                FROM public.reading_pages rp JOIN public.publications pu ON pu.id = rp.publication_id
               WHERE rp.period = p AND rp.author_profile_id = a.author_profile_id
               GROUP BY 1, 2) b;
      INSERT INTO public.monthly_author_statements
        (pool_id, period, author_profile_id, author_name, eligible_pages, total_eligible_pages, share_ratio,
         author_fund, amount_earned, books, status)
      VALUES (pool.id, p, a.author_profile_id, a.pen_name, a.pages, eligible_total,
              round(a.pages::numeric / eligible_total, 12), fund, amount, books, 'draft');
      distributed := distributed + amount;
      n_authors := n_authors + 1;
    END LOOP;
  END IF;

  UPDATE public.monthly_revenue_pools SET
    gross_revenue = (rev ->> 'gross')::numeric,
    channel_fees = (rev ->> 'fees')::numeric,
    other_deductions = (rev ->> 'refunds')::numeric,
    net_eligible_revenue = net,
    author_share_rate = rate,
    author_fund = fund,
    kmg_share = net - fund,
    total_pages_read = total_pages,
    eligible_pages = eligible_total,
    authors_count = n_authors,
    status = 'calculated',
    calculated_at = now(),
    deductions_note = CASE WHEN (rev ->> 'refunds')::numeric > 0 THEN 'Remboursements de paiements antérieurs' END,
    details = jsonb_build_object(
      'revenue', rev,
      'settings', jsonb_build_object('royalty_author_share', rate,
        'fee_rate_google_play', public.kmg_setting_num('fee_rate_google_play', 0.15),
        'fee_rate_app_store', public.kmg_setting_num('fee_rate_app_store', 0.15),
        'fee_rate_opt_gateway', public.kmg_setting_num('fee_rate_opt_gateway', 0),
        'reading_min_visible_seconds', public.kmg_setting_num('reading_min_visible_seconds', 20)),
      'distributed', distributed,
      'rounding_remainder', fund - distributed,
      'undistributed_reason', CASE WHEN fund > 0 AND eligible_total = 0 THEN 'Aucune page admissible lue ce mois-ci' END)
  WHERE id = pool.id
  RETURNING jsonb_build_object('period', period, 'gross', gross_revenue, 'fees', channel_fees,
    'refunds', other_deductions, 'net', net_eligible_revenue, 'author_fund', author_fund, 'kmg_share', kmg_share,
    'eligible_pages', eligible_pages, 'total_pages', total_pages_read, 'authors', authors_count,
    'distributed', distributed) INTO result;

  INSERT INTO public.royalty_calculation_logs (pool_id, period, action, actor_id, input, output)
  VALUES (pool.id, p, 'calculate', auth.uid(),
          jsonb_build_object('revenue', rev, 'royalty_author_share', rate), result);
  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_close_month(_period date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p date := date_trunc('month', _period)::date;
  calc jsonb;
  pool record;
  st record;
  bal record;
  month_label text;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) AND NOT public.kmg_is_staff() THEN
    RAISE EXCEPTION 'Réservé aux administrateurs' USING ERRCODE = '42501';
  END IF;
  IF p >= public.kmg_period(now()) THEN
    RAISE EXCEPTION 'Seul un mois terminé peut être clôturé.' USING ERRCODE = '22023';
  END IF;

  calc := public.admin_calculate_month(p);   -- toujours sur les données les plus récentes
  SELECT * INTO pool FROM public.monthly_revenue_pools WHERE period = p FOR UPDATE;

  FOR st IN SELECT * FROM public.monthly_author_statements WHERE pool_id = pool.id AND status = 'draft' LOOP
    SELECT * INTO bal FROM public.author_balance(st.author_profile_id);
    UPDATE public.monthly_author_statements
       SET paid_to_date = bal.paid,
           balance_after = round(bal.available + st.amount_earned, 2),
           status = 'closed'
     WHERE id = st.id;
  END LOOP;

  UPDATE public.monthly_revenue_pools SET status = 'closed' WHERE id = pool.id;

  INSERT INTO public.royalty_calculation_logs (pool_id, period, action, actor_id, input, output)
  VALUES (pool.id, p, 'close', auth.uid(), '{}'::jsonb, calc);

  month_label := to_char(p, 'MM/YYYY');
  INSERT INTO public.notifications (user_id, title, message, type, reference_id)
  SELECT ap.user_id, '📄 Relevé de ' || month_label || ' disponible',
         'Vos gains du mois : ' || to_char(s.amount_earned, 'FM999G990D00') || ' USD (' || s.eligible_pages || ' pages admissibles lues).',
         'author', s.id
    FROM public.monthly_author_statements s JOIN public.author_profiles ap ON ap.id = s.author_profile_id
   WHERE s.pool_id = pool.id AND ap.user_id IS NOT NULL;

  RETURN calc || jsonb_build_object('status', 'closed');
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_calculate_month(date) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_close_month(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_calculate_month(date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_close_month(date) TO authenticated;

-- -------------------------------------------------------------------------------------
-- Statistiques d'abonnements (vraies données ; aucun chiffre inventé)
-- -------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_subscription_stats(_period date DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p date := date_trunc('month', coalesce(_period, public.kmg_period(now())))::date;
  t0 timestamptz := (p::timestamp AT TIME ZONE 'Africa/Lubumbashi');
  t1 timestamptz := ((p + interval '1 month')::timestamp AT TIME ZONE 'Africa/Lubumbashi');
  by_plan jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Réservé aux administrateurs' USING ERRCODE = '42501';
  END IF;
  SELECT coalesce(jsonb_object_agg(coalesce(sp.name, 'Accordé par l''administration'), x.n), '{}'::jsonb) INTO by_plan
    FROM (SELECT s.plan_id, count(DISTINCT s.user_id) AS n FROM public.subscriptions s
           WHERE s.status = 'active' AND s.started_at <= now() AND (s.expires_at IS NULL OR s.expires_at > now())
           GROUP BY 1) x
    LEFT JOIN public.subscription_plans sp ON sp.id = x.plan_id;
  RETURN jsonb_build_object(
    'period', p,
    'active_now', (SELECT count(DISTINCT user_id) FROM public.subscriptions
                    WHERE status = 'active' AND started_at <= now() AND (expires_at IS NULL OR expires_at > now())),
    'new_in_month', (SELECT count(*) FROM (SELECT user_id, min(started_at) AS first_start FROM public.subscriptions GROUP BY 1) f
                      WHERE f.first_start >= t0 AND f.first_start < t1),
    'expired_in_month', (SELECT count(DISTINCT user_id) FROM public.subscriptions s
                          WHERE s.expires_at >= t0 AND s.expires_at < t1 AND s.expires_at <= now()
                            AND NOT EXISTS (SELECT 1 FROM public.subscriptions s2 WHERE s2.user_id = s.user_id
                                              AND s2.started_at <= s.expires_at AND (s2.expires_at IS NULL OR s2.expires_at > s.expires_at))),
    'by_plan', by_plan,
    'revenue', public.kmg_month_revenue(p),
    'payments_failed', (SELECT count(*) FROM public.payments WHERE status = 'failed' AND created_at >= t0 AND created_at < t1)
  );
END;
$$;
REVOKE EXECUTE ON FUNCTION public.admin_subscription_stats(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_subscription_stats(date) TO authenticated;

-- -------------------------------------------------------------------------------------
-- Tableau de bord de l'auteur (agrégats uniquement : aucune donnée personnelle de lecteur)
-- -------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.author_dashboard()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pid uuid := public.my_author_profile_id();
  cur date := public.kmg_period(now());
  bal record;
  books jsonb;
  monthly jsonb;
  estimate numeric;
BEGIN
  IF pid IS NULL THEN RAISE EXCEPTION 'Aucun profil auteur' USING ERRCODE = '42501'; END IF;
  SELECT * INTO bal FROM public.author_balance(pid);

  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'publication_id', pu.id, 'title', pu.title,
           'eligible_pages', (SELECT count(*) FROM public.reading_pages rp WHERE rp.publication_id = pu.id AND rp.is_eligible),
           'pages_this_month', (SELECT count(*) FROM public.reading_pages rp WHERE rp.publication_id = pu.id AND rp.is_eligible AND rp.period = cur),
           'unique_readers', (SELECT count(DISTINCT rp.user_id) FROM public.reading_pages rp WHERE rp.publication_id = pu.id AND rp.is_eligible),
           'revenue', (SELECT coalesce(sum((b ->> 'amount')::numeric), 0)
                         FROM public.monthly_author_statements s, jsonb_array_elements(s.books) b
                        WHERE s.author_profile_id = pid AND s.status = 'closed' AND b ->> 'publication_id' = pu.id::text),
           'monthly', (SELECT coalesce(jsonb_agg(jsonb_build_object('period', m.period, 'pages', m.n) ORDER BY m.period), '[]'::jsonb)
                         FROM (SELECT rp.period, count(*) AS n FROM public.reading_pages rp
                                WHERE rp.publication_id = pu.id AND rp.is_eligible AND rp.period > cur - interval '12 months'
                                GROUP BY 1) m)
         ) ORDER BY pu.title), '[]'::jsonb)
    INTO books
    FROM public.publications pu WHERE pu.author_profile_id = pid AND pu.royalty_eligible;

  SELECT coalesce(jsonb_agg(jsonb_build_object('period', m.period, 'pages', m.pages, 'amount', m.amount) ORDER BY m.period), '[]'::jsonb)
    INTO monthly
    FROM (SELECT g.period::date AS period,
                 (SELECT count(*) FROM public.reading_pages rp WHERE rp.author_profile_id = pid AND rp.is_eligible AND rp.period = g.period::date) AS pages,
                 (SELECT s.amount_earned FROM public.monthly_author_statements s
                   WHERE s.author_profile_id = pid AND s.status = 'closed' AND s.period = g.period::date) AS amount
            FROM generate_series(cur - interval '11 months', cur, interval '1 month') g(period)) m;

  -- Estimation du mois en cours : seulement si l'administration a lancé un calcul provisoire.
  SELECT s.amount_earned INTO estimate FROM public.monthly_author_statements s
   WHERE s.author_profile_id = pid AND s.period = cur AND s.status = 'draft';

  RETURN jsonb_build_object(
    'submitted', (SELECT count(*) FROM public.author_submissions WHERE author_profile_id = pid AND status <> 'draft'),
    'published', (SELECT count(*) FROM public.author_submissions WHERE author_profile_id = pid AND status = 'published'),
    'eligible_pages_total', (SELECT count(*) FROM public.reading_pages WHERE author_profile_id = pid AND is_eligible),
    'eligible_pages_month', (SELECT count(*) FROM public.reading_pages WHERE author_profile_id = pid AND is_eligible AND period = cur),
    'unique_readers', (SELECT count(DISTINCT user_id) FROM public.reading_pages WHERE author_profile_id = pid AND is_eligible),
    'month_estimate', estimate,
    'earned_total', bal.earned + bal.adjustments,
    'available', bal.available,
    'paid', bal.paid,
    'in_progress', bal.in_progress,
    'books', books,
    'monthly', monthly
  );
END;
$$;
REVOKE EXECUTE ON FUNCTION public.author_dashboard() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.author_dashboard() TO authenticated;
