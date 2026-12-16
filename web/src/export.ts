// @ts-nocheck
// export.ts — 1:1 aus der alten export.js übernommen (PDF und CSV).
// Bibliotheken für PDF werden erst beim ersten Export vom CDN geladen.

// Erzeugt das Monats-PDF und die Buchungsliste als CSV.
// Aufbau des PDF: Seite 1 Kontierung, Seite 2 Belegliste, danach jeder Beleg.
//
// Jede Belegseite wird gleich aufgebaut: Kopfzeile mit den Eckdaten, darunter
// der Beleg eingepasst. Auch PDF-Belege werden eingebettet statt kopiert,
// damit die Kopfzeile nichts überdeckt.
// Verschlüsselte PDFs (Bankauszüge, viele Shop-Rechnungen) lassen sich nicht
// einbetten — ihre Datenströme sind unlesbar. Die werden gerendert.
// Mehrseitige PDF-Belege kommen ganz hinein, jede Seite mit eigener
// Nummer: Beleg 3.1, 3.2, 3.3 (einseitige bleiben „Beleg 3“).
// Auszahlung (User-Zahlungen, personen gesetzt): auf Seite 1 zusätzlich
// „Auszahlung je Person“, in der Belegliste die Person statt des Status,
// in der Kopfzeile jedes Belegs die Person.
// Kreditkartenabrechnung (karten gesetzt): wie die Abrechnung der Bank —
// auf Seite 1 die Zusammensetzung nach Konto und KST über alle Karten,
// darunter das Total je Karte, danach die Belegliste je Karte mit Total.

