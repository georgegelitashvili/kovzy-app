import { languageList } from "../components/languages";

/** API flags arrive as 1/0, true/false or "1"/"0" depending on the server. */
const isTruthyFlag = (value) =>
  value === true || value === 1 || value === "1" || value === "true";

/** True when the app ships a dictionary for this language code. */
export const isSupportedLanguage = (code) =>
  typeof code === "string" && Object.prototype.hasOwnProperty.call(languageList, code);

/**
 * The domain's languages the app can actually show: enabled ones with a
 * bundled dictionary, codes lower-cased. Falls back to every enabled language
 * when none is supported, so the language id can still be resolved.
 */
export const usableLanguages = (list) => {
  if (!Array.isArray(list)) return [];

  const normalized = list
    .filter((lang) => lang && typeof lang.lang === "string")
    .map((lang) => ({ ...lang, lang: lang.lang.toLowerCase() }));
  // Older backends don't send `enabled`: treat those languages as enabled.
  const enabled = normalized.filter((lang) => lang.enabled === undefined || isTruthyFlag(lang.enabled));
  const supported = enabled.filter((lang) => isSupportedLanguage(lang.lang));

  return supported.length > 0 ? supported : enabled;
};

/**
 * The language to use for a domain: the saved choice when it still belongs to
 * this domain and is available, otherwise the domain's default, otherwise the
 * first supported language, otherwise English.
 */
export const pickLanguage = (list, savedLang, keepSaved) => {
  const available = list.filter((lang) => isSupportedLanguage(lang.lang));

  if (keepSaved && savedLang && available.some((lang) => lang.lang === savedLang)) {
    return savedLang;
  }

  const fallback = available.find((lang) => isTruthyFlag(lang.default)) ?? available[0];
  return fallback ? fallback.lang : "en";
};

/** The language's id for API requests: the matching one, else the default, else the first. */
export const resolveLanguageId = (list, code) => {
  if (!Array.isArray(list) || list.length === 0) return null;
  const match = list.find((lang) => String(lang.lang).toLowerCase() === code)
    ?? list.find((lang) => isTruthyFlag(lang.default))
    ?? list[0];
  return match?.id ?? null;
};
