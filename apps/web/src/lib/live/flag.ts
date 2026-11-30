// Die kamerabasierte Live-Korrektur könnte rechtlich ein Medizinprodukt sein
// (MDR). Bis das geklärt ist, ist sie standardmäßig AUS und nur per
// VITE_ENABLE_LIVE_KORREKTUR=true einschaltbar (z. B. lokal für Demos).
export function isLiveKorrekturEnabled(): boolean {
  return import.meta.env.VITE_ENABLE_LIVE_KORREKTUR === 'true';
}
