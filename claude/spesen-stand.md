# Spesen-App — Stand

**Zuletzt aktualisiert: 16.12.2026.** Zuerst lesen, bevor weitergearbeitet wird.

## Bank-Datei bei User-Zahlungen (16.12.2026) — LIVE seit 16.12.2026

User-Zahlungen → Zu bezahlen: Sobald etwas angehakt ist, erscheint neben
„Als bezahlt markieren“ der Knopf **„Bank-Datei erstellen“**. Er lädt eine
CSV `Bank-Datei_<Datum>.csv` mit drei Spalten: **Name** (voller Name aus der
Benutzerverwaltung), **Valuta** (das Datum aus „Bezahlt am (Valuta)“,
TT.MM.JJJJ) und **Betrag** (Summe der angehakten Belege dieser Person, bei
Teilgenehmigung der genehmigte Betrag). Eine Zeile je Person, Kopfzeile
„Name;Valuta;Betrag“, Trennzeichen Strichpunkt, UTF-8 mit BOM wie die
anderen CSV. Die Auswahl bleibt danach stehen, damit sich dieselben Belege
als bezahlt markieren lassen.
- Kein SQL nötig. Code: `zBank` in `aktionen.ts`, `SpesenExport.liste` in
  `export.ts`.
- Geprüft gegen eine nachgebildete Supabase (alle angehakt, eine Person
  abgewählt, Name mit Strichpunkt und Umlaut, Handy).

## Konten nur für bestimmte Personen sichtbar (09.12.2026) — LIVE seit 09.12.2026

App per Pull Request nach `main`. **Im Live-Projekt (Oli):**
`supabase/konto-personen.sql` ausführen — bis dahin ist der Schalter gesperrt.

Verwaltung → Konten → Konto bearbeiten → Schalter **„Nur für bestimmte
Personen sichtbar“**. An: Personen auswählen (Chips, ✕ entfernt); nur sie
haben das Konto beim Erfassen und bei den Favoriten in der Auswahl. Aus: alle
sehen es. In der Kontenliste steht „nur für …“.
- **SQL: `supabase/konto-personen.sql`** (Spalte `spesen_konto.personen`).
  Lokal gegen Postgres geprüft. Fehlt sie, ist der Schalter gesperrt.
- Nur eine Auswahl, keine Sperre: Prüfer (Umkontieren) und Admin
  (Adminanpassungen) wählen weiterhin jedes Konto. Für den Beleg zählt die
  Person, der er gehört.

## Admin darf fremde Belege löschen (07.12.2026) — LIVE (SQL 07.12., App-Meldung 09.12.2026)

Oli setzte einen fremden Beleg von „genehmigt“ auf „erfasst“ zurück und
wollte ihn löschen — die Datenbank lehnte still ab: `beleg_loeschen` liess
nur die Person selbst löschen, die Datei-Regel nur den eigenen Ordner.
- **SQL: `supabase/admin-loeschen.sql`** — Admins dürfen Belege anderer
  löschen, solange erfasst oder abgelehnt (wie beim Ändern), und deren
  Dateien. Eingereichte/entschiedene zuerst „Zurück auf erfasst“. Lokal
  gegen Postgres geprüft; Verlauf hält das Löschen mit dem Admin fest.
  **Im Live-Projekt ausgeführt (07.12.2026), Löschen dort von Oli bestätigt.**
  Im Test-Projekt ebenfalls ausgeführt.
- App: Fehlt die SQL, sagt die Meldung beim Admin, dass sie auszuführen ist
  (statt „gehört einem anderen Gerät“).

## Rolle „Kasse“: Bar-Belege abstimmen und in DocuWare einpflegen (07.12.2026) — LIVE seit 07.12.2026

App per Pull Request nach `main`. **Im Live-Projekt (Oli):** `supabase/kasse.sql`
ausführen und die Edge Function `benutzer` neu deployen — erst dann lässt sich
die Rolle „Kasse“ speichern.

Ablauf: Bar-Beleg wird wie bisher geprüft (Projektleiter, Supervisor oder
automatisch). Ist er **geprüft**, kommt er zur Kasse: **mit Rückgeld
abgestimmt** → PDF → **im DocuWare** abhaken.
- Neue Rolle **Kasse** (Verwaltung → Benutzer). Sieht alle Bar-Belege und
  ihre Dateien, prüft und entscheidet selbst nichts. Startet am Rechner auf
  „Barbelege“ (Abschnitt KASSE), am Handy über Profil → Kasse.
- Seite **Barbelege** (Kasse und Admin; Admin unter ALLE BELEGE nach
  User-Zahlungen), Aufbau wie User-Zahlungen, Filter Person und Zeitraum:
  *In Prüfung* (nur ansehen) · *Abstimmen* (geprüft; je Person mit Summe;
  anhaken → „Mit Rückgeld abgestimmt“) · *Für DocuWare* (anhaken → „PDF der
  Auswahl“ / CSV → Datum → „Als im DocuWare markieren“; einzeln
  zurücknehmbar) · *Im DocuWare* (je Tag, je Person; PDF / CSV je Tag;
  zurücknehmbar; letzte 12 Monate).
