// MediaPipe (@mediapipe/tasks-vision ≥ 1.0) schickt ungefragt Nutzungs-
// statistiken (Laufzeiten, Modelltyp) an https://odml.pa.googleapis.com/v1/log.
// Bilder sind nicht dabei – aber die IP-Adresse der Patient:in ginge an Google,
// ohne Rechtsgrundlage und ohne AVV. Deshalb fangen wir diese Anfragen im
// Browser ab, bevor sie das Gerät verlassen. Die Bibliothek wertet die Antwort
// als Fehler und stellt das Senden danach von selbst ein.

export const BLOCKIERTE_HOSTS = ['odml.pa.googleapis.com'];

export function istBlockiert(url: string): boolean {
  try {
    return BLOCKIERTE_HOSTS.includes(new URL(url, 'http://localhost').hostname);
  } catch {
    return false;
  }
}

let installiert = false;

export function blockiereTelemetrie(): void {
  if (installiert || typeof window === 'undefined') return;
  installiert = true;
  const original = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (istBlockiert(url)) return Promise.resolve(new Response(null, { status: 204 }));
    return original(input, init);
  };
}
