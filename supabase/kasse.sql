-- kasse.sql — Rolle „Kasse“: Bar-Belege mit Rückgeld abstimmen und in DocuWare einpflegen
--
-- Setzt live-gang.sql, user-zahlungen.sql und admin-anpassen.sql voraus.
-- Erst im Test-Projekt ausführen, nach Olis OK im Live-Projekt.
-- Supabase → SQL Editor → New query → ganze Datei → Run.
-- Mehrfaches Ausführen schadet nicht.
--
-- Dazu die Edge Function „benutzer“ neu deployen (kennt jetzt die Rolle „kasse“).
--
-- Ablauf: Ein Bar-Beleg wird wie bisher geprüft (Projektleiter, Supervisor
-- oder automatisch). Ist er „geprüft“, kommt er zur Kasse: sie stimmt ihn mit
-- dem Rückgeld ab, erstellt ein PDF und hakt ihn als „im DocuWare“ ab.
-- Beides nur über die Funktion belege_kasse — direkt aus der App lassen sich
-- die vier Spalten nicht ändern.

begin;

-- 1) Rolle „kasse“
alter table public.spesen_benutzer drop constraint if exists spesen_benutzer_rolle_check;
alter table public.spesen_benutzer add constraint spesen_benutzer_rolle_check
  check (rolle in ('admin', 'supervisor', 'projektleiter', 'kasse', 'user'));

create or replace function public.ist_kasse()
 returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from spesen_benutzer
                 where email = auth.jwt() ->> 'email' and rolle = 'kasse' and aktiv)
$$;
revoke all on function public.ist_kasse() from public, anon;
grant execute on function public.ist_kasse() to authenticated;

-- 2) Vier Spalten am Beleg
alter table public.spesen_beleg add column if not exists kasse_am     timestamptz;  -- mit Rückgeld abgestimmt
alter table public.spesen_beleg add column if not exists kasse_von    text;         -- E-Mail
alter table public.spesen_beleg add column if not exists docuware_am  date;         -- im DocuWare eingepflegt
alter table public.spesen_beleg add column if not exists docuware_von text;         -- E-Mail

create index if not exists spesen_beleg_bar_idx
  on public.spesen_beleg (docuware_am) where zahlart = 'bar';

-- 3) Schutz: direkt aus der App (Rolle authenticated/anon) bleiben die
--    Spalten, wie sie sind. Nur die Funktion unten (andere Rolle) ändert sie.
create or replace function public.beleg_kasse_schutz()
 returns trigger language plpgsql as $function$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.kasse_am := null;    new.kasse_von := null;
      new.docuware_am := null; new.docuware_von := null;
    else
      new.kasse_am := old.kasse_am;       new.kasse_von := old.kasse_von;
      new.docuware_am := old.docuware_am; new.docuware_von := old.docuware_von;
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists beleg_kasse_schutz_trigger on public.spesen_beleg;
create trigger beleg_kasse_schutz_trigger
  before insert or update on public.spesen_beleg
  for each row execute function public.beleg_kasse_schutz();

-- 4) Lesen: die Kasse sieht alle Bar-Belege und ihre Dateien.
--    Zusätzliche Regeln — die bisherigen bleiben unverändert.
drop policy if exists beleg_kasse_lesen on public.spesen_beleg;
create policy beleg_kasse_lesen on public.spesen_beleg
  for select to authenticated
  using (zahlart = 'bar' and ist_kasse());

drop policy if exists beleg_datei_kasse_lesen on storage.objects;
create policy beleg_datei_kasse_lesen on storage.objects
  for select to authenticated
  using (bucket_id = 'belege' and public.ist_kasse()
         and exists (select 1 from public.spesen_beleg b
                     where b.datei_pfad = storage.objects.name and b.zahlart = 'bar'));

-- 5) Abhaken (Kasse und Admin). p_schritt:
--      'abgestimmt'          geprüfte Bar-Belege: mit Rückgeld abgestimmt
--      'abgestimmt_zurueck'  Abstimmung zurücknehmen (nur, solange nicht im DocuWare)
--      'docuware'            abgestimmte: im DocuWare eingepflegt am p_datum
--      'docuware_zurueck'    „im DocuWare“ zurücknehmen
--    Gibt zurück, wie viele Belege es wirklich betraf.
create or replace function public.belege_kasse(p_ids bigint[], p_schritt text, p_datum date default null)
 returns integer language plpgsql security definer set search_path = public as $function$
declare
  anzahl integer;
  wer    text := auth.jwt() ->> 'email';
begin
  if not (ist_kasse() or ist_admin()) then
    raise exception 'Nur die Kasse und Admins können Bar-Belege abhaken.';
  end if;
  if p_schritt = 'abgestimmt' then
    update spesen_beleg set kasse_am = now(), kasse_von = wer
     where id = any (p_ids) and zahlart = 'bar' and status = 'geprueft' and kasse_am is null;
  elsif p_schritt = 'abgestimmt_zurueck' then
    update spesen_beleg set kasse_am = null, kasse_von = null
     where id = any (p_ids) and kasse_am is not null and docuware_am is null;
  elsif p_schritt = 'docuware' then
    update spesen_beleg set docuware_am = coalesce(p_datum, current_date), docuware_von = wer
     where id = any (p_ids) and zahlart = 'bar' and kasse_am is not null and docuware_am is null;
  elsif p_schritt = 'docuware_zurueck' then
    update spesen_beleg set docuware_am = null, docuware_von = null
     where id = any (p_ids) and docuware_am is not null;
  else
    raise exception 'Unbekannter Schritt.';
  end if;
  get diagnostics anzahl = row_count;
  return anzahl;