- PDF wie die anderen: „Barbelege für DocuWare“, Kontierung nach Konto und
  KST, „Je Person“, Belegliste mit Person, danach die Belege.
- Marken: „abgestimmt“ türkis, „im DocuWare“ grün. In der Belegansicht
  Vermerk mit Zeit und Person. Admin-Rückweg gesperrt, solange abgestimmt;
  Adminanpassung: Betrag und „Bezahlt mit“ gesperrt (wie bei bezahlt).
- Nur „geprüft“ geht zur Kasse — „zur Besprechung“ bleibt in Prüfung.
- **SQL: `supabase/kasse.sql`** (Rolle, Spalten `kasse_am/von`,
  `docuware_am/von`, Schutz-Trigger, Leserechte der Kasse, RPC
  `belege_kasse`; `beleg_zuruecksetzen` und `beleg_admin_anpassen` mit
  Sperre). **Edge Function `benutzer` neu deployen** (Rolle „kasse“).
  Lokal gegen Postgres zweimal ausgeführt, Rechte durchgespielt.
- Achtung beim ersten Mal: alle früher geprüften Bar-Belege stehen unter
  „Abstimmen“ — mit Filter „Belegdatum bis“ alte auf einmal abhaken.
- Nebenbei: in der Belegliste der PDFs ist die Spalte KST breiter („ohne
  KST“ wurde abgeschnitten).
- Freigabe: getrennte Gruppen **User-Zahlungen · Kreditkarte · Bar** (Rechner
  und Handy); „Weiter“ und „Beleg x von y“ folgen dieser Reihenfolge.
- Rolle speichern: Die alte Edge Function machte aus „kasse“ still „user“.
  Die neue lehnt unbekannte Rollen mit Meldung ab; die App prüft nach dem
  Speichern, ob die Rolle übernommen wurde, und sagt sonst, dass die Edge
  Function neu deployt werden muss.

## Fehler behoben: „Adminanpassungen öffnen“ in der Freigabe (07.12.2026) — LIVE seit 07.12.2026

Am Rechner tat der Knopf in der Freigabe nichts: Er setzte nur `n.admin`,
aber die Ansicht „freigabe“ zeigt den Prüf-Arbeitsplatz, nicht das Formular
(das gehört zur Ansicht „erfassen“). Betraf alle eingereichten Belege, weil
sie sich am Rechner immer in der Freigabe öffnen — auch aus der Übersicht.
Am Handy und bei entschiedenen Belegen ging es.
- Der Knopf wechselt jetzt in die Ansicht „erfassen“ (`zurueckZu =
  "freigabe"`). Beim Prüfen schon eingetippte Korrekturen (Betrag, MwSt,
  Datum) kommen ins Formular mit.
- Nach dem Speichern oder Abbrechen steht man wieder in der Freigabe auf
  **demselben** Beleg und kann entscheiden. Gilt auch nach dem Umkontieren
  (vorher sprang die Freigabe auf den ersten Beleg der Liste).
Kein SQL nötig.

## Export je Zahltag und Person, Kreditkartenabrechnung (01.12.2026) — LIVE seit 01.12.2026

User-Zahlungen → Reiter „Bezahlt“: jede „Zahlung vom …“ hat **PDF** und
**CSV** für den ganzen Zahltag, jede Person darin ihr eigenes PDF / CSV.
- PDF: Überschrift „Auszahlung User-Zahlungen“, Kontierung, dazu
  **„Auszahlung je Person“** (Person, Belege, Betrag, Total); Belegliste mit
  Spalte Person statt Status; danach alle Belege (mehrseitige als 1.1, 1.2 …),
  Person in der Kopfzeile jedes Belegs. Sortiert nach Person, dann Datum.
- CSV: zusätzlich Abschnitt „AUSZAHLUNG JE PERSON“ (Name, E-Mail, Belege, Betrag).
- Beträge wie ausbezahlt (teilweise genehmigt: der genehmigte Betrag).
- Gilt der Person-Filter, nimmt der Tages-Export nur, was die Seite zeigt.
- Dateien: `Auszahlung_2026-11-28.pdf`, `Auszahlung_2026-11-28_AnnaKeller.pdf`.
Kein SQL nötig. Geprüft gegen eine nachgebildete Supabase (PDF-Text und
CSV-Inhalt kontrolliert).

**Kreditkartenabrechnung (01.12.2026):** Admin-Übersicht (Abschnitt Alle
Belege) → Knöpfe **„Kreditkarten“** (PDF) und **„Karten-CSV“**. Für den
Abgleich mit der Abrechnung der Bank, die alle virtuellen Karten in einem
Dokument, aber je Karte unterteilt bringt.
- Inhalt: alle Kreditkarten-Belege im Zeitraum und mit den Filtern der
  Übersicht, **ohne eigene Kreditkarten**. Kreditkarte ohne Gerät als
  eigener Block am Schluss (damit nichts fehlt).
- PDF Seite 1: zuerst die **Zusammensetzung nach Konto und KST über alle
  Karten**, darunter das Total **je Karte** (Gerät, KST der Karte, Belege,
  Total) — Reihenfolge so von Oli gewünscht. Seite 2:
  **Belegliste je Karte** (Datum, Person, Konto, KST, Kommentar, Betrag) mit
  „Total <Karte>“ — wie auf der Bankabrechnung. Danach alle Belege, in
  derselben Reihenfolge nummeriert.
