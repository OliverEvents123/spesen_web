// kasse.tsx
// Rolle „Kasse“ (und Admin): Bar-Belege nach der Prüfung mit dem Rückgeld
// abstimmen und in DocuWare einpflegen. Vier Reiter:
//   In Prüfung    — erfasst, eingereicht, zur Besprechung: nur ansehen.
//   Abstimmen     — geprüft, noch nicht abgestimmt. Je Person mit Summe
//                   (zum Abgleich mit dem Rückgeld). Anhaken → „Mit Rückgeld
//                   abgestimmt“.
//   Für DocuWare  — abgestimmt, noch nicht eingepflegt. Anhaken → PDF / CSV
//                   der Auswahl → „Als im DocuWare markieren“ (mit Datum).
//   Im DocuWare   — nach Tag des Einpflegens, je Person; Export je Tag,
//                   einzeln zurücknehmbar.
// Filter: Person und Zeitraum (bei „Im DocuWare“ der Tag des Einpflegens,
// sonst das Belegdatum). Gleicher Aufbau wie User-Zahlungen (zahlungen.tsx).

import { S } from "../zustand";
import { istBreit, chfLang, kurzDatum, langDatum, buchungsBetrag, heute } from "../grundlagen";
import {
  personName, nachPerson, barPasst, barInPruefung, barAbzustimmen, barFuerDocuware, barImDocuware
} from "../daten";
import { Seite } from "./rahmen";
import { Ico, Knopf, Hinweis, StatusMarke, BetragZelle, Reiterleiste, belegKopf, belegText } from "./bausteine";

const anzahlText = (n: number) => n === 1 ? "1 Beleg" : `${n} Belege`;
const summe = (l: any[]) => l.reduce((t, b) => t + buchungsBetrag(b), 0);
const gewaehlt = (b: any) => S.bAuswahl.includes(String(b.id));
const gefiltert = () => !!(S.bPerson || S.bVon || S.bBis);

// Ein Beleg. wahl: mit Kästchen — die ganze Zeile hakt an. Ungesteuerte
// Kästchen, die über key neu entstehen, wenn sich die Auswahl ändert.
function Zeile({ b, wahl, rechts }: { b: any; wahl?: boolean; rechts?: any }) {
  const inhalt = <>
    {wahl && <input type="checkbox" defaultChecked={gewaehlt(b)} key={gewaehlt(b) ? "ja" : "nein"}
                    data-feld="bwahl" data-id={b.id} aria-label={`${belegKopf(b)} anhaken`} />}
    <span className="mitte"><b>{belegKopf(b)}</b>
      <span className="kn mu">{kurzDatum(b.beleg_datum)} · {belegText(b)}</span>
      {b.kommentar && <span className="kn kommentar">„{b.kommentar}“</span>}</span>
    {b.datei_pfad && <button className="link kn" data-akt="belegAuf" data-p={b.datei_pfad}>Beleg</button>}
    <span className="seite"><BetragZelle b={b} /><StatusMarke b={b} kurz /></span>
    {rechts}
  </>;
  return wahl ? <label className={"zl zahlzeile" + (gewaehlt(b) ? " an" : "")}>{inhalt}</label>
              : <div className="zl zahlzeile">{inhalt}</div>;
}

// Kopf einer Person: Name, Anzahl, Summe — mit Kästchen für alle ihre Belege
function PersonKopf({ g, wahl }: { g: any; wahl?: boolean }) {
  const alle = g.belege.every(gewaehlt);
  const name = <b>{personName(g.person)}</b>;
  return (
    <div className="kartenkopf zahlkopf">
      {wahl
        ? <label className="zahlperson"><input type="checkbox" defaultChecked={alle} key={alle ? "ja" : "nein"}
                                               data-feld="bwahlp" data-p={g.person}
                                               aria-label={`Alle von ${personName(g.person)} anhaken`} />{name}</label>
        : <span className="zahlperson">{name}</span>}
      <span className="sub">{anzahlText(g.belege.length)} · <b className="mono">CHF {chfLang(g.summe)}</b></span>
    </div>);
}

