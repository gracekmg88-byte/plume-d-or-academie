-- Espace Auteur : e-mail à l'auteur pour CHAQUE décision de l'équipe KMG, en plus de la cloche.
--   Ouvrage : vérification commencée, corrections demandées (avec la note), approuvé, publié,
--             refusé (avec le motif).
--   Compte auteur : validé, refusé, suspendu (avec la note).
-- Envoi par la fonction serveur author-submission-receipt (Resend), appelée de façon asynchrone
-- (pg_net, après validation de la transaction). Une erreur d'appel ne bloque JAMAIS la décision.
-- Pas d'e-mail « approuvé » quand un ouvrage publié est retiré du catalogue (published → approved).

CREATE TABLE IF NOT EXISTS public.author_email_log (
  key       text PRIMARY KEY CHECK (length(key) <= 300),
  email_id  text,
  sent_at   timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.author_email_log IS
  'E-mails de décision envoyés aux auteurs (anti-doublon : une clé par décision).';
ALTER TABLE public.author_email_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.author_email_log FROM anon, authenticated;

-- Ouvrages
CREATE OR REPLACE FUNCTION public.author_submission_decision_email()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.user_id IS NULL THEN RETURN NEW; END IF;
  IF NEW.status = 'approved' AND OLD.status = 'published' THEN RETURN NEW; END IF;  -- retrait du catalogue
  BEGIN
    PERFORM private.call_edge_function('author-submission-receipt', jsonb_build_object(
      'kind', NEW.status,
      'submission_id', NEW.id,
      'key', 'sub:' || NEW.id || ':' || NEW.status || ':v' || NEW.version || ':' || txid_current()));
  EXCEPTION WHEN others THEN
    RAISE WARNING 'author_submission_decision_email : appel e-mail impossible (%)', SQLERRM;
  END;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.author_submission_decision_email() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS author_submission_decision_email ON public.author_submissions;
CREATE TRIGGER author_submission_decision_email
  AFTER UPDATE OF status ON public.author_submissions
  FOR EACH ROW
  WHEN (NEW.status IS DISTINCT FROM OLD.status
        AND NEW.status IN ('under_review', 'changes_requested', 'approved', 'published', 'rejected'))
  EXECUTE FUNCTION public.author_submission_decision_email();

-- Comptes auteurs
CREATE OR REPLACE FUNCTION public.author_profile_decision_email()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.user_id IS NULL THEN RETURN NEW; END IF;
  BEGIN
    PERFORM private.call_edge_function('author-submission-receipt', jsonb_build_object(
      'kind', 'profile_' || NEW.status,
      'profile_id', NEW.id,
      'key', 'profile:' || NEW.id || ':' || NEW.status || ':' || txid_current()));
  EXCEPTION WHEN others THEN
    RAISE WARNING 'author_profile_decision_email : appel e-mail impossible (%)', SQLERRM;
  END;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.author_profile_decision_email() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS author_profile_decision_email ON public.author_profiles;
CREATE TRIGGER author_profile_decision_email
  AFTER UPDATE OF status ON public.author_profiles
  FOR EACH ROW
  WHEN (NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('approved', 'rejected', 'suspended'))
  EXECUTE FUNCTION public.author_profile_decision_email();
