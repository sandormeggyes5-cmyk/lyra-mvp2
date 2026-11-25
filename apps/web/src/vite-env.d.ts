/// <reference types="vite/client" />

interface ImportMetaEnv {
  // Kontakt-E-Mail für „Hilfe & Kontakt“. Leer → E-Mail-Links werden ausgeblendet.
  readonly VITE_SUPPORT_EMAIL?: string;
}