// Filter: Person, bei „Im DocuWare“ der Tag, dazu von / bis
function Filter({ nachTag }: { nachTag: boolean }) {
  const personen = [...new Set<string>(S.bar.map((b) => b.geraet))]
    .sort((a, b) => personName(a).localeCompare(personName(b), "de"));
  const tage = [...new Set<string>(S.bar.filter(barImDocuware).map((b) => b.docuware_am))].sort().reverse();
  const tag = S.bVon && S.bVon === S.bBis ? S.bVon : "";
  const amTag = (t: string) => S.bar.filter((b) => b.docuware_am === t && (!S.bPerson || b.geraet === S.bPerson));
  return (
    <section className="karte innen zahlfilter">
      <label className="wz-feld"><span>Person</span>
        <select data-feld="bperson" defaultValue={S.bPerson} key={"p" + S.bPerson}>
          <option value="">Alle Personen</option>
          {personen.map((p) => <option key={p} value={p}>{personName(p)}</option>)}
        </select></label>
      {nachTag && tage.length > 0 &&
        <label className="wz-feld"><span>Eingepflegt am</span>
          <select data-feld="btag" defaultValue={tag} key={"t" + tag}>
            <option value="">Alle Tage</option>
            {tage.filter((t) => amTag(t).length).map((t) =>
              <option key={t} value={t}>{langDatum(t)} · CHF {chfLang(summe(amTag(t)))}</option>)}
          </select></label>}
      <label className="wz-feld"><span>{nachTag ? "Eingepflegt von" : "Belegdatum von"}</span>
        <input type="date" data-feld="bvon" defaultValue={S.bVon} key={"v" + S.bVon} /></label>
      <label className="wz-feld"><span>bis</span>
        <input type="date" data-feld="bbis" defaultValue={S.bBis} key={"b" + S.bBis} /></label>
      {gefiltert() && <button className="link" data-akt="bFilterWeg">Filter zurücksetzen</button>}
      {nachTag && !S.bVon && <span className="kn mu zahlhinweis">Zeigt die letzten 12 Monate — für ältere „Eingepflegt von“ früher setzen.</span>}
    </section>);
}

// Leiste über der Liste: Auswahl, Summe, Alle / Keine und die Knöpfe
function Leiste({ liste, hinweis, children }: { liste: any[]; hinweis: string; children: any }) {
  const auswahl = liste.filter(gewaehlt);
  return (
    <section className="karte innen zahlleiste">
      <span className="zahlwahl">{auswahl.length
        ? <span><b>{anzahlText(auswahl.length)} angehakt</b> · <b className="mono">CHF {chfLang(summe(auswahl))}</b></span>
        : <span className="mu">{hinweis}</span>}
        <span className="zahllinks">
          <button className="link" data-akt="bAlle" data-v="1" disabled={auswahl.length === liste.length}>Alle anhaken</button>
          {auswahl.length > 0 && <button className="link" data-akt="bAlle" data-v="0">Keine</button>}
        </span></span>
      {children}
    </section>);
}

const OhneSql = () => <Hinweis>Zum Abhaken zuerst <b>supabase/kasse.sql</b> im SQL Editor ausführen.</Hinweis>;

function JePerson({ liste, wahl, rechts }: { liste: any[]; wahl?: boolean; rechts?: (b: any) => any }) {
  return <>{nachPerson(liste).map((g) => (
    <section className="karte huelle" key={g.person}>
      <PersonKopf g={g} wahl={wahl} />
      {g.belege.map((b) => <Zeile b={b} wahl={wahl} key={b.id} rechts={rechts && rechts(b)} />)}
    </section>))}</>;
}

function Abstimmen({ liste }: { liste: any[] }) {
  if (!liste.length) return <div className="karte leer">{gefiltert() ? "Nichts abzustimmen für diesen Filter."
    : "Nichts abzustimmen. Geprüfte Bar-Belege erscheinen hier."}</div>;
  const n = liste.filter(gewaehlt).length;
  return <>
    {S.barDa
      ? <Leiste liste={liste} hinweis="Anhaken, was mit dem Rückgeld abgestimmt ist — einzeln, je Person oder alle.">
          <Knopf akt="bAbgestimmt" className="k1 klein" disabled={!n}>Mit Rückgeld abgestimmt</Knopf>
        </Leiste>
      : <OhneSql />}
    <JePerson liste={liste} wahl={S.barDa} />
  </>;
}

function FuerDocuware({ liste }: { liste: any[] }) {
  if (!liste.length) return <div className="karte leer">{gefiltert() ? "Nichts für diesen Filter."
    : "Nichts für DocuWare. Abgestimmte Bar-Belege erscheinen hier."}</div>;
  const n = liste.filter(gewaehlt).length;
  return <>
    <Leiste liste={liste} hinweis="Anhaken, PDF erstellen, in DocuWare einpflegen und dann abhaken.">
      <Knopf akt="bPdf" className="k2 klein fett" disabled={!n} title="PDF der angehakten Belege — Kontierung, Belegliste, Belege">
        <Ico n="runter" s={15} /> PDF der Auswahl</Knopf>
      <button className="k2 klein" data-akt="bCsv" disabled={!n}>CSV</button>
      <label className="wz-feld"><span>Eingepflegt am</span>
        <input type="date" defaultValue={S.bDatum || heute()} key={S.bDatum || "heute"} data-feld="bdatum" /></label>
      <Knopf akt="bDocuware" className="k1 klein" disabled={!n}>Als im DocuWare markieren</Knopf>
    </Leiste>
    <JePerson liste={liste} wahl rechts={(b) =>
      <button className="link kn" data-akt="bZurueck" data-id={b.id} data-s="abgestimmt_zurueck"
              title={b.kasse_von ? "Abgestimmt von " + personName(b.kasse_von) : undefined}>Zurücknehmen</button>} />
  </>;
}

