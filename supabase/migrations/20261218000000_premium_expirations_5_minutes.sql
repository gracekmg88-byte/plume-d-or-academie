-- Fin d'abonnement : l'étiquette « Premium » (user_profiles.subscription_type) était recalculée une fois
-- par heure seulement ; l'accès aux livres, lui, est déjà refusé dès la fin (user_has_premium).
-- On recalcule désormais toutes les 5 minutes.
SELECT cron.alter_job(jobid, schedule => '*/5 * * * *')
  FROM cron.job WHERE jobname = 'premium-expirations';
