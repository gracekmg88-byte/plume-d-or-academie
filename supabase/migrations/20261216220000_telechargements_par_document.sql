-- Téléchargements pilotés document par document (section admin « Téléchargements »).
--
-- Avant : l'interrupteur général « allow_downloads » était désactivé, donc aucun document n'était
-- téléchargeable, quel que soit son réglage. Désormais c'est le réglage de chaque document qui décide,
-- et l'interrupteur général sert d'arrêt d'urgence.
-- Choix de la direction (16/12/2026) : tous les documents démarrent bloqués, et les nouveaux documents
-- sont bloqués par défaut. Rien ne devient téléchargeable sans une décision dans l'administration.
-- Les deux changements sont faits ensemble : à aucun moment un document ne devient téléchargeable.

alter table public.publications alter column allow_download set default false;

update public.publications set allow_download = false where allow_download is distinct from false;

update public.site_settings
   set value = 'true',
       label = 'Téléchargements : arrêt d''urgence (désactivé = tout bloquer)'
 where key = 'allow_downloads';
