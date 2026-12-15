// The game speaks English and Spanish. The language is settled once, when the
// page loads: ?lang=en|es in the address, then the player's last choice, then
// the browser's language. Changing it reloads the page, so every module can
// pick its strings when it loads.
//
// Strings sit next to the code that uses them, Spanish first:
//   tr("Despegar", "Launch")
const STORAGE_KEY = "last-loop-lang";
export const LANGUAGES = ["en", "es"];

function readStored() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    return null;
  }
}

function detectLanguage() {
  // Outside a browser (tests, the server) the game keeps its original Spanish.
  if (typeof window === "undefined" || typeof navigator === "undefined") return "es";
  const fromUrl = new URLSearchParams(window.location.search).get("lang");
  if (LANGUAGES.includes(fromUrl)) return fromUrl;
  const stored = readStored();
  if (LANGUAGES.includes(stored)) return stored;
  const preferred = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const tag of preferred) {
    const base = String(tag || "").slice(0, 2).toLowerCase();
    if (LANGUAGES.includes(base)) return base;
  }
  return "en";
}

export const LANG = detectLanguage();
export const isEnglish = LANG === "en";

export function tr(es, en) {
  return isEnglish ? en : es;
}

// A decimal with the separator readers expect: 1.6 in English, 1,6 in Spanish.
export function formatDecimal(value, digits = 1) {
  const text = value.toFixed(digits);
  return isEnglish ? text : text.replace(".", ",");
}

export function setLanguage(lang) {
  if (!LANGUAGES.includes(lang) || lang === LANG) return;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch (error) {
    // Without storage the address carries the choice instead.
  }
  const url = new URL(window.location.href);
  url.searchParams.set("lang", lang);
  window.location.assign(url.toString());
}

if (typeof document !== "undefined") {
  document.documentElement.lang = LANG;
}
