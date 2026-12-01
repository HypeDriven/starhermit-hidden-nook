// Localization: the engine's string tables (assets/strings.json, generated from
// the browser build's tables: nine locales, English text as the key) in the
// interface language the runtime reports (the player's choice in Options ›
// Language, else the account's preferred language or the device's). The
// runtime's Options replaced the game's own Language setting (sh-language.js).
// Object names are composed in each language's word order (js/i18n.js,
// js/names.js). The account lines are the engine's `starhermit.*` keys.
import {files, preferences, strings} from "starhermit:engine";

// Locale tables are split per language. Only the player's fallback chain is
// parsed and kept (en-US first, so it remains the default). Other locales stay
// in the package until the language changes.
const __stringLocales = new Set<string>();
let __stringsBusy = false;
let __stringsWatching = false;
function loadGameStrings(dir: string): void {
  if (__stringsBusy) return;
  __stringsBusy = true;
  try {
    let tag = "en";
    try {
      const language = strings.language || preferences().language; // the game's own choice (setLanguage) first
      if (language) tag = language;
    } catch { /* preferences are not ready while the module is still loading */ }
    const want = stringLocalesFor(tag);
    const ordered = [...want.filter((locale) => locale === "en-US"), ...want.filter((locale) => locale !== "en-US")];
    const batch: { [locale: string]: unknown } = {};
    for (const locale of ordered) {
      if (__stringLocales.has(locale)) continue;
      const path = `${dir}/${locale}.json`;
      if (!files.exists(path)) continue;
      const table = files.readJson(path);
      if (!table || typeof table !== "object" || Array.isArray(table)) continue;
      batch[locale] = table;
    }
    const added = Object.keys(batch);
    if (added.length) {
      strings.load(batch);
      for (const locale of added) __stringLocales.add(locale);
    }
  } finally {
    __stringsBusy = false;
  }
  if (!__stringsWatching) {
    __stringsWatching = true;
    strings.onChange(() => loadGameStrings(dir));
  }
}
function stringLocalesFor(tag: string): string[] {
  const out: string[] = [];
  const add = (locale: string): void => { if (locale && !out.includes(locale)) out.push(locale); };
  const bits = tag.replace(/_/g, "-").split("-").filter(Boolean);
  const language = (bits[0] || "en").toLowerCase();
  const regionBit = bits.slice(1).find((part) => /^[A-Za-z]{2}$/.test(part) || /^\d{3}$/.test(part));
  const region = regionBit ? (/^\d{3}$/.test(regionBit) ? regionBit : regionBit.toUpperCase()) : "";
  add(region ? `${language}-${region}` : language);
  if (bits.length > 2) {
    add(bits.map((part, index) => index === 0 ? language : (/^[A-Za-z]{2}$/.test(part) ? part.toUpperCase() : part)).join("-"));
  }
  if (language === "en" && region && region !== "US" && region !== "CA") add("en-001");
  if (language === "en" && region && region !== "US") add("en-GB");
  if (language === "es" && region !== "ES") add("es-419");
  if (language === "es") add("es-ES");
  if (language === "fr") add("fr-FR");
  if (language === "fr" && region === "CA") add("fr-CA");
  if (language === "de") add("de-DE");
  if (language === "pt" && region !== "BR") add("pt-PT");
  if (language === "pt") add("pt-BR");
  if (language === "it") add("it-IT");
  if (language === "nl") add("nl-NL");
  if (language === "ja") add("ja-JP");
  if (language === "zh") {
    const traditional = region === "HK" || region === "TW" || region === "MO";
    add(traditional ? "zh-HK" : "zh-CN");
    if (!traditional) add("zh-SG");
  }
  if (language === "yue") add("yue-HK");
  if (language === "ru") add("ru-FI");
  add(language);
  add("en-US");
  return out;
}
import * as ui from "starhermit:ui";
import { I18n } from "./classic.ts";

loadGameStrings("assets/l10n/strings");
strings.defaultLocale = "en-US";
function apply(locale: string): void {
  I18n.setLocale(locale);
  ui.setLanguage(locale);
}
apply(strings.locale);
strings.onChange(apply);

/** fn() after the interface language changed. */
export function onLocaleChange(fn: () => void): void { strings.onChange(() => fn()); }

export type Vars = Record<string, string | number>;
/** Var values: '@obj:<English object name>', '@kind:<kind>' and '@t:<key>' render translated. */
function value(v: string | number): string {
  const s = String(v);
  if (s.startsWith("@obj:")) return I18n.objectName(s.slice(5));
  if (s.startsWith("@kind:")) return I18n.kindName(s.slice(6));
  if (s.startsWith("@t:")) return tr(s.slice(3));
  return s;
}
/** A game string by its English key in the player's language; `{name}` placeholders from vars
 * ('@obj:', '@kind:' and '@t:' values render translated). Text with no entry passes through. */
export function tr(key: string, vars?: Vars | null): string {
  const filled = vars ? Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, value(v)])) : undefined;
  if (strings.has(key)) return strings.t(key, filled);
  return key.replace(/\{(\w+)\}/g, (m, k: string) => filled?.[k] ?? m);
}
/** Marks an English key translated with tr() where it is shown. */
export const K = (s: string): string => s;
/** A scene object's name ("brass mug") in the player's language. */
export function objName(english: string): string { return I18n.objectName(english); }
/** An object kind's noun (the shape tag). */
export function kindName(kind: string): string { return I18n.kindName(kind); }

export type PlatformKey = "signIn" | "invite" | "inviteCopied" | "inviteLink" | "signedOut" | "leaderboardPosting" | "leaderboardRank" | "leaderboardPosted" | "leaderboardNotPosted";
/** An account line (the engine's `starhermit.*` strings) in the player's language. */
export function pt(key: PlatformKey, vars?: Vars): string { return strings.t(`starhermit.${key}`, vars); }
