// Languages. The texts are written in Italian in the code and used as the key: t('Accedi') gives 'Accedi'
// on the Italian pages and whatever lib/messages/en.json says on the English ones. Italian lives at /, English
// at /en. To add a language: a new file in lib/messages, its code in LANGS, and the maps below.
// tests/i18n.test.js fails when a text used in the code has no translation.
export const LANGS = ['it', 'en'];

const LOCALE = { it: 'it-IT', en: 'en-IE' };

// Marks a text that is translated later (labels kept in a list); does nothing by itself.
export const msg = text => text;

export function makeT(dict) {
  const t = (text, vars) => {
    const s = (dict && dict[text]) || text;
    return vars ? s.replace(/\{(\w+)\}/g, (all, k) => (k in vars ? String(vars[k]) : all)) : s;
  };
  // A message that came from the server: known as a whole, or a known start followed by a detail ("…: detail").
  t.error = text => {
    const s = String(text || '');
    if (!dict || dict[s]) return t(s);
    const i = s.indexOf(': ');
    return i > 0 && dict[s.slice(0, i)] ? dict[s.slice(0, i)] + s.slice(i) : s;
  };
  // A text with links or bold in it: t.rich("Leggi i <a>Termini</a>", { a: (text, key) => <a key={key}>{text}</a> })
  t.rich = (text, tags) => t(text).split(/(<\w+>.*?<\/\w+>)/).filter(Boolean).map((part, i) => {
    const m = /^<(\w+)>(.*)<\/\1>$/.exec(part);
    return m && tags[m[1]] ? tags[m[1]](m[2], i) : part;
  });
  return t;
}

// The address of a page in a language: '/account' → '/en/account', '/#price' → '/en#price'.
export const hrefIn = lang => path => {
  if (lang === 'it') return path;
  if (path === '/') return `/${lang}`;
  return `/${lang}${path.startsWith('/#') ? path.slice(1) : path}`;
};

const formats = {};
export function euro(lang, value, whole = false) {
  const key = lang + whole;
  formats[key] = formats[key] || new Intl.NumberFormat(LOCALE[lang], {
    style: 'currency', currency: 'EUR', ...(whole ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}),
  });
  return formats[key].format(value);
}

export const shortDate = (lang, iso) => (iso
  ? new Date(iso).toLocaleString(lang === 'it' ? 'it-IT' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

// 'Platino II' → 'Platinum II': only the tier's name is translated.
export function rankName(t, label) {
  const [, tier, level] = /^(.*?)( I{1,3})?$/.exec(label);
  return t(tier) + (level || '');
}

// Orders are saved with an Italian title ("Boost Platino II → Diamante III, 2v2 (Priorità)", see
// server/api/_lib/order.js). This shows it in the reader's language.
export function orderTitle(t, title) {
  const m = /^Boost (.+?) → (.+?), (\dv\d)(?: \((.+)\))?$/.exec(title || '');
  if (!m) return t(title || '');
  const extras = m[4] ? ` (${m[4].split(', ').map(x => t(x)).join(', ')})` : '';
  return `Boost ${rankName(t, m[1])} → ${rankName(t, m[2])}, ${m[3]}${extras}`;
}