// PDF (alle Belege) und CSV für einen Tag — ganz oder für eine Person
function ExportKnoepfe({ tag, person, klein }: { tag: string; person?: string; klein?: boolean }) {
  const daten = { "data-tag": tag, "data-p": person || "", "data-lauf": `bExport:${tag}:${person || ""}` };
  return (
    <span className="zahlexport">
      <Knopf akt="bExport" data-art="pdf" {...daten} className={klein ? "link kn" : "k2 klein fett"}
             title={`PDF — im DocuWare seit ${langDatum(tag)}${person ? ", " + personName(person) : ""}`}>
        {!klein && <Ico n="runter" s={15} />} PDF</Knopf>
      <button className={klein ? "link kn" : "k2 klein"} data-akt="bExport" data-art="csv" {...daten}>CSV</button>
    </span>);
}

function ImDocuware({ liste }: { liste: any[] }) {
  if (!liste.length) return <div className="karte leer">{gefiltert() ? "Nichts für diesen Filter." : "Noch nichts im DocuWare abgehakt."}</div>;
  const tage = [...new Set<string>(liste.map((b) => b.docuware_am))].sort().reverse();
  return <>{tage.map((tag) => {
    const amTag = liste.filter((b) => b.docuware_am === tag);
    return (
      <section className="karte huelle" key={tag}>
        <div className="kartenkopf zahltagkopf">
          <span><h2>Im DocuWare seit {langDatum(tag)}</h2>
            <span className="sub">{anzahlText(amTag.length)} · <b className="mono">CHF {chfLang(summe(amTag))}</b></span></span>
          <ExportKnoepfe tag={tag} />
        </div>
        {nachPerson(amTag).map((g) => <div key={g.person}>
          <div className="zahlunter"><b>{personName(g.person)}</b>
            <span className="zahlunterrechts"><ExportKnoepfe tag={tag} person={g.person} klein />
              <span className="mono">CHF {chfLang(g.summe)}</span></span></div>
          {g.belege.map((b) => <Zeile b={b} key={b.id}
            rechts={<button className="link kn" data-akt="bZurueck" data-id={b.id} data-s="docuware_zurueck"
                            title={b.docuware_von ? "Abgehakt von " + personName(b.docuware_von) : undefined}>
                      Zurücknehmen</button>} />)}
        </div>)}
      </section>);
  })}</>;
}

function InPruefung({ liste }: { liste: any[] }) {
  if (!liste.length) return <div className="karte leer">Keine Bar-Belege in Prüfung{gefiltert() ? " für diesen Filter" : ""}.</div>;
  return <>
    <Hinweis>Noch nicht geprüft (erfasst, eingereicht oder zur Besprechung) — erscheinen unter
      „Abstimmen“, sobald sie geprüft sind.</Hinweis>
    <JePerson liste={liste} />
  </>;
}

export function Kasse() {
  const pruefung = S.bar.filter((b) => barInPruefung(b) && barPasst(b));
  const abstimmen = S.bar.filter((b) => barAbzustimmen(b) && barPasst(b));
  const docuware = S.bar.filter((b) => barFuerDocuware(b) && barPasst(b));
  const erledigt = S.bar.filter((b) => barImDocuware(b) && barPasst(b, true));
  const reiter = S.bReiter || "abstimmen";
  const reiterListe = [
    { v: "pruefung", lab: "In Prüfung", n: pruefung.length },
    { v: "abstimmen", lab: "Abstimmen", n: abstimmen.length },
    ...(S.barDa ? [{ v: "docuware", lab: "Für DocuWare", n: docuware.length },
                   { v: "erledigt", lab: "Im DocuWare", n: erledigt.length }] : [])
  ];
  const [betrag, was] = reiter === "erledigt" ? [summe(erledigt), "im DocuWare"]
                      : reiter === "docuware" ? [summe(docuware), "für DocuWare"]
                      : reiter === "pruefung" ? [summe(pruefung), "in Prüfung"] : [summe(abstimmen), "abzustimmen"];
  const summeText = <><b>CHF {chfLang(betrag)}</b><span className="kn mu">{was}{S.bPerson ? " · " + personName(S.bPerson) : ""}</span></>;
  return (
    <Seite titel="Barbelege" sub="Kasse" pfad="Mit Rückgeld abstimmen und in DocuWare einpflegen" tab>
      {istBreit() ? <Reiterleiste f="bReiter" reiter={reiterListe} rechts={summeText} />
        : <><Reiterleiste f="bReiter" reiter={reiterListe} /><div className="summenzeile">{summeText}</div></>}
      <Filter nachTag={reiter === "erledigt"} />
      {reiter === "pruefung" && <InPruefung liste={pruefung} />}
      {reiter === "abstimmen" && <Abstimmen liste={abstimmen} />}
      {reiter === "docuware" && <FuerDocuware liste={docuware} />}
      {reiter === "erledigt" && <ImDocuware liste={erledigt} />}
    </Seite>);
}