export const SpesenExport = (function () {

  const BREITE = 595.28, HOEHE = 841.89, RAND = 40;   // A4 hoch, in Punkt
  const ZAHLART = { karte:"Kreditkarte", bar:"Bar", vorkasse:"User-Zahlung" };
  const zahlartName = (z) => ZAHLART[z || "karte"] || z;
  const chf = (z) => Number(z).toFixed(2);
  const datumCH = (d) => new Date(d).toLocaleDateString("de-CH");
  const zeitCH  = (t) => new Date(t).toLocaleString("de-CH", { day:"2-digit", month:"2-digit",
                           year:"numeric", hour:"2-digit", minute:"2-digit" });

  // Die eingebaute PDF-Schrift kennt nur westeuropäische Zeichen. Ein Emoji im
  // Kommentar würde sonst das ganze PDF scheitern lassen.
  const pdfText = (t) => String(t ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[^\x20-\x7E\xA0-\xFF\u2013\u2014\u2018\u2019\u201A\u201C\u201D\u201E\u2022\u2026\u20AC]/gu, "?");

  // Was gebucht wird (bei Teilgenehmigung weniger als der Beleg)
  const gebucht = (b) => b.gebucht != null ? b.gebucht : parseFloat(b.betrag);

  // Stempel: wer hat wann wie entschieden
  function stempelText(b) {
    if (!b.entscheid_von) return "";
    const wer = b.entscheid_von === "automatisch" ? "ohne Prüfung durchgegangen"
                                                  : (b.statusText || b.status) + " durch " + b.entscheid_von;
    return wer + " · " + zeitCH(b.entscheid_am)
         + (b.entscheid_grund ? " · „" + b.entscheid_grund + "“" : "");
  }

  function skriptLaden(src) {
    return new Promise((ok, fehler) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = () => ok();
      s.onerror = () => fehler(new Error("Bibliothek konnte nicht geladen werden: " + src));
      document.head.appendChild(s);
    });
  }

  async function pdfLibLaden() {
    if (!window.PDFLib) await skriptLaden("https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js");
  }

  async function pdfJsLaden() {
    if (!window.pdfjsLib) {
      await skriptLaden("https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js");
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js";
    }
    return window.pdfjsLib;
  }

  async function seitenAlsBilder(puffer, skala) {
    const lib = await pdfJsLaden();
    const dok = await lib.getDocument({ data: puffer.slice(0) }).promise;
    const bilder = [];
    for (let i = 1; i <= dok.numPages; i++) {
      const seite = await dok.getPage(i);
      const sicht = seite.getViewport({ scale: skala || 2 });
      const c = document.createElement("canvas");
      c.width = Math.round(sicht.width); c.height = Math.round(sicht.height);
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height);
      await seite.render({ canvasContext: ctx, viewport: sicht }).promise;
      const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
      bilder.push(new Uint8Array(await blob.arrayBuffer()));
    }
    return bilder;
  }

  // Eine Seite eines geladenen PDFs als Bild in der gewünschten Breite
  async function seiteAlsBild(dok, nr, breite) {
    const seite = await dok.getPage(nr);
    const v1 = seite.getViewport({ scale: 1 });
    const sicht = seite.getViewport({ scale: breite / v1.width });
    const c = document.createElement("canvas");
    c.width = Math.round(sicht.width); c.height = Math.round(sicht.height);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height);
    await seite.render({ canvasContext: ctx, viewport: sicht }).promise;
    return c.toDataURL("image/jpeg", 0.85);
  }

  // Erste Seite eines PDFs als Bild (für die Vorschau in der App)
  async function ersteSeite(puffer, breite = 900) {
    const lib = await pdfJsLaden();
    const dok = await lib.getDocument({ data: puffer.slice(0) }).promise;
    return seiteAlsBild(dok, 1, breite);
  }

  // Vorschau mehrseitiger PDFs: die Seiten nacheinander als Bild, höchstens
  // "max" Stück. jeSeite(bilder, anzahl) kommt nach jeder fertigen Seite —
  // so steht die erste Seite schon da, während die übrigen noch laden.
  async function vorschauSeiten(puffer, breite = 900, max = 10, jeSeite) {
    const lib = await pdfJsLaden();
    const dok = await lib.getDocument({ data: puffer.slice(0) }).promise;
    const bilder = [];
    for (let nr = 1; nr <= Math.min(dok.numPages, max); nr++) {
      bilder.push(await seiteAlsBild(dok, nr, breite));
      if (jeSeite) jeSeite(bilder.slice(), dok.numPages);
    }
    return { bilder, anzahl: dok.numPages };
  }

  function speichern(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  // ---------- PDF ----------
  async function pdf({ sb, belege, gruppen, monat, titel, dateiname, fortschritt, personen = null, karten = null,
                       ueberschrift = null, personenTitel = "Auszahlung je Person" }) {
    await pdfLibLaden();
    const { PDFDocument, StandardFonts, rgb } = PDFLib;

    const doc   = await PDFDocument.create();
    const font  = await doc.embedFont(StandardFonts.Helvetica);
    const fett  = await doc.embedFont(StandardFonts.HelveticaBold);
    const grau  = rgb(0.42, 0.45, 0.50);
    const blau  = rgb(0.13, 0.35, 0.66);
    const linie = rgb(0.84, 0.86, 0.89);
    const text  = rgb(0.1, 0.24, 0.42);

    const nummeriert = belege.map((b, i) => ({ ...b, nr: i + 1 }));

    function zeile(seite, y, spalten, werte, schrift, groesse, farbe) {
      let x = RAND;
      spalten.forEach((sp, i) => {
        let t = pdfText(werte[i]);
        // zu lange Texte kürzen, damit nichts überlappt
        while (t && schrift.widthOfTextAtSize(t, groesse) > sp.w - 6) t = t.slice(0, -1);
        const b = schrift.widthOfTextAtSize(t, groesse);
        seite.drawText(t, { x: sp.re ? x + sp.w - b - 4 : x,
                            y, size: groesse, font: schrift, color: farbe || text });
        x += sp.w;
      });
    }

    // teil: bei mehrseitigen Belegen "1.1", "1.2" … statt nur "1"
    function kopfzeile(seite, b, teil) {
      const gekuerzt = Math.abs(gebucht(b) - parseFloat(b.betrag)) > 0.004;
      let t = `Beleg ${teil || b.nr} · ${datumCH(b.beleg_datum)} · Konto ${b.konto_nummer} · ` +
              `KST ${b.auftrag_nr} · MwSt ${b.mwst} % · ${zahlartName(b.zahlart)}` +
              (b.geraetName ? ` (${b.geraetName})` : "") + " · " +
              `CHF ${chf(gebucht(b))}` +
              (gekuerzt ? ` (von ${chf(b.betrag)})` : "") +
              (b.gesamtBetrag != null ? ` (Anteil von CHF ${chf(b.gesamtBetrag)})` : "") +
              (personen && b.personName ? ` · ${b.personName}` : "");
      t = pdfText(t);
      while (font.widthOfTextAtSize(t, 9) > BREITE - 2*RAND) t = t.slice(0, -1);
      seite.drawText(t, { x:RAND, y:HOEHE-RAND+4, size:9, font, color:grau });

      // Kurzer Stempel rechts oben: "genehmigt: Anna Keller / 07.10.2026"
      if (b.entscheid_von) {
        const wer = b.entscheid_von === "automatisch" ? "automatisch" : (b.entscheidName || b.entscheid_von);
        let k = pdfText(`${b.statusText || b.status}: ${wer} / ${datumCH(b.entscheid_am)}`);
        while (fett.widthOfTextAtSize(k, 9) > BREITE / 2) k = k.slice(0, -1);
        const kb = fett.widthOfTextAtSize(k, 9);
        seite.drawRectangle({ x:BREITE-RAND-kb-10, y:HOEHE-RAND-24, width:kb+10, height:14,
                              borderColor:blau, borderWidth:0.8, color:rgb(1, 1, 1) });
        seite.drawText(k, { x:BREITE-RAND-kb-5, y:HOEHE-RAND-20, size:9, font:fett, color:blau });
      }

      // Stempel unten auf der Seite
      let st = pdfText(stempelText(b));
      if (st) {
        while (font.widthOfTextAtSize(st, 8) > BREITE - 2*RAND) st = st.slice(0, -1);
        seite.drawText(st, { x:RAND, y:RAND-22, size:8, font:fett, color:blau });
      }
      seite.drawLine({ start:{x:RAND, y:HOEHE-RAND-6}, end:{x:BREITE-RAND, y:HOEHE-RAND-6},
                       thickness:0.5, color:linie });
    }

    // Ersatzseite, wenn keine Datei da ist oder sie nicht eingebettet werden kann
    function ersatzSeite(b, grund) {
      const p = doc.addPage([BREITE, HOEHE]);
      kopfzeile(p, b);

      const gekuerzt = Math.abs(gebucht(b) - parseFloat(b.betrag)) > 0.004;
      const kx = RAND + 40, kb = BREITE - 2*RAND - 80;
      const kh = gekuerzt ? 252 : 230, ky = HOEHE/2 - 110 - (kh - 230);
      p.drawRectangle({ x:kx, y:ky, width:kb, height:kh,
                        borderColor:linie, borderWidth:1.5, color:rgb(0.98,0.98,0.99) });
      p.drawText(grund, { x:kx + (kb - fett.widthOfTextAtSize(grund,17))/2,
                          y:ky + kh - 46, size:17, font:fett, color:blau });

      const daten = [
        ["Beleg-Nr.", String(b.nr)],
        ["Datum",     datumCH(b.beleg_datum)],
        ["Konto",     `${b.konto_nummer} ${b.bezeichnung || ""}`.trim()],
        ["Auftrag",   String(b.auftrag_nr)],
        ["MwSt",      `${b.mwst} %`],
        ["Bezahlt",   zahlartName(b.zahlart) + (b.geraetName ? " · " + b.geraetName : "")],
        ["Betrag",    `CHF ${chf(b.betrag)}`],
        ...(gekuerzt ? [["Gebucht", `CHF ${chf(gebucht(b))}`]] : [])
      ];
      let dy = ky + kh - 84;
      daten.forEach(([k, v]) => {
        p.drawText(k, { x:kx+26, y:dy, size:11, font, color:grau });
        p.drawText(pdfText(v), { x:kx+130, y:dy, size:12, font:fett, color:text });
        dy -= 22;
      });
    }

    // ===== Seite 1: Kontierung =====
    let s1 = doc.addPage([BREITE, HOEHE]);
    let y  = HOEHE - RAND - 10;

    s1.drawText(ueberschrift || (karten ? "Kreditkartenabrechnung" : personen ? "Auszahlung User-Zahlungen" : "Spesenabrechnung"),
                { x:RAND, y, size:20, font:fett, color:blau });
    y -= 22;
    s1.drawText(pdfText(titel), { x:RAND, y, size:11, font, color:grau });
    y -= 30;

    const tB = gruppen.reduce((t,g) => t+g.brutto, 0);
    const tS = gruppen.reduce((t,g) => t+g.steuer, 0);
    const tN = gruppen.reduce((t,g) => t+g.netto,  0);
    const tA = gruppen.reduce((t,g) => t+g.anzahl, 0);

    s1.drawRectangle({ x:RAND, y:y-6, width:BREITE-2*RAND, height:34, color:rgb(0.93,0.95,0.98) });
    s1.drawText(`${tA} Belege`, { x:RAND+12, y:y+6, size:12, font:fett, color:blau });
    const tot = `Total CHF ${chf(tB)}`;
    s1.drawText(tot, { x:BREITE-RAND-12-fett.widthOfTextAtSize(tot,14), y:y+4,
                       size:14, font:fett, color:blau });
    y -= 34;

    // Kreditkarten: zuerst die Zusammensetzung über alle Karten, danach je Karte
    if (karten && karten.length) {
      y -= 8;
      s1.drawText("Zusammensetzung nach Konto und KST (alle Karten)", { x:RAND, y, size:13, font:fett, color:blau });
      y -= 22;
    }

    // Gruppiert wird auch nach Zahlungsart — ohne die Spalte sähen zwei Zeilen gleich aus.
    const sp = [{ w:48 }, { w:84 }, { w:58 }, { w:40 }, { w:64 },
                { w:38, re:true }, { w:62, re:true }, { w:62, re:true }, { w:59, re:true }];
    zeile(s1, y, sp, ["Konto","Bezeichnung","Auftrag","MwSt","Bezahlt",
                      "Belege","Brutto","MwSt-Betrag","Netto"], fett, 9, grau);
    y -= 6;
    s1.drawLine({ start:{x:RAND,y}, end:{x:BREITE-RAND,y}, thickness:1, color:linie });
    y -= 16;

    for (const g of gruppen) {
      if (y < RAND + 60) { s1 = doc.addPage([BREITE,HOEHE]); y = HOEHE - RAND - 10; }
      zeile(s1, y, sp, [g.konto, g.bezeichnung || "", g.auftrag, g.satz + " %",
                        zahlartName(g.zahlart), g.anzahl, chf(g.brutto), chf(g.steuer), chf(g.netto)], font, 10);
      y -= 8;
      s1.drawLine({ start:{x:RAND,y}, end:{x:BREITE-RAND,y}, thickness:0.5, color:linie });
      y -= 16;
    }

    y -= 4;
    s1.drawRectangle({ x:RAND, y:y-6, width:BREITE-2*RAND, height:24, color:rgb(0.93,0.95,0.98) });
    zeile(s1, y, sp, ["Total","","","","", tA, chf(tB), chf(tS), chf(tN)], fett, 10);
    s1.drawText(`Erstellt am ${datumCH(new Date())}`,
                { x:RAND, y:RAND-12, size:8, font, color:grau });

    // Kreditkarten: Total je Karte — zum Abgleich mit der Abrechnung der Bank
    if (karten && karten.length) {
      y -= 44;
      if (y < RAND + 80 + karten.length * 24) { s1 = doc.addPage([BREITE,HOEHE]); y = HOEHE - RAND - 10; }
      s1.drawText("Je Karte", { x:RAND, y, size:13, font:fett, color:blau });
      y -= 22;
      const spK = [{ w:240 }, { w:150 }, { w:55, re:true }, { w:70, re:true }];
      zeile(s1, y, spK, ["Karte (Gerät)","KST der Karte","Belege","Total CHF"], fett, 9, grau);
      y -= 6;
      s1.drawLine({ start:{x:RAND,y}, end:{x:BREITE-RAND,y}, thickness:1, color:linie });
      y -= 16;
      for (const k of karten) {
        if (y < RAND + 40) { s1 = doc.addPage([BREITE,HOEHE]); y = HOEHE - RAND - 10; }
        zeile(s1, y, spK, [k.name, k.kst || "", k.anzahl, chf(k.betrag)], font, 10);
        y -= 8;
        s1.drawLine({ start:{x:RAND,y}, end:{x:BREITE-RAND,y}, thickness:0.5, color:linie });
        y -= 16;
      }
      y -= 4;
      s1.drawRectangle({ x:RAND, y:y-6, width:BREITE-2*RAND, height:24, color:rgb(0.93,0.95,0.98) });
      zeile(s1, y, spK, ["Total alle Karten","", karten.reduce((t,k)=>t+k.anzahl,0),
                         chf(karten.reduce((t,k)=>t+k.betrag,0))], fett, 10);
    }

    // Auszahlung: je Person, was überwiesen wurde
    if (personen && personen.length) {
      y -= 44;
      if (y < RAND + 80 + personen.length * 24) { s1 = doc.addPage([BREITE,HOEHE]); y = HOEHE - RAND - 10; }
      s1.drawText(personenTitel, { x:RAND, y, size:13, font:fett, color:blau });
      y -= 22;
      const spP = [{ w:330 }, { w:70, re:true }, { w:115, re:true }];
      zeile(s1, y, spP, ["Person","Belege","Betrag CHF"], fett, 9, grau);
      y -= 6;
      s1.drawLine({ start:{x:RAND,y}, end:{x:BREITE-RAND,y}, thickness:1, color:linie });
      y -= 16;
      for (const p of personen) {
        if (y < RAND + 40) { s1 = doc.addPage([BREITE,HOEHE]); y = HOEHE - RAND - 10; }
        zeile(s1, y, spP, [p.name, p.anzahl, chf(p.betrag)], font, 10);
        y -= 8;
        s1.drawLine({ start:{x:RAND,y}, end:{x:BREITE-RAND,y}, thickness:0.5, color:linie });
        y -= 16;
      }
      y -= 4;
      s1.drawRectangle({ x:RAND, y:y-6, width:BREITE-2*RAND, height:24, color:rgb(0.93,0.95,0.98) });
      zeile(s1, y, spP, ["Total", personen.reduce((t,p)=>t+p.anzahl,0),
                         chf(personen.reduce((t,p)=>t+p.betrag,0))], fett, 10);
    }

    // ===== Seite 2: Belegliste =====
    let s2 = doc.addPage([BREITE, HOEHE]);
    let z  = HOEHE - RAND - 10;
    s2.drawText(karten ? "Belegliste je Karte" : "Belegliste", { x:RAND, y:z, size:16, font:fett, color:blau });
    z -= 26;

    // Kreditkarten: je Karte ein Block wie auf der Abrechnung der Bank
    if (karten) {
      const spB = [{ w:26 }, { w:58 }, { w:90 }, { w:106 }, { w:54 }, { w:111 }, { w:70, re:true }];
      let nr = 0;
      for (const k of karten) {
        if (z < RAND + 90) { s2 = doc.addPage([BREITE,HOEHE]); z = HOEHE - RAND - 10; }
        s2.drawRectangle({ x:RAND, y:z-6, width:BREITE-2*RAND, height:22, color:rgb(0.93,0.95,0.98) });
        s2.drawText(pdfText(k.name + (k.kst ? "  ·  KST " + k.kst : "")), { x:RAND+6, y:z, size:11, font:fett, color:blau });
        z -= 24;
        zeile(s2, z, spB, ["Nr","Datum","Person","Konto","KST","Kommentar","Betrag"], fett, 8, grau);
        z -= 5;
        s2.drawLine({ start:{x:RAND,y:z}, end:{x:BREITE-RAND,y:z}, thickness:0.8, color:linie });
        z -= 14;
        for (const b of k.belege) {
          nr++;
          if (z < RAND + 40) { s2 = doc.addPage([BREITE,HOEHE]); z = HOEHE - RAND - 10; }
          zeile(s2, z, spB, [nr, datumCH(b.beleg_datum), b.personName || b.geraet,
                             `${b.konto_nummer} ${b.bezeichnung || ""}`.trim(),
                             b.auftrag_nr, b.kommentar || "", chf(b.betrag)], font, 9);
          z -= 7;
          s2.drawLine({ start:{x:RAND,y:z}, end:{x:BREITE-RAND,y:z}, thickness:0.4, color:linie });
          z -= 14;
        }
        const t = pdfText(`Total ${k.name}: CHF ${chf(k.betrag)}`);
        s2.drawText(t, { x:BREITE-RAND-4-fett.widthOfTextAtSize(t,10), y:z, size:10, font:fett, color:text });
        z -= 30;
      }
    } else {
      const spL = [{ w:30 }, { w:66 }, { w:48 }, { w:96 }, { w:60 }, { w:40 }, { w:96 }, { w:65, re:true }];
      zeile(s2, z, spL, ["Nr","Datum","Konto","Bezeichnung","KST","MwSt", personen ? "Person" : "Status","Gebucht"],
            fett, 9, grau);
      z -= 6;
      s2.drawLine({ start:{x:RAND,y:z}, end:{x:BREITE-RAND,y:z}, thickness:1, color:linie });
      z -= 16;

      for (const b of nummeriert) {
        if (z < RAND + 40) { s2 = doc.addPage([BREITE,HOEHE]); z = HOEHE - RAND - 10; }
        zeile(s2, z, spL, [b.nr, datumCH(b.beleg_datum), b.konto_nummer, b.bezeichnung || "",
                           b.auftrag_nr, b.mwst + " %",
                           personen ? (b.personName || b.geraet) : (b.statusText || zahlartName(b.zahlart)),
                           chf(gebucht(b))], font, 10);
        z -= 8;
        s2.drawLine({ start:{x:RAND,y:z}, end:{x:BREITE-RAND,y:z}, thickness:0.5, color:linie });
        z -= 16;
      }
    }

    // ===== Die Belege selbst =====
    const mitDatei = nummeriert.filter(b => b.datei_pfad);
    const urlVon = {};
    if (mitDatei.length) {
      const { data } = await sb.storage.from("belege")
        .createSignedUrls(mitDatei.map(b => b.datei_pfad), 900);
      (data || []).forEach(e => { if (e.signedUrl) urlVon[e.path] = e.signedUrl; });
    }

    const platzB = BREITE - 2*RAND;
    const platzH = HOEHE - 2*RAND - 26;

    async function bildSeite(bytes, istPng, b, teil) {
      const p = doc.addPage([BREITE, HOEHE]);
      kopfzeile(p, b, teil);
      const bild = istPng ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
      const f = Math.min(platzB / bild.width, platzH / bild.height);
      const w = bild.width * f, h = bild.height * f;
      p.drawImage(bild, { x:(BREITE-w)/2, y:RAND + (platzH-h)/2, width:w, height:h });
    }

    async function seiteEinbetten(quellSeite, b, teil) {
      const p = doc.addPage([BREITE, HOEHE]);
      kopfzeile(p, b, teil);
      const e = await doc.embedPage(quellSeite);
      const f = Math.min(platzB / e.width, platzH / e.height);
      const w = e.width * f, h = e.height * f;
      p.drawPage(e, { x:(BREITE-w)/2, y:RAND + (platzH-h)/2, width:w, height:h });
    }

    // Mehrseitiger Beleg: jede Seite eine eigene Nummer — Beleg 3.1, 3.2 …
    const teilNr = (b, s, anzahl) => anzahl > 1 ? `${b.nr}.${s + 1}` : "";
    let puffer;   // Datei des Belegs, der gerade drankommt
    const alsBilder = async (b) => {
      const bilder = await seitenAlsBilder(puffer, 2);
      for (let s = 0; s < bilder.length; s++) await bildSeite(bilder[s], false, b, teilNr(b, s, bilder.length));
    };

    let i = 0;
    for (const b of nummeriert) {
      i++;
      if (fortschritt) fortschritt(i, nummeriert.length);

      if (!b.datei_pfad) { ersatzSeite(b, "Kein Beleg hinterlegt"); continue; }
      const url = urlVon[b.datei_pfad];
      if (!url) { ersatzSeite(b, "Belegdatei nicht gefunden"); continue; }

      try { puffer = await (await fetch(url)).arrayBuffer(); }
      catch { ersatzSeite(b, "Belegdatei konnte nicht geladen werden"); continue; }

      const endung = (b.datei_pfad.split(".").pop() || "").toLowerCase();
      const seitenVorher = doc.getPageCount();

      try {
        if (endung === "pdf") {
          const quelle = await PDFDocument.load(puffer, { ignoreEncryption:true });
          const anzahl = quelle.getPageCount();

          if (quelle.isEncrypted) await alsBilder(b);
          else {
            const seiten = quelle.getPages();
            for (let s = 0; s < anzahl; s++) await seiteEinbetten(seiten[s], b, teilNr(b, s, anzahl));
          }
        } else {
          await bildSeite(new Uint8Array(puffer), endung === "png", b, "");
        }
      } catch (fehler) {
        // Halb eingebettet (eine spätere Seite scheiterte): die schon
        // angehängten Seiten wieder weg, sonst stünden sie doppelt drin.
        while (doc.getPageCount() > seitenVorher) doc.removePage(doc.getPageCount() - 1);
        let geschafft = false;
        if (endung === "pdf") {
          try { await alsBilder(b); geschafft = true; } catch { /* unten abfangen */ }
        }
        if (!geschafft) ersatzSeite(b, "Beleg konnte nicht eingebettet werden");
      }
    }

    const bytes = await doc.save();
    speichern(new Blob([bytes], { type:"application/pdf" }), dateiname || `Spesen_${monat}.pdf`);
  }

  // ---------- CSV ----------
  // Enthält ein Feld ; oder " oder einen Zeilenumbruch, kommt es in
  // Anführungszeichen — sonst verrutschen in Excel die Spalten.
  const csvFeld = (f) => {
    const t = String(f ?? "");
    return /[;"\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  };
  const csvSpeichern = (zeilen, dateiname) =>
    speichern(new Blob(["\uFEFF" + zeilen.join("\r\n")], { type:"text/csv;charset=utf-8" }), dateiname);

  // Einfache Liste als CSV: eine Kopfzeile, darunter die Zeilen
  // (z. B. die Bank-Datei der User-Zahlungen: Name, Valuta, Betrag).
  function liste({ kopf, zeilen, dateiname }) {
    csvSpeichern([kopf, ...zeilen].map((z) => z.map(csvFeld).join(";")), dateiname);
  }

  function csv({ belege, gruppen, monat, titel, dateiname, personen = null, karten = null,
                 ueberschrift = null, personenTitel = "Auszahlung je Person" }) {
    const z = [];
    const r = (...felder) => z.push(felder.map(csvFeld).join(";"));

    r(ueberschrift || (karten ? "Kreditkartenabrechnung" : personen ? "Auszahlung User-Zahlungen" : "Spesenabrechnung"), titel);
    r("");
    if (karten && karten.length) {
      r("JE KARTE");
      r("Karte (Gerät)","KST der Karte","Belege","Total");
      karten.forEach(k => r(k.name, k.kst || "", k.anzahl, chf(k.betrag)));
      r("Total alle Karten","", karten.reduce((t,k)=>t+k.anzahl,0), chf(karten.reduce((t,k)=>t+k.betrag,0)));
      r("");
    }
    r("KONTIERUNG");
    r("Konto","Bezeichnung","Auftrag","MwSt-Satz","Belege","Brutto","MwSt-Betrag","Netto");
    gruppen.forEach(g => r(g.konto, g.bezeichnung || "", g.auftrag, g.satz,
                           g.anzahl, chf(g.brutto), chf(g.steuer), chf(g.netto)));
    r("Total","","","",
      gruppen.reduce((t,g)=>t+g.anzahl,0),
      chf(gruppen.reduce((t,g)=>t+g.brutto,0)),
      chf(gruppen.reduce((t,g)=>t+g.steuer,0)),
      chf(gruppen.reduce((t,g)=>t+g.netto,0)));
    if (personen && personen.length) {
      r("");
      r(personenTitel.toUpperCase());
      r("Person","E-Mail","Belege","Betrag");
      personen.forEach(p => r(p.name, p.email || "", p.anzahl, chf(p.betrag)));
      r("Total","", personen.reduce((t,p)=>t+p.anzahl,0), chf(personen.reduce((t,p)=>t+p.betrag,0)));
    }
    r("");
    r("EINZELNE BELEGE");
    r("Nr","Datum","Konto","Bezeichnung","Auftrag","MwSt-Satz","Bezahlt mit","Betrag","Beleg","Gerät",
      "Status","Gebucht","Entschieden von","Entschieden am","Kommentar Entscheid","Kommentar Beleg",
      "Gerät Kreditkarte");
    belege.forEach((b, i) => r(i+1, datumCH(b.beleg_datum), b.konto_nummer, b.bezeichnung || "",
                               b.auftrag_nr, b.mwst, zahlartName(b.zahlart), chf(b.betrag),
                               b.datei_pfad ? "ja" : "fehlt", b.geraet,
                               b.statusText || "", chf(gebucht(b)), b.entscheid_von || "",
                               b.entscheid_am ? zeitCH(b.entscheid_am) : "", b.entscheid_grund || "",
                               b.kommentar || "", b.geraetName || ""));

    csvSpeichern(z, dateiname || `Spesen_${monat}.csv`);
  }

  return { pdf, csv, liste, ersteSeite, vorschauSeiten };
})();