- CSV: Abschnitt „JE KARTE“, Kontierung, alle Belege (letzte Spalte: Karte).
- Beträge: Belegbetrag (= Kartenbelastung). Dateiname
  `Kreditkarten_<von>_bis_<bis>.pdf`.
- Tipp: Geräte so benennen wie auf der Bankabrechnung (z. B. „VIRTUAL MC
  …5720 Finn1“), dann lassen sie sich direkt vergleichen.

## Arbeitsplatz bleibt offen, Name statt „User-Zahlung“, User-Zahlungen zurückbezahlen, Adminanpassungen (05.11.2026) — LIVE seit 05.11.2026

App per Pull Request nach `main`. **SQL im Live-Projekt (Oli):** zuerst
`supabase/user-zahlungen.sql`, dann `supabase/admin-anpassen.sql`. Bis dahin
zeigt User-Zahlungen nur die Listen mit Hinweis, Adminanpassungen melden,
dass die SQL fehlt.

**Arbeitsplatz bleibt offen:** Am Rechner einen Beleg aus der Übersicht
öffnen und etwas tun (zurücksetzen, umkontieren, speichern, löschen …):
man bleibt im Arbeitsplatz (Liste links, Beleg, Angaben rechts). Derselbe
Beleg bleibt offen; ist er weg (gelöscht, aus dem Filter gefallen), der an
seiner Stelle. Freigabe wie bisher (nächster zum Prüfen). Meine Belege
unverändert.

**Name statt „User-Zahlung“:** Bei den eigenen Belegen heisst die
Zahlungsart wie die Person — beim Erfassen „Kreditkarte / Bar / Oliver
Muster“ (ändert ein Admin einen fremden Beleg: der Name des Erfassers), in
Meine Belege (Liste, Filter, Summe „bezahlt von …“) und in der Ansicht
eines eigenen Belegs. Übersicht, Freigabe, Kontierung und Export bleiben
bei „User-Zahlung“.

**User-Zahlungen zurückbezahlen (Admin):** Administration → **User-Zahlungen**
(Handy: Profil → Verwaltung), mit Zahl der offenen in der Seitenleiste.
Unabhängig vom Zeitraum. Reiter:
- *Zu bezahlen* — genehmigte (auch teilweise), noch nicht bezahlte, je
  Person mit Summe (= Betrag der Überweisung). Anhaken einzeln, je Person
  oder alle, Datum „Bezahlt am“ (heute vorgewählt), „Als bezahlt markieren“.
- *In Prüfung* — erfasst, eingereicht, zur Besprechung.
- *Bezahlt* — je Zahltag (letzte 12 Monate), je Person; „Zurücknehmen“ je Beleg.
- **Filter** (alle Reiter): Person, von/bis — bei „Bezahlt“ nach Zahltag
  (dazu Auswahl „Zahltag“ mit Summe je Tag), sonst nach Belegdatum. Liegt
  „von“ vor den letzten 12 Monaten, werden ältere Zahlungen nachgeladen.
  „Alle anhaken“ und „Als bezahlt markieren“ nehmen nur, was der Filter zeigt.
Der Beleg zeigt danach überall „bezahlt“ (Marke), die Ansicht
„Zurückbezahlt am …“; Meine Belege summiert „zurückbezahlt“. Bezahlte
lassen sich nicht zurücksetzen, bis die Zahlung zurückgenommen ist.
**SQL: `supabase/user-zahlungen.sql`** — erst Test, dann Live. Ohne die
Datei zeigt die Seite nur die Listen mit Hinweis. Lokal gegen Postgres
(schema.sql + live-gang.sql) zweimal ausgeführt und Rechte geprüft.
Achtung beim ersten Mal: alle früher genehmigten User-Zahlungen stehen
unter „Zu bezahlen“ — die schon bezahlten mit „Alle anhaken“ auf einmal
abhaken. Später: Bankdatei (pain.001) statt von Hand.
`user-zahlungen.sql` im Test-Projekt ausgeführt (05.11.2026).

**Bezahlt sichtbar beim Beleg:** Ein zurückbezahlter Beleg zeigt in der
Ansicht oben die Marke „bezahlt“ und grün „Zurückbezahlt am … · markiert
von …“. Die Admin-Knöpfe „Entscheid zurücknehmen“ / „Zurück auf erfasst“
sind dann weg — stattdessen der Hinweis, zuerst unter User-Zahlungen die
Zahlung zurückzunehmen (die Datenbank verweigert es ohnehin).

