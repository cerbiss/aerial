import EN from './messages/en.json';
import { makeT } from './i18n.js';

// The dictionaries, for server components only: a client component importing this would ship every language to
// everyone. Client components get theirs from <LangProvider> (see app/[lang]/layout.js).
const DICT = { it: null, en: EN };
export const dictOf = lang => DICT[lang] || null;
export const getT = lang => makeT(dictOf(lang));

// The two addresses of a page, for <link rel="canonical"> and hreflang.
export const alternates = (lang, path) => {
  const en = path === '/' ? '/en' : `/en${path}`;
  return { canonical: lang === 'en' ? en : path, languages: { it: path, en, 'x-default': path } };
};
