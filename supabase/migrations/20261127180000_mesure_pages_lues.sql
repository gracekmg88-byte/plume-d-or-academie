-- =====================================================================================
-- ESPACE AUTEUR — ÉTAPE 3 : mesure des pages réellement lues (le serveur décide)
-- =====================================================================================
-- Le lecteur PDF envoie de simples signaux (« la page N est restée affichée X ms pendant une
-- lecture active »). C'est la base qui décide si la page compte, avec SES propres contrôles :
--
--  1. le lecteur est connecté, l'ouvrage est publié et appartient au programme auteurs ;
--  2. le lecteur n'est ni l'auteur de l'ouvrage ni un administrateur ;
--  3. le lecteur est abonné Premium actif (réglage reading_count_premium_only) ;
--  4. la page existe dans l'ouvrage ;
--  5. durée d'affichage ≥ reading_min_visible_seconds, avec activité de lecture ;
--  6. horloge du serveur : le temps de lecture déclaré dans une session ne peut pas dépasser
--     le temps réellement écoulé depuis son ouverture (mesuré par le serveur) ;
--  7. lectures simultanées : sur 10 minutes, le temps déclaré par un lecteur (toutes sessions,
--     tous appareils) ne peut pas dépasser 10 minutes ;
--  8. rythme : au plus reading_max_pages_per_hour pages comptées par lecteur et par heure ;
--  9. unicité : une page n'est comptée qu'une fois par lecteur, ouvrage et mois (contrainte) ;
-- 10. un signal renvoyé deux fois (même numéro) n'est enregistré qu'une fois.
--
-- Chaque signal est conservé avec la décision prise (reading_events) : historique vérifiable.
-- Une session suspecte est marquée (flagged) avec ses motifs ; ses signaux suivants ne comptent
-- plus, et l'administration peut déclarer ses pages non admissibles (avec motif).
-- =====================================================================================