**Adminanpassungen:** Admins haben bei jedem eingereichten oder
entschiedenen Beleg „Adminanpassungen öffnen“: dasselbe Formular wie beim
Erfassen — Betrag, MwSt (auch aufgeteilt), Konto, KST, Datum, Kommentar,
**Bezahlt mit** und **Gerät**. Status und Entscheid bleiben; die Datei
bleibt. Gerät: Auswahlfeld mit allen Geräten — „Passend zur KST“ zuerst,
dann „Alle anderen Geräte“ (ausgeschaltete am Schluss), oder „kein Gerät“.
Fall von Oli: Karte der KST 1212 für KST 1213 verwendet → Gerät richtig
stellen. Wechsel auf/von User-Zahlung: „geprüft“ ↔ „genehmigt“ wird
mitgezogen. Bezahlte User-Zahlung: Betrag und „Bezahlt mit“ gesperrt.
Eingereichter Beleg mit neuer KST/Konto wird wie beim Umkontieren neu
zugeordnet. Verlauf mit Namen des Admins. „Abbrechen“ verwirft.
**SQL: `supabase/admin-anpassen.sql`** (RPC `beleg_admin_anpassen`) —
setzt `user-zahlungen.sql` voraus. Lokal gegen Postgres geprüft.

**Kleinere Anpassungen (05.11.2026):**
- Konten: Reihenfolge per **Ziehen** am Griff links (Maus und Finger;
  Tastatur: Pfeil hoch/runter auf dem Griff) statt ↑-Pfeil
  (`web/src/ziehen.ts`, `kontenOrdnen`).
- Benutzer: **Suchfeld** (Name, E-Mail, Rolle, KST/Konten, „gesperrt“ …).
- Seitenleiste: „User-Zahlungen“ unter ALLE BELEGE nach „Freigabe“.
- Benutzer: „Prüfung einrichten“ nur bei User und Projektleiter (Admin und
  Supervisor prüfen selbst; beim Speichern wird sie für sie ausgeschaltet).
  „Eigene Kreditkarte“ nicht bei Admin (eine schon eingeschaltete lässt
  sich noch ausschalten).
- Rechner: „Spesen erfassen“ heisst jetzt „Beleg erfassen“ wie am Handy.
- Farben: „genehmigt“/„teilweise“ (User-Zahlung) blau wie „geprüft“;
  grün ist nur noch „bezahlt“ (`statusKlasseVon`).

## Mehrseitige PDF-Belege und Export für eigene Karte / PL (02.11.2026) — LIVE seit 02.11.2026

**Mehrseitige PDFs:** Ein PDF mit mehreren Seiten liess sich schon immer
hinterlegen und kam ganz ins Export-PDF — nur zeigte die App bloss Seite 1.
- Export-PDF: jede Seite eigene Nummer, **Beleg 3.1, 3.2, 3.3** (statt
  „Beleg 3 · Seite 1 von 3“). Einseitige bleiben „Beleg 3“. Scheitert das
  Einbetten mittendrin, werden die halben Seiten wieder entfernt (vorher
  standen sie dann doppelt drin).
- Vorschau: am Rechner alle Seiten untereinander mit „Seite 2 von 3“, in
  der Zoomleiste „3 Seiten“. Am Handy kleine Seitenbilder zum Umschalten
  und „PDF mit 3 Seiten — alle Seiten kommen ins Export-PDF“. Die Vorschau
  zeigt höchstens 12 Seiten, der Export immer alle.

**Export für eigene Kreditkarte:** In **Meine Belege** stehen bei allen
mit eigener Kreditkarte (Haken beim Benutzer) die Knöpfe **„PDF
Kreditkarte“ und „CSV“** — am Rechner oben rechts, am Handy als Zeile
„Kreditkarte <Name>“. Exportiert werden die eigenen Belege, die mit dieser
Karte bezahlt sind, mit Zeitraum und Filtern der Liste (Status, Konto,
KST; die Suche nicht). Ohne Kartenbelege in der Auswahl keine Knöpfe.
Dateiname z. B. `Spesen_…_KreditkarteAnna.pdf`. Ausgeschaltete eigene
Karten zählen mit (ältere Belege).
Erste Fassung mit eigenem Abschnitt „Meine Kreditkarte“ (eigene Übersicht)
hat Oli verworfen — zeigt nur dasselbe nochmals.

**PLs:** konnten das schon — Übersicht → Projektleitung zeigt die Belege
ihrer KST mit PDF und CSV (RLS und Storage-Regel lassen sie die Dateien
lesen). Nachgeprüft, nichts geändert. Achtung: Belege auf „Konto ohne
KST“ (z. B. Benzin mit der Projektkarte) stehen unter „ohne KST“ und sind
darum **nicht** im Export des PLs.

Kein SQL nötig. Geprüft gegen eine nachgebildete Supabase (Admin lädt
3-seitiges PDF hoch und exportiert; Anna mit eigener Karte am Rechner und
Handy; Peter als PL von 2601).

## Verwaltung: ganze Zeile klickbar (21.10.2026) — LIVE seit 21.10.2026

Konten und Geräte öffnen sich wie die Benutzer mit einem Klick irgendwo auf
die Zeile (nicht nur auf „Ändern“). Der ↑-Pfeil bei den Konten verschiebt
weiterhin nur. Am Handy ebenso, auch bei den Benutzern.

## Eigene Kreditkarte (21.10.2026) — LIVE seit 21.10.2026

Manche haben eine persönliche Karte und buchen damit auf alle Projekte.
- Verwaltung → Benutzer → Haken **„Eigene Kreditkarte“**. Speichern legt ein
  Gerät „Kreditkarte <Name>“ an, das dieser Person gehört (Name unter Geräte
  änderbar). Haken weg: Gerät aus der Auswahl (alte Belege behalten es).
