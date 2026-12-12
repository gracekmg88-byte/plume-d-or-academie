-- Espace Auteur : e-mail « bonne réception, ouvrage en cours de vérification » envoyé à l'auteur
-- dès qu'il soumet un ouvrage (première soumission ou nouvelle version après corrections).
--
-- • Table author_submission_receipts : une ligne par (ouvrage, version) déjà envoyée (anti-doublon).
--   Aucune politique RLS : seule la fonction serveur (clé de service) y accède.
-- • Déclencheur : au passage au statut « submitted », appel asynchrone (pg_net, après validation de
--   la transaction) de la fonction serveur author-submission-receipt, via private.call_edge_function
--   (déjà utilisée par la tâche premium-reminders). Une erreur d'appel ne bloque JAMAIS la soumission.
-- • Notification dans la cloche de l'auteur, en plus de l'e-mail.

CREATE TABLE IF NOT EXISTS public.author_submission_receipts (
  submission_id uuid NOT NULL REFERENCES public.author_submissions(id) ON DELETE CASCADE,
  version       integer NOT NULL,
  email_id      text,
  sent_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (submission_id, version)
);
COMMENT ON TABLE public.author_submission_receipts IS
  'Accusés de réception envoyés par e-mail aux auteurs (un par ouvrage et par version soumise).';
ALTER TABLE public.author_submission_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.author_submission_receipts FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.author_submission_receipt()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Notification dans l'application (cloche).
  IF NEW.user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, type, reference_id)
    VALUES (NEW.user_id, '📬 Ouvrage bien reçu',
      'Nous avons bien reçu « ' || NEW.title || ' » (' || NEW.reference || ', version ' || NEW.version
        || '). Il est en cours de vérification ; vous serez prévenu dès qu''une décision sera prise.',
      'author', NEW.id);
  END IF;

  -- E-mail (asynchrone). Ne jamais faire échouer la soumission pour un e-mail.
  BEGIN
    PERFORM private.call_edge_function('author-submission-receipt',
      jsonb_build_object('submission_id', NEW.id));
  EXCEPTION WHEN others THEN
    RAISE WARNING 'author_submission_receipt : appel e-mail impossible (%)', SQLERRM;
  END;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.author_submission_receipt() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS author_submission_receipt ON public.author_submissions;
CREATE TRIGGER author_submission_receipt
  AFTER UPDATE OF status ON public.author_submissions
  FOR EACH ROW
  WHEN (NEW.status = 'submitted' AND OLD.status IS DISTINCT FROM 'submitted')
  EXECUTE FUNCTION public.author_submission_receipt();