CREATE OR REPLACE FUNCTION public.reading_session_start(
  _publication_id uuid, _client_key text, _platform text DEFAULT 'web', _app_version text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  pub record;
  author_user uuid;
  sid uuid;
  headers jsonb;
  ip text;
  recent int;
  premium_only boolean := public.kmg_setting_text('reading_count_premium_only', 'true') = 'true';
  settings jsonb := jsonb_build_object(
    'min_seconds', public.kmg_setting_num('reading_min_visible_seconds', 20),
    'activity_seconds', public.kmg_setting_num('reading_activity_window_seconds', 90));
BEGIN
  IF uid IS NULL THEN RETURN settings || jsonb_build_object('tracked', false, 'reason', 'anonymous'); END IF;
  IF _client_key IS NULL OR length(_client_key) NOT BETWEEN 8 AND 80 THEN
    RAISE EXCEPTION 'Identifiant de session invalide' USING ERRCODE = '22023';
  END IF;

  SELECT id, is_published, royalty_eligible, author_profile_id INTO pub FROM public.publications WHERE id = _publication_id;
  IF pub IS NULL OR NOT pub.is_published OR NOT pub.royalty_eligible OR pub.author_profile_id IS NULL THEN
    RETURN settings || jsonb_build_object('tracked', false, 'reason', 'not_eligible');
  END IF;
  SELECT user_id INTO author_user FROM public.author_profiles WHERE id = pub.author_profile_id;
  IF author_user = uid THEN RETURN settings || jsonb_build_object('tracked', false, 'reason', 'own_book'); END IF;
  IF public.has_role(uid, 'admin'::public.app_role) THEN
    RETURN settings || jsonb_build_object('tracked', false, 'reason', 'staff');
  END IF;
  IF premium_only AND NOT public.user_has_premium(uid) THEN
    RETURN settings || jsonb_build_object('tracked', false, 'reason', 'not_premium');
  END IF;

  BEGIN
    headers := nullif(current_setting('request.headers', true), '')::jsonb;
  EXCEPTION WHEN others THEN headers := NULL;
  END;
  ip := coalesce(headers ->> 'cf-connecting-ip', split_part(headers ->> 'x-forwarded-for', ',', 1));

  SELECT count(*) INTO recent FROM public.reading_sessions
   WHERE user_id = uid AND started_at > now() - interval '1 hour';

  INSERT INTO public.reading_sessions
    (user_id, publication_id, client_session_key, platform, app_version, user_agent, ip_hash, premium_at_start,
     flagged, flag_reasons)
  VALUES (uid, pub.id, _client_key,
          CASE WHEN _platform IN ('web', 'android', 'ios') THEN _platform END,
          left(_app_version, 40), left(headers ->> 'user-agent', 500),
          -- Adresse IP jamais stockée en clair : empreinte salée par jour (détection d'abus seulement).
          CASE WHEN ip IS NOT NULL THEN encode(extensions.digest(ip || ':' || current_date::text || ':kmg', 'sha256'), 'hex') END,
          public.user_has_premium(uid),
          recent >= 60, CASE WHEN recent >= 60 THEN ARRAY['Plus de 60 sessions en une heure'] ELSE '{}'::text[] END)
  ON CONFLICT (user_id, client_session_key) DO UPDATE SET last_event_at = public.reading_sessions.last_event_at
  RETURNING id INTO sid;

  RETURN settings || jsonb_build_object('tracked', true, 'session_id', sid);
END;
$$;

CREATE OR REPLACE FUNCTION public.reading_flag_session(_session_id uuid, _reason text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.reading_sessions
     SET flagged = true,
         flag_reasons = CASE WHEN _reason = ANY (flag_reasons) THEN flag_reasons ELSE flag_reasons || _reason END
   WHERE id = _session_id;
$$;
REVOKE EXECUTE ON FUNCTION public.reading_flag_session(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.reading_record_page(
  _session_id uuid, _seq integer, _page integer, _visible_ms integer, _active boolean
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  s record;
  pub record;
  ev_id bigint;
  v_outcome text;
  min_ms integer := (public.kmg_setting_num('reading_min_visible_seconds', 20) * 1000)::integer;
  max_per_hour integer := public.kmg_setting_num('reading_max_pages_per_hour', 120)::integer;
  premium_only boolean := public.kmg_setting_text('reading_count_premium_only', 'true') = 'true';
  elapsed_ms bigint;
  declared_ms bigint;
  recent_ms bigint;
  last_hour int;
  page_id bigint;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Non connecté' USING ERRCODE = '42501'; END IF;
  IF _seq IS NULL OR _seq < 0 OR _page IS NULL OR _page < 1 OR _visible_ms IS NULL OR _visible_ms < 0 THEN
    RAISE EXCEPTION 'Signal de lecture invalide' USING ERRCODE = '22023';
  END IF;
  _visible_ms := least(_visible_ms, 3600000);  -- une heure maximum par signal

  -- Un lecteur à la fois : les contrôles de temps restent justes même avec plusieurs onglets.
  PERFORM pg_advisory_xact_lock(hashtextextended('reading:' || uid::text, 0));

  SELECT * INTO s FROM public.reading_sessions WHERE id = _session_id FOR UPDATE;
  IF s IS NULL OR s.user_id IS DISTINCT FROM uid THEN
    RAISE EXCEPTION 'Session de lecture inconnue' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.reading_events (session_id, seq, page, reported_visible_ms, server_elapsed_ms, active, outcome)
  VALUES (s.id, _seq, _page, _visible_ms,
          (extract(epoch FROM (now() - coalesce(s.last_event_at, s.started_at))) * 1000)::integer,
          coalesce(_active, false), 'duplicate')
  ON CONFLICT (session_id, seq) DO NOTHING
  RETURNING id INTO ev_id;
  IF ev_id IS NULL THEN RETURN 'duplicate'; END IF;

  SELECT id, is_published, royalty_eligible, author_profile_id, page_count INTO pub
    FROM public.publications WHERE id = s.publication_id;

  elapsed_ms := (extract(epoch FROM (now() - s.started_at)) * 1000)::bigint;
  SELECT coalesce(sum(e.reported_visible_ms), 0) + _visible_ms INTO declared_ms
    FROM public.reading_events e
   WHERE e.session_id = s.id AND e.id <> ev_id AND e.outcome IN ('counted', 'already_counted');
  SELECT coalesce(sum(e.reported_visible_ms), 0) + _visible_ms INTO recent_ms
    FROM public.reading_events e JOIN public.reading_sessions rs ON rs.id = e.session_id
   WHERE rs.user_id = uid AND e.id <> ev_id AND e.received_at > now() - interval '10 minutes'
     AND e.outcome IN ('counted', 'already_counted');
  SELECT count(*) INTO last_hour FROM public.reading_pages
   WHERE user_id = uid AND counted_at > now() - interval '1 hour';

  v_outcome := CASE
    WHEN s.flagged THEN 'flagged'
    WHEN pub IS NULL OR NOT pub.is_published OR NOT pub.royalty_eligible OR pub.author_profile_id IS NULL
         OR s.started_at < now() - interval '12 hours' THEN 'not_eligible'
    WHEN EXISTS (SELECT 1 FROM public.author_profiles ap WHERE ap.id = pub.author_profile_id AND ap.user_id = uid) THEN 'own_book'
    WHEN _page > coalesce(pub.page_count, 20000) THEN 'page_out_of_range'
    WHEN _visible_ms < min_ms THEN 'too_short'
    WHEN NOT coalesce(_active, false) THEN 'inactive'
    WHEN premium_only AND NOT public.user_has_premium(uid) THEN 'not_premium'
    WHEN declared_ms > elapsed_ms + 5000 THEN 'flagged'
    WHEN recent_ms > 630000 THEN 'flagged'
    WHEN last_hour >= max_per_hour THEN 'rate_limited'
    ELSE 'counted'
  END;

  IF v_outcome = 'flagged' AND NOT s.flagged THEN
    PERFORM public.reading_flag_session(s.id, CASE
      WHEN declared_ms > elapsed_ms + 5000 THEN 'Temps de lecture déclaré supérieur au temps écoulé'
      ELSE 'Lectures simultanées sur plusieurs écrans' END);
  ELSIF v_outcome = 'rate_limited' THEN
    PERFORM public.reading_flag_session(s.id, 'Rythme de lecture anormal (plafond horaire atteint)');
  ELSIF v_outcome = 'page_out_of_range' THEN
    PERFORM public.reading_flag_session(s.id, 'Numéro de page inexistant');
  END IF;

  IF v_outcome = 'counted' THEN
    INSERT INTO public.reading_pages (period, user_id, publication_id, author_profile_id, page, session_id, event_id)
    VALUES (public.kmg_period(now()), uid, pub.id, pub.author_profile_id, _page, s.id, ev_id)
    ON CONFLICT (period, user_id, publication_id, page) DO NOTHING
    RETURNING id INTO page_id;
    IF page_id IS NULL THEN v_outcome := 'already_counted'; END IF;
  END IF;

  UPDATE public.reading_events SET outcome = v_outcome WHERE id = ev_id;
  UPDATE public.reading_sessions
     SET last_event_at = now(), events_count = events_count + 1,
         pages_counted = pages_counted + (v_outcome = 'counted')::int
   WHERE id = s.id;
  RETURN v_outcome;
END;
$$;

CREATE OR REPLACE FUNCTION public.reading_session_end(_session_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.reading_sessions SET ended_at = now()
   WHERE id = _session_id AND user_id = auth.uid() AND ended_at IS NULL;
$$;

REVOKE EXECUTE ON FUNCTION public.reading_session_start(uuid, text, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.reading_record_page(uuid, integer, integer, integer, boolean) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.reading_session_end(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reading_session_start(uuid, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reading_record_page(uuid, integer, integer, integer, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reading_session_end(uuid) TO authenticated;

-- -------------------------------------------------------------------------------------
-- Administration : lectures du mois, sessions suspectes, invalidation motivée
-- -------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_reading_overview(_period date DEFAULT NULL)
RETURNS TABLE (
  publication_id uuid, title text, author_name text, pages_counted bigint, eligible_pages bigint,
  unique_readers bigint, sessions bigint, flagged_sessions bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE p date := coalesce(_period, public.kmg_period(now()));
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Réservé aux administrateurs' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT pu.id, pu.title, pu.author,
         (SELECT count(*) FROM public.reading_pages rp WHERE rp.publication_id = pu.id AND rp.period = p),
         (SELECT count(*) FROM public.reading_pages rp WHERE rp.publication_id = pu.id AND rp.period = p AND rp.is_eligible),
         (SELECT count(DISTINCT rp.user_id) FROM public.reading_pages rp WHERE rp.publication_id = pu.id AND rp.period = p AND rp.is_eligible),
         (SELECT count(*) FROM public.reading_sessions rs WHERE rs.publication_id = pu.id AND public.kmg_period(rs.started_at) = p),
         (SELECT count(*) FROM public.reading_sessions rs WHERE rs.publication_id = pu.id AND rs.flagged AND public.kmg_period(rs.started_at) = p)
  FROM public.publications pu
  WHERE pu.royalty_eligible
  ORDER BY 5 DESC, 2;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_flagged_sessions(_limit integer DEFAULT 100)
RETURNS TABLE (
  session_id uuid, started_at timestamptz, last_event_at timestamptz, reader_email text, title text,
  platform text, events_count integer, pages_counted integer, eligible_pages bigint, flag_reasons text[]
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
  SELECT rs.id, rs.started_at, rs.last_event_at, u.email::text, pu.title, rs.platform, rs.events_count, rs.pages_counted,
         (SELECT count(*) FROM public.reading_pages rp WHERE rp.session_id = rs.id AND rp.is_eligible),
         rs.flag_reasons
  FROM public.reading_sessions rs
  LEFT JOIN auth.users u ON u.id = rs.user_id
  LEFT JOIN public.publications pu ON pu.id = rs.publication_id
  WHERE rs.flagged
  ORDER BY rs.started_at DESC
  LIMIT least(greatest(_limit, 1), 500);
END;
$$;

-- Déclare non admissibles les pages d'une session (fraude, test…), avec motif, tant que le mois
-- n'est pas clôturé. Rien n'est supprimé ; l'opération est inscrite au journal des calculs.
CREATE OR REPLACE FUNCTION public.admin_invalidate_session(_session_id uuid, _reason text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE n integer;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Réservé aux administrateurs' USING ERRCODE = '42501';
  END IF;
  IF coalesce(length(btrim(_reason)), 0) < 5 THEN
    RAISE EXCEPTION 'Indiquez le motif (5 caractères au moins).' USING ERRCODE = '23514';
  END IF;
  UPDATE public.reading_pages SET is_eligible = false, ineligible_reason = btrim(_reason)
   WHERE session_id = _session_id AND is_eligible;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM public.reading_flag_session(_session_id, 'Invalidée par l''administration : ' || btrim(_reason));
  INSERT INTO public.royalty_calculation_logs (period, action, actor_id, input, output)
  VALUES (public.kmg_period(now()), 'invalidate_session', auth.uid(),
          jsonb_build_object('session_id', _session_id, 'reason', btrim(_reason)),
          jsonb_build_object('pages_invalidated', n));
  RETURN n;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_reading_overview(date) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_flagged_sessions(integer) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.admin_invalidate_session(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reading_overview(date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_flagged_sessions(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_invalidate_session(uuid, text) TO authenticated;