- Erfassen mit Kreditkarte: die eigene Karte steht bei dieser Person
  **immer** in der Geräte-Auswahl (zuoberst), egal auf welche KST. Gibt es
  dazu eine Projektkarte, muss man wählen; sonst ist sie vorgewählt.
- Prüfung und Freigabe unverändert. Übersicht: Filter/Export pro Gerät auch
  für eigene Karten. Geräteliste: Spalte „KST / Person“.
- **SQL: `supabase/eigene-kreditkarte.sql`** (Spalte `spesen_zahlgeraet.person`,
  `auftrag_nr` darf leer sein). Im Live- und im Test-Projekt ausgeführt
  (21.10.; Live versehentlich zuerst — harmlos). Ohne die Datei
  läuft alles weiter, der Haken ist dann ausgegraut mit Hinweis. Lokal gegen
  Postgres (schema.sql + live-gang.sql) zweimal hintereinander geprüft.

### Wer genehmigt bei „Konto ohne KST“? (Olis Frage, 21.10.2026)

Gespeichert ist „ohne KST“ — der Projektleiter der gewählten KST ist darum
nie zuständig. Es prüft nur, wer sonst zuständig ist: Supervisor mit dem
Konto (z. B. 6210), wer „ohne KST“ zugewiesen hat, bei User-Zahlungen der
Supervisor der Person, oder bei „Prüfung einrichten“ Admin/Supervisor.
Gibt es niemanden, geht der Beleg automatisch durch („geprüft“ bzw.
„genehmigt“, automatisch). Admins sehen „Speichern und genehmigen“ immer —
zum Ausprobieren mit einem normalen Benutzer anmelden. Lokal gegen Postgres
nachgeprüft.

## Konto ohne KST (21.10.2026) — LIVE seit 21.10.2026

Beispiel: 6210 Benzin ist nicht projektspezifisch, wird aber mit der Karte
eines Projekts bezahlt.
- Verwaltung → Konten → Haken **„Konto ohne KST“** (`auftrag_modus = 'ohne'`).
- Erfassen läuft normal: Konto und KST wählen, die KST bestimmt die Karte
  (Gerät), wie bei jedem anderen Konto. Unter der KST steht der Hinweis
  „gebucht wird auf ohne KST“.
- Gespeichert wird `auftrag_nr = 'ohne KST'` mit der Karte — in Übersicht,
  Freigabe und Export also unter dem Konto und „ohne KST“; der Projektleiter
  der KST sieht den Beleg nicht. Export pro Gerät enthält ihn.
- Beim Ändern eines noch offenen Belegs wird die KST aus der Karte wieder
  vorgelegt. Beim Prüfen/Umkontieren steht die KST fest auf „ohne KST“.
- Bei Bar/User-Zahlung wählt man die KST auch, sie hat dort aber keine Wirkung.
- **Kein SQL nötig:** nutzt die vorhandene, bisher ungenutzte Spalte
  `spesen_konto.auftrag_modus` (`claude/spesen-supabase.md`).
- Erste Fassung (KST beim Konto hinterlegen) hat Oli verworfen — die KST soll
  automatisch aus dem Erfassen kommen.
- Geprüft gegen eine nachgebildete Supabase.

## LIVE seit 16.10.2026

Alles unten Beschriebene (neues Aussehen, Freigaben, Geräte,
Kostenstellen-Auswahl) ist live: `supabase/live-gang.sql` im Live-Projekt
ausgeführt, Edge Functions `auftragsnummern` und `benutzer` deployt,
Pull Request #10 nach `main`.

Noch offen nach dem Live-Gang:
- Rollen und Zuweisungen in der echten App setzen (Oli) — bis dahin gehen
  eingereichte Belege ohne Prüfung durch (ausser „Prüfung einrichten").
- `supabase/schema.sql` auf den neuen Stand bringen.
- Benutzer: Liste geteilt in „Aktive Benutzer" und „Gesperrt / deaktiviert"
  (Arbeitsbranch, noch nicht live). Gesperrte sind nicht mehr als Person
  zuweisbar. Ob Gesperrte ihre Belege noch sehen sollen o. ä.: kommt Oli
  nochmals darauf zurück.
- `supabase/benutzer-loeschen.sql`: Altlasten-Benutzer endgültig löschen
  (finn1, finn2, finn3, msd). Bricht ab, wenn sie noch Belege haben —
  ausser `belege_mitloeschen := true`. Dateien im Storage von Hand löschen.
- Besprechen: Projektleiter und Brand aus FileMaker (Feldnamen auf dem
  Layout `api_auftragsnr`; Brand → erlaubte Konten, Variante A Filter oder
  B Kontoart).

## Darstellung nach Vorbild „PDF Master" (16.10.2026) — Arbeitsbranch, noch nicht live

Oli hat Screens aus seinem Tool „TIT-PIT PDF Master BH" geschickt; nur die
Darstellung ändert sich, die Abläufe bleiben.

- **Menü am Rechner in Abschnitten:** „Meine Spesen" (Meine Belege,
  Favoriten) haben alle. Dazu je nach Zuweisung **Projektleitung** (wer KST
  hat) und **Supervisor** (Rolle Supervisor oder Konten/Personen), für Admins
  **Alle Belege** (Übersicht, Freigabe) und darunter getrennt
  **Administration** (Benutzer, Konten, Geräte, Kostenstellen). Jeder
  Abschnitt hat seine eigene Übersicht und Freigabe mit eigener Zahl
  (`S.bereich`, `imBereich()` in `daten.ts`). Am Handy bleibt die Leiste
  unten; dort zeigen Übersicht und Freigabe alles, was man sehen darf.
