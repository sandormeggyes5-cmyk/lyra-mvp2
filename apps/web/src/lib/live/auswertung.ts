import {
  FENSTER_GROESSE, KOERPER_PUNKTE, RUMPF_TOLERANZ_GRAD,
  aktiveRegeln, ausreichendSichtbar, benoetigtePunkte, bewerteDehnung, bewerteHaltung, bewerteWiederholung,
  erkenneLage, glaetten, inZone, lagePasst, markierteIndizes, messeAlle, punktIndex, pruefeRegeln,
  rumpfVektor, winkelAnPunkt, winkelZwischenVektoren,
  type Bewertung, type BewegungsPhase, type KonfigV1Halten, type KonfigV1Wiederholung, type KonfigV2, type Punkt, type UebungsKonfig,
} from './bewertung.ts';

// Verarbeitet ein Kamerabild nach dem anderen (Ergebnis von MediaPipe) und
// liefert, was angezeigt bzw. gesagt werden soll. Ohne React – der Zustand
// liegt hier statt in Hooks, damit die Kamera-Schleife nie veraltete Werte sieht.

export interface Momentaufnahme {
  bewertung: Bewertung;
  /** Geglätteter Messwert (Grad bzw. m) oder null */
  wert: number | null;
  /** Wiederholungen seit Start (gesamt) */
  wiederholungen: number;
  /** Durchgehend korrekt gehaltene Sekunden (Halten/Dehnung) */
  haltSekunden: number;
  /** Hervorgehobene Verbindungen (Index-Paare) */
  markiert: [number, number][];
  rumpfAbweichung: boolean;
}

const VERDECKT = 'Gelenk verdeckt – bitte anders zur Kamera stellen.';
const KEINE_PERSON = 'Keine Person erkannt.';

export class LiveAuswertung {
  private fenster: number[] = [];
  private geglaettet: number | null = null;
  private phase: BewegungsPhase = { stand: 'ruhe', zielErreichtImZyklus: false, wiederholungen: 0 };
  private haltSekunden = 0;
  private letzteHaltMessung: number | null = null;
  private rumpfBasis: { x: number; y: number; z: number } | null = null;

  constructor(private konfig: UebungsKonfig | null, private nurValidierte = false) {}

  get wiederholungen(): number {
    return this.phase.wiederholungen;
  }

  /** Haltezeit für den nächsten Satz neu starten */
  neuerSatz(): void {
    this.haltSekunden = 0;
    this.letzteHaltMessung = null;
  }

  /** Neue Kamerasitzung: Referenzhaltung des Rumpfs neu aufnehmen */
  neueSitzung(): void {
    this.rumpfBasis = null;
    this.fenster = [];
    this.geglaettet = null;
  }

  verarbeite(bild: Punkt[] | undefined, welt: Punkt[] | undefined, jetztMs: number): Momentaufnahme {
    const k = this.konfig;
    if (!bild || !welt) {
      this.verwerfen();
      this.rumpfBasis = null;
      return this.aufnahme({ status: 'neutral', text: KEINE_PERSON }, null, [], false);
    }

    const rumpf = k?.rumpfCheck ? this.pruefeRumpf(bild, welt) : false;

    // Spiegel-Modus ohne Formprüfung: nur „ganzer Körper im Bild?“
    if (!k) {
      const ok = ausreichendSichtbar(KOERPER_PUNKTE.map((i) => bild[i]));
      return this.aufnahme(
        ok
          ? { status: 'gut', text: 'Gut im Bild – mach die Bewegung wie der Avatar.' }
          : { status: 'neutral', text: 'Stell dich so hin, dass dein ganzer Körper im Bild ist.' },
        null, [], false,
      );
    }

    if (k.version === 2) return this.verarbeiteV2(k, bild, welt, jetztMs, rumpf);

    const seite = this.seiteV1(k, bild, welt);
    const idx = k.landmarks.map((n) => punktIndex(n, seite)) as [number, number, number];
    if (!ausreichendSichtbar(idx.map((i) => bild[i]))) {
      this.verwerfen();
      return this.aufnahme({ status: 'neutral', text: VERDECKT }, null, [], rumpf);
    }
    const roh = winkelAnPunkt(welt[idx[0]], welt[idx[1]], welt[idx[2]]);
    if (roh === null) return this.aufnahme({ status: 'neutral', text: VERDECKT }, null, [], rumpf);
    this.schiebe(roh);
    const b = k.typ === 'wiederholung'
      ? bewerteWiederholung(this.fenster, this.geglaettet, k, this.phase)
      : bewerteHaltung(this.fenster, k);
    this.zaehleHalten(k.typ, b, jetztMs);
    return this.aufnahme(b, this.geglaettet, markierteIndizes(k, seite), rumpf);
  }

