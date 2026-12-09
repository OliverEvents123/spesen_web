-- konto-personen.sql — Konten nur für bestimmte Personen sichtbar
--
-- Setzt live-gang.sql voraus. Erst im Test-Projekt ausführen, nach Olis OK
-- im Live-Projekt. Supabase → SQL Editor → New query → ganze Datei → Run.
-- Mehrfaches Ausführen schadet nicht.
--
-- spesen_konto.personen: E-Mails der Personen, die das Konto beim Erfassen
-- (und bei den Favoriten) in der Auswahl sehen. Leer (null) = alle — so wie
-- bisher. Eingestellt in Verwaltung → Konten → „Nur für bestimmte Personen
-- sichtbar“.
--
-- Es geht um die Auswahl, nicht um eine Sperre: alte Belege mit dem Konto
-- bleiben für alle, die sie sehen dürfen, mit Namen sichtbar; Prüfer und
-- Admins können beim Umkontieren und in den Adminanpassungen jedes Konto
-- wählen. Schreiben dürfen wie bisher nur Admins (Regeln aus live-gang.sql).

alter table public.spesen_konto add column if not exists personen text[];