- Weisse Kopfleiste mit Titel und Rahmenknöpfen, Seitenleiste bis ganz unten.
- **Keine Kacheln und farbigen Karten mehr:** Reiter mit Zahlen
  (Alle / Offene Punkte / Erledigt bzw. Alle / Offen / Erledigt), rechts die
  Summe; schmale Hinweiszeilen für abgelehnt, nicht freigegeben, Freigaben offen.
- **Meine Belege:** „Schnell erfassen" mit den Favoriten, Tabelle (ganze Zeile
  klickbar).
- **Übersicht:** links Gruppen mit Summen (KST / Konto / Person, Klick
  filtert), rechts Reiter Belege · Kontierung · Verlauf; Export oben rechts.
- **Verlauf** als Liste untereinander; fehlende Belege werden nachgeladen,
  damit nicht nur „Beleg" dasteht.
- **Arbeitsplatz am Rechner** (Freigabe und geöffnete Belege): Liste links,
  Beleg gross in der Mitte, rechts die Angaben mit fester Fussleiste.
  Freigabe mit „x von y erledigt", ‹ / Überspringen / Genehmigen bzw.
  Geprüft. Erfassen: zuerst eine grosse Ablage (ziehen oder auswählen).
- Handy: Freigabe und Erfassen unverändert.

Zweite Runde (16.10.2026):
- „Meine Belege" zeigt keine offenen Freigaben mehr — die stehen im Abschnitt.
- Freigabe filtern nach Person, KST, Konto (Supervisor und Admin; am Rechner
  in der Liste links, am Handy über der Liste).