  private verarbeiteV2(k: KonfigV2, bild: Punkt[], welt: Punkt[], jetztMs: number, rumpf: boolean): Momentaufnahme {
    // Ausgangsstellung nur in Ruhe prüfen: am tiefsten Punkt einer Kniebeuge
    // sieht die Haltung sonst wie „Sitzen“ aus und würde verworfen.
    if (this.phase.stand === 'ruhe' && !lagePasst(erkenneLage(welt), k.lage)) {
      this.verwerfen();
      return this.aufnahme({ status: 'neutral', text: k.textLage ?? 'Bitte in die Ausgangsstellung gehen.' }, null, [], rumpf);
    }
    const { seite, werte } = messeAlle(welt, k);
    const punkte = seite === 'beide'
      ? [...new Set([...benoetigtePunkte(k, 'L'), ...benoetigtePunkte(k, 'R')])]
      : benoetigtePunkte(k, seite);
    if (!ausreichendSichtbar(punkte.map((i) => bild[i]))) {
      this.verwerfen();
      return this.aufnahme({ status: 'neutral', text: VERDECKT }, null, [], rumpf);
    }
    const markiert = markierteIndizes(k, seite);

    if (k.typ === 'dehnung') {
      const b = bewerteDehnung(werte, k, aktiveRegeln(k.schluesselpose, this.nurValidierte));
      this.zaehleHalten('dehnung', b, jetztMs);
      return this.aufnahme(b, null, markiert, rumpf);
    }

    const roh = werte[k.zaehler!];
    if (roh === null || roh === undefined) {
      this.verwerfen();
      return this.aufnahme({ status: 'neutral', text: VERDECKT }, null, [], rumpf);
    }
    this.schiebe(roh);
    let b = bewerteWiederholung(this.fenster, this.geglaettet, {
      ruhe: k.ruhe!, ziel: k.ziel!, textGut: k.textGut,
      textUnvollstaendig: k.textUnvollstaendig ?? '', textZuNiedrig: k.textZuNiedrig ?? '', textZuHoch: k.textZuHoch ?? '',
    }, this.phase);
    // Formregeln haben Vorrang vor der Zyklus-Bewertung; gezählt wird trotzdem.
    const regel = pruefeRegeln(werte, aktiveRegeln(k.regeln, this.nurValidierte), this.phase.stand);
    if (regel) b = { status: 'falsch', text: regel.text, regel };
    return this.aufnahme(b, this.geglaettet, markiert, rumpf);
  }

  /** V1: bei Halten die besser sichtbare Seite, bei Wiederholungen die Seite, die sich bewegt */
  private seiteV1(k: KonfigV1Wiederholung | KonfigV1Halten, bild: Punkt[], welt: Punkt[]): 'L' | 'R' {
    const sicht = (sd: 'L' | 'R') => k.landmarks.reduce((acc, n) => acc + (bild[punktIndex(n, sd)]?.visibility ?? 0), 0);
    const sl = sicht('L');
    const sr = sicht('R');
    if (k.typ === 'halten' || Math.abs(sl - sr) > 0.6) return sl > sr ? 'L' : 'R';
    const abweichung = (sd: 'L' | 'R') => {
      const [a, b, c] = k.landmarks.map((n) => welt[punktIndex(n, sd)]);
      const w = winkelAnPunkt(a, b, c);
      if (w === null) return -1;
      return inZone(w, k.ruhe) ? 0 : Math.abs(w - (k.ruhe.min + k.ruhe.max) / 2);
    };
    return abweichung('L') > abweichung('R') ? 'L' : 'R';
  }

  private pruefeRumpf(bild: Punkt[], welt: Punkt[]): boolean {
    if (!ausreichendSichtbar([bild[11], bild[12], bild[23], bild[24]])) return false;
    const v = rumpfVektor(welt);
    if (this.rumpfBasis === null) {
      this.rumpfBasis = v;
      return false;
    }
    const abw = winkelZwischenVektoren(v, this.rumpfBasis);
    return abw !== null && abw > RUMPF_TOLERANZ_GRAD;
  }

  private schiebe(roh: number) {
    this.fenster.push(roh);
    if (this.fenster.length > FENSTER_GROESSE) this.fenster.shift();
    this.geglaettet = glaetten(this.geglaettet, roh);
  }

  private verwerfen() {
    this.fenster = [];
    this.geglaettet = null;
    this.haltSekunden = 0;
    this.letzteHaltMessung = null;
  }

  /** Haltezeit läuft nur, solange die Position durchgehend korrekt ist. */
  private zaehleHalten(typ: string, b: Bewertung, jetztMs: number) {
    if (typ === 'wiederholung') return;
    if (b.status === 'gut') {
      if (this.letzteHaltMessung !== null) {
        const delta = (jetztMs - this.letzteHaltMessung) / 1000;
        if (delta > 0 && delta < 1) this.haltSekunden += delta;
      }
      this.letzteHaltMessung = jetztMs;
    } else {
      this.haltSekunden = 0;
      this.letzteHaltMessung = null;
    }
  }

  private aufnahme(bewertung: Bewertung, wert: number | null, markiert: [number, number][], rumpfAbweichung: boolean): Momentaufnahme {
    return {
      bewertung,
      wert,
      wiederholungen: this.phase.wiederholungen,
      haltSekunden: this.haltSekunden,
      markiert,
      rumpfAbweichung,
    };
  }
}

/** Zählt die Übung Wiederholungen (true) oder Haltezeit (false)? */
export function zaehltWiederholungen(k: UebungsKonfig | null): boolean {
  return !k || k.typ === 'wiederholung';
}
