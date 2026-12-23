'use client';
import { createContext, useContext, useMemo } from 'react';
import { euro, hrefIn, makeT, shortDate } from '../lib/i18n.js';

const build = (lang, dict) => ({
  lang,
  t: makeT(dict),
  href: hrefIn(lang),                              // href('/account') → the page in this language
  euro: (value, whole) => euro(lang, value, whole),
  money: cents => euro(lang, cents / 100),
  when: iso => shortDate(lang, iso),
});
const Ctx = createContext(build('it', null));

// The page's language for every client component below it. `dict` is null for Italian (the texts in the code).
export default function LangProvider({ lang, dict, children }) {
  const value = useMemo(() => build(lang, dict), [lang, dict]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useLang = () => useContext(Ctx);