- Rechner: **Werkzeugleiste** oben auf Meine Belege und Übersicht, immer
  sichtbar: Zeitraum-Auswahl (Laufende Periode, Letzte Periode, ältere,
  gespeicherte, „Eigener Zeitraum …" mit Von/Bis), Suche, Filter.
- Rechner: Beleg im Arbeitsplatz **zoomen** (Regler, − / +, Einpassen).
  PDF-Vorschau dafür schärfer gerendert (1600 px).
- Übersicht: Reiter Belege · Kontierung · Verlauf (Oli hat es kurz
  umgedreht und dann wieder so gewünscht).
- Handy: Übersicht oben mit Abschnitt („Projektleiter-Übersicht" usw.), bei
  mehreren Abschnitten umschaltbar; Suchfeld immer unter der Periode,
  daneben der Filterknopf.
- Leere laufende Periode: Hinweis mit Knopf „‹ Letzte Periode".

### Kostenstellen-Auswahl (16.10.2026)

Verwaltung → **Kostenstellen** (nur Admin): welche Auftragsnummern in der
Auswahl erscheinen.
- **Jahre** mit Haken: alle Aufträge dieses Jahres aus FileMaker. Neues Jahr
  hinzufügen, altes ausblenden oder entfernen.
- **Immer anzeigen**: einzelne KST, auch aus ausgeblendeten Jahren (ersetzt
  die bisher fest eingebaute Liste IMMER_DABEI; die SQL-Datei übernimmt sie).
- **Ausblenden**: einzelne KST, obwohl ihr Jahr angezeigt wird.
- SQL: **`supabase/kst-auswahl.sql`** (Tabellen `spesen_kst_jahr`,
  `spesen_kst_regel`; Startwerte laufendes Jahr + Vorjahr + bisherige feste Liste).
- **Edge Function `auftragsnummern` neu deployen**: neuer Aufruf
  `?jahre=…&nummern=…`. Der alte Aufruf `?jahr=` bleibt — die echte App läuft
  also mit der neuen Function weiter. Ohne Deploy: Jahre gehen, „Immer
  anzeigen" aus ausgeblendeten Jahren nicht (die Seite sagt das).

## Neues Aussehen „Dashboard" (12.10.2026) — auf dem Arbeitsbranch, noch nicht live

Oli hat aus vier Entwürfen Variante D gewählt (Design-Canvas „Spesen-App
Entwurf", Blöcke „D komplett"). Umgebaut in `web/`, alle Abläufe bleiben:

- Handy: dunkler Kopf, unten Leiste Belege · Übersicht · Kamera · Freigabe ·
  Profil. Rechner: dunkle Seitenleiste, Kacheln, farbige Karten, Tabellen.
- Zeitraum überall die Abrechnungsperiode (16.–15.) mit ‹ ›, dazu „Eigener
  Zeitraum". „Meine Belege" zeigt die Periode statt des Kalendermonats.
- **Gespeicherte Perioden entfernt** (Olis Wunsch, er prüft es in der
  Handhabung). Tabelle `spesen_periode` bleibt in der Datenbank unberührt.
- Filter hinter einem Knopf, aktive als Chips; Kacheln Erledigt/Offen filtern.
- Aufgaben auf der Startseite: abgelehnte Belege, nicht freigegebene (aus
  allen Perioden), „x warten auf dich".
- Zuweisungen keine eigene Seite mehr: beim Benutzer (Projektleiter → KST,
  Supervisor → Konten). Konten-Reihenfolge per Pfeil statt Zahlenfeld.
- Freigabe am Rechner: Liste links, Beleg mit Entscheid rechts; nach dem
  Entscheid öffnet sich der nächste.
- Erfassen am Rechner: Bild links, Formular rechts, Konto/KST klappen als
  Suchliste auf. Favorit lässt sich im Formular übernehmen (Foto bleibt).
- User behalten Kontierung und PDF-Export (Olis Entscheid).
- Verlauf: Admin alles, Projektleiter/Supervisor ihre KST bzw. Konten und
  eigene Belege. Braucht **`supabase/verlauf-pruefer.sql`** (ohne: Prüfer
  sehen keinen Verlauf, Listen zeigen E-Mail statt Name). Lokal gegen
  Postgres geprüft.

Nächste Schritte: SQL im Test-Projekt ausführen, Oli testet unter `/test/`
(Teststand = Arbeitsbranch), danach „schleifen" und live.

### Erste Runde Anpassungen (12.10.2026, nach Olis Test)

- **User** haben keine Übersicht mehr — nur Meine Belege und Favoriten
  (Handy: Belege · Kamera · Profil). Damit auch kein PDF/CSV-Export für User.
- **Meine Belege** (alle Rollen): Kacheln Belege (Summe + Anzahl),
  User-Zahlungen (gesamt / genehmigt), Offene Punkte, Erledigt — antippen
  filtert; dazu eigener Filter mit Suche. Aufgaben-Karten mit antippbaren Belegen.
- **„Vorauskasse" heisst jetzt „User-Zahlung"** (App, PDF, CSV, Fehlertexte).
  In der Datenbank bleibt `zahlart = 'vorkasse'`.
- Belege heissen nach der **KST** („Gurtenfestival 2026 2601"), das Konto
  steht klein darunter. Kontierung: Konto nur Nummer, Bezeichnung = KST-Name
  und die Kommentare der Belege (nur in der App — PDF/CSV unverändert).
- **Kommentar** je Beleg (freiwillig), durchsuchbar, im CSV als letzte Spalte.
- **PDF-Belege** zeigen die erste Seite als Vorschau (pdf.js, wie im Export).
- **Übersicht** (PL/Supervisor/Admin): ohne MwSt-Kachel; Karten Nach KST,
  Nach Person, Freigaben offen, Export. Handy: Export vor der Kontierung,
  „Offen" blendet Export/Kontierung aus und springt zur Liste.
- **Prüfen** bei Kreditkarte/Bar: Betrag, MwSt, Datum korrigierbar
  (`beleg_korrigieren`); eine offene Korrektur wird vor dem Entscheid gespeichert.
- **Eigene KST**: Wer selbst zuständig ist (PL/Supervisor, Admin immer),
  bekommt „Speichern und genehmigen".
- **Supervisor × Personen**: deren User-Zahlungen warten auf den Supervisor
  (Tabelle `spesen_zuweisung_person`, beim Benutzer zuweisen).
- **Zeitraum speichern** (bis drei je Person) als Schnellwahl — nutzt wieder
  `spesen_periode`.
- PDF: rechts oben je Beleg „genehmigt: Name / Datum".
- Texte: „x Freigaben offen" statt „x warten auf dich".

SQL dafür: **`supabase/kommentar-korrektur-personen.sql`** (nach
`verlauf-pruefer.sql`). Lokal gegen Postgres geprüft.

### Geräte (13.10.2026)

- Verwaltung → **Geräte** (nur Admin): Gerät anlegen, benennen, einer KST
  zuweisen; „Steht in der Auswahl" aus = nicht mehr wählbar. Löschen geht
  nur, solange kein Beleg daran hängt.
- Erfassen: bei **Kreditkarte** auf eine KST mit Geräten erscheint „Gerät".
  Eines → vorgewählt; mehrere → muss gewählt werden. Bar/User-Zahlung: kein Gerät.
- Übersicht: Filter „Gerät" (PL, Supervisor, Admin) — Export (PDF/CSV) folgt
  dem Filter, Titel und Dateiname nennen das Gerät. CSV hat die neue Spalte
  „Gerät Kreditkarte" (die alte Spalte „Gerät" ist weiterhin die E-Mail).
- In der Datenbank heisst es `spesen_zahlgeraet` / `spesen_beleg.zahlgeraet_id`,
  weil `spesen_beleg.geraet` schon die E-Mail der erfassenden Person ist.
- SQL: **`supabase/geraete.sql`** (nach `kommentar-korrektur-personen.sql`).
  Ohne die Datei läuft die App weiter, nur ohne Geräte.

## Umstieg auf React (12.10.2026)

Die App war noch nicht im produktiven Einsatz — darum jetzt umgestellt statt
später. Die Oberfläche ist in `web/` mit React + TypeScript neu gebaut, die
Abläufe 1:1 aus der alten Fassung übernommen. Datenbank, SQL und Edge
Functions bleiben unverändert.

Geprüft: derselbe Ablauf (anmelden, Listen, erfassen mit Foto, prüfen und
teilweise genehmigen, Zuweisung anlegen) in alter und neuer Fassung gegen
eine nachgebildete Supabase — gleiche Bildschirme, gleiche Datenbank-Aufrufe.

Seit 12.10. ist React auch die echte App (`/`, Live-Datenbank); `/test/`
läuft mit der Testdatenbank. Die alte Fassung ist aus dem Repo entfernt.
GitHub Pages steht auf „GitHub Actions" (von Oli umgestellt).

Zurück zur alten Fassung jederzeit möglich: Commit `85fe211`.

**Offen für die Live-Datenbank:** `etappe1-status.sql`, `etappe2-freigabe.sql`
und die Edge Function `benutzer` sind dort noch nicht eingespielt. Bis dahin
funktioniert in der echten App das Freigeben nicht (Fehlermeldung), alles
andere schon. Bestehende Belege erscheinen danach als „erfasst".

## Live (spesen.tit-pit.ch)

Läuft auf dem Live-Projekt `ieziwunnhyoiacleyspw`. Seit 09.10. live:

- Technische Korrekturen (Token-Erneuerung, verwaiste Uploads, gesperrtes
  Löschen erkennen, CSV-Maskierung, Datumsfeld, Service Worker)
- Filter auf Konto/KST zeigt bei aufgeteilten Belegen nur den passenden Anteil
- PDF-Kontierung mit Spalte „Bezahlt"
- supabase-js fest auf 2.117.2, Zugangsdaten in `konfig.js`
- Auftragsnummern (KST) aus laufendem **und** ganzem Vorjahr

Der Umbau auf Rollen und Freigaben ist **noch nicht live**.

## Test (spesen.tit-pit.ch/test/)

Läuft auf dem eigenen Projekt `jqegbngpuflymvpuvvvf` („Spesentool-Test",
eigene Organisation, Free-Plan). Einrichtung: `claude/testumgebung.md`.

Gebaut in `test/`, Plan und Entscheide in `claude/spesen-umbau-rollen-freigabe.md`:

- **Etappe 1** — Status am Beleg, „Zur Prüfung freigeben", Sammelfreigabe,
  eingereichte Belege nur lesbar, Statusfilter. SQL: `supabase/etappe1-status.sql`
- **Etappe 2 + 4** — Rollen User/Projektleiter/Supervisor/Admin, „Prüfung
  einrichten" je User, Zuweisungen (Projektleiter × KST, Supervisor × Konto),
  Reiter „Freigabe", Entscheide je Zahlungsart, Teilgenehmigung mit Betrag und
  Kommentar, Umkontieren, Stempel in App und PDF, Protokoll `spesen_verlauf`,
  Export mit gebuchtem Betrag. SQL: `supabase/etappe2-freigabe.sql`,
  Edge Function `supabase/functions/benutzer/index.ts` geändert.

Lokal gegen Postgres und im Browser mit Beispieldaten getestet, danach von
Oli in der Testdatenbank durchgeklickt (12.10.: „sieht schon ganz gut aus").

## Nächste Schritte

0. **Aussehen** — umgebaut (siehe oben), Oli testet unter `/test/`, dann
   weiter schleifen.

1. ~~SQL Etappe 1+2 und Function `benutzer` im Test-Projekt~~ — erledigt.
2. ~~Freigaben in `/test/` testen~~ — erledigt (alte Fassung, 12.10.).
3. `verlauf-pruefer.sql`, `kommentar-korrektur-personen.sql`, `geraete.sql` und `kst-auswahl.sql` im Test-Projekt ausführen, Edge Function `auftragsnummern` im Test-Projekt deployen (Oli).
4. Offen: **Etappe 3** (Karten je Kostenstelle) — vor oder nach dem Live-Gang.
5. **Live-Gang**, alles auf einmal, in dieser Reihenfolge:
   1. **`supabase/live-gang.sql`** im Live-Projekt ausführen — enthält
      etappe1, etappe2, verlauf-pruefer, kommentar-korrektur-personen,
      geraete und kst-auswahl in einer Transaktion (lokal gegen schema.sql
      zweimal hintereinander geprüft)
   2. Edge Functions `auftragsnummern` und `benutzer` im Live-Projekt deployen
   3. Claude merged den Pull Request (Arbeitsbranch → `main`)
   4. Rollen und Zuweisungen in der echten App setzen (sonst läuft alles
      ohne Prüfung durch)
   5. `supabase/schema.sql` auf den neuen Stand bringen

Die App läuft mit dem neuen SQL weiter — die Reihenfolge SQL vor App
ist deshalb gefahrlos.

## Arbeitsweise

- Claude baut auf dem Arbeitsbranch und zeigt ihn unter `/test/` (Workflow
  von Hand starten, „Teststand" = Branch). `/` bleibt dabei aus `main`.
  Oli testet. Erst auf Olis „live" geht es per Pull Request nach `main`.
- Datenbankänderungen als `.sql`-Datei: erst Test, nach OK Live.
