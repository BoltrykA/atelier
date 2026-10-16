import en from './locales/en.js';
import fr from './locales/fr.js';
import es from './locales/es.js';
import de from './locales/de.js';
import it from './locales/it.js';
import pt from './locales/pt.js';

export const LANGUAGE_KEY = 'atelier.language';
export const DEFAULT_LOCALE = 'en';
export const languages = Object.freeze({
  en: 'English', fr: 'Français', es: 'Español',
  de: 'Deutsch', it: 'Italiano', pt: 'Português',
});
export const catalogs = {en, fr, es, de, it, pt};

export function normalizeLocale(value) {
  const language = typeof value === 'string' ? value.toLowerCase().split(/[-_]/)[0] : '';
  return Object.hasOwn(languages, language) ? language : DEFAULT_LOCALE;
}

// Do not infer the initial language from the browser: English is the product default.
export function readLocale(storage) {
  try { return normalizeLocale(storage.getItem(LANGUAGE_KEY)); }
  catch { return DEFAULT_LOCALE; }
}

export function createTranslator(language) {
  const locale = normalizeLocale(language);
  const messages = catalogs[locale];
  const plurals = new Intl.PluralRules(locale);
  return (key, parameters = {}) => {
    let resolved = key;
    if (typeof parameters.count === 'number' && Object.hasOwn(en, `${key}.other`)) {
      const category = plurals.select(parameters.count);
      resolved = Object.hasOwn(messages, `${key}.${category}`) ? `${key}.${category}` : `${key}.other`;
    }
    const message = Object.hasOwn(messages, resolved) ? messages[resolved]
      : Object.hasOwn(en, resolved) ? en[resolved] : key;
    return message.replace(/\{(\w+)\}/g, (token, name) =>
      Object.hasOwn(parameters, name) ? String(parameters[name]) : token);
  };
}

export function weekdayNames(locale, width = 'short') {
  const formatter = new Intl.DateTimeFormat(normalizeLocale(locale), {weekday: width});
  // January 4, 2026 is a Sunday. Keep numeric weekday IDs independent of locale.
  return Array.from({length: 7}, (_, day) => formatter.format(new Date(2026, 0, 4 + day, 12)));
}
