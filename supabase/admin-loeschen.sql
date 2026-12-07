-- admin-loeschen.sql — Admins dürfen erfasste und abgelehnte Belege anderer löschen
--
-- Setzt live-gang.sql voraus. Erst im Test-Projekt ausführen, nach Olis OK
-- im Live-Projekt. Supabase → SQL Editor → New query → ganze Datei → Run.
-- Mehrfaches Ausführen schadet nicht.
--
-- Bisher durfte nur die Person selbst ihren Beleg löschen (solange erfasst
-- oder abgelehnt) und nur ihre eigenen Dateien. Ein Admin konnte einen
-- fremden Beleg zwar zurücksetzen und ändern, aber nicht löschen — die
-- Datenbank lehnte still ab („gehört einem anderen Gerät“).
-- Jetzt gilt für Admins dieselbe Bedingung wie beim Ändern: erfasst oder
-- abgelehnt. Eingereichte und entschiedene Belege zuerst mit „Zurück auf
-- erfasst“ zurücksetzen. Der Verlauf hält das Löschen mit dem Admin fest.

begin;

drop policy if exists beleg_loeschen on public.spesen_beleg;
create policy beleg_loeschen on public.spesen_beleg
  for delete to authenticated
  using (((geraet = (auth.jwt() ->> 'email')) or ist_admin())
         and (status in ('offen', 'abgelehnt')));

-- Die Belegdatei: eigene wie bisher, Admins auch die der anderen
drop policy if exists beleg_datei_loeschen on storage.objects;
create policy beleg_datei_loeschen on storage.objects
  for delete to authenticated
  using ((bucket_id = 'belege') and (
    ((storage.foldername(name))[1] = replace(replace((auth.jwt() ->> 'email'), '@', '_'), '.', '_'))
    or ist_admin()));

commit;