end;
$function$;

revoke execute on function public.belege_kasse(bigint[], text, date) from public, anon;
grant  execute on function public.belege_kasse(bigint[], text, date) to authenticated;

-- 6) Zurücksetzen (Admin): auch nicht, wenn die Kasse schon abgestimmt hat.
--    Sonst wie in user-zahlungen.sql.
create or replace function public.beleg_zuruecksetzen(p_id bigint, p_ziel text)
 returns void language plpgsql security definer set search_path = public as $function$
begin
  if not ist_admin() then raise exception 'Nur Admins dürfen zurücksetzen.'; end if;
  if p_ziel not in ('offen', 'eingereicht') then raise exception 'Ungültiges Ziel.'; end if;
  if exists (select 1 from spesen_beleg where id = p_id and bezahlt_am is not null) then
    raise exception 'Schon zurückbezahlt — zuerst unter User-Zahlungen die Zahlung zurücknehmen.';
  end if;
  if exists (select 1 from spesen_beleg where id = p_id and kasse_am is not null) then
    raise exception 'Schon von der Kasse abgestimmt — zuerst unter Barbelege die Abstimmung zurücknehmen.';
  end if;
  -- Erst auf offen, damit "eingereicht" neu zugeordnet wird.
  update spesen_beleg set status = 'offen' where id = p_id;
  if not found then raise exception 'Beleg nicht gefunden.'; end if;
  if p_ziel = 'eingereicht' then
    update spesen_beleg set status = 'eingereicht' where id = p_id;
  end if;
end;
$function$;

-- 7) Adminanpassung: bei einem von der Kasse abgestimmten Beleg bleiben
--    Betrag und Zahlungsart wie bei einer bezahlten User-Zahlung gesperrt.
--    Sonst wie in admin-anpassen.sql.
create or replace function public.beleg_admin_anpassen(p_id bigint, p_daten jsonb)
 returns void language plpgsql security definer set search_path = public as $function$
declare
  b           spesen_beleg;
  v_betrag    numeric := round((p_daten ->> 'betrag')::numeric, 2);
  v_mwst      numeric := (p_daten ->> 'mwst')::numeric;
  v_datum     date    := (p_daten ->> 'beleg_datum')::date;
  v_konto     text    := nullif(trim(coalesce(p_daten ->> 'konto_nummer', '')), '');
  v_auftrag   text    := nullif(trim(coalesce(p_daten ->> 'auftrag_nr', '')), '');
  v_zahlart   text    := p_daten ->> 'zahlart';
  v_geraet_id bigint  := nullif(p_daten ->> 'zahlgeraet_id', '')::bigint;
  v_pos       jsonb   := case when jsonb_typeof(p_daten -> 'positionen') = 'array'
                              and jsonb_array_length(p_daten -> 'positionen') > 1
                            then p_daten -> 'positionen' end;
  v_status    text;
begin
  if not ist_admin() then raise exception 'Nur Admins dürfen Belege anpassen.'; end if;
  select * into b from spesen_beleg where id = p_id for update;
  if not found then raise exception 'Beleg nicht gefunden.'; end if;

  if v_betrag is null or v_betrag <= 0 then raise exception 'Der Betrag muss grösser als 0 sein.'; end if;
  if v_mwst is null or v_mwst < 0 or v_mwst > 100 then raise exception 'Ungültiger MwSt-Satz.'; end if;
  if v_datum is null then raise exception 'Bitte ein Belegdatum angeben.'; end if;
  if v_konto is null or v_auftrag is null then raise exception 'Bitte Konto und KST angeben.'; end if;
  if v_zahlart is null or v_zahlart not in ('karte', 'bar', 'vorkasse') then
    raise exception 'Ungültige Zahlungsart.';
  end if;
  if v_pos is not null and abs((select sum((x ->> 'betrag')::numeric) from jsonb_array_elements(v_pos) x) - v_betrag) > 0.004 then
    raise exception 'Die Positionen ergeben nicht den Belegbetrag.';
  end if;

  if b.bezahlt_am is not null and (v_betrag <> b.betrag or v_zahlart <> b.zahlart) then
    raise exception 'Schon zurückbezahlt — Betrag und „Bezahlt mit“ erst nach dem Zurücknehmen der Zahlung ändern.';
  end if;
  if b.kasse_am is not null and (v_betrag <> b.betrag or v_zahlart <> b.zahlart) then
    raise exception 'Schon von der Kasse abgestimmt — Betrag und „Bezahlt mit“ erst nach dem Zurücknehmen der Abstimmung ändern.';
  end if;

  v_status := case
    when v_zahlart = 'vorkasse' and b.status = 'geprueft'  then 'genehmigt'
    when v_zahlart <> 'vorkasse' and b.status = 'genehmigt' then 'geprueft'
    else b.status end;

  update spesen_beleg set
    beleg_datum      = v_datum,
    monat            = to_char(v_datum, 'YYYY-MM'),
    betrag           = v_betrag,
    mwst             = v_mwst,
    konto_nummer     = v_konto,
    auftrag_nr       = v_auftrag,
    positionen       = v_pos,
    zahlart          = v_zahlart,
    zahlgeraet_id    = case when v_zahlart = 'karte' then v_geraet_id end,
    kommentar        = nullif(trim(coalesce(p_daten ->> 'kommentar', '')), ''),
    status           = v_status,
    genehmigt_betrag = case when b.genehmigt_betrag is null then null
                            when v_status = 'teilweise' then least(b.genehmigt_betrag, v_betrag)
                            when v_status = 'abgelehnt' then 0
                            else v_betrag end,
    geaendert        = now()
  where id = p_id;
end;
$function$;

commit;
