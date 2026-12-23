// The answers to "how did you find us?" in the order form, in the order they are shown, and the words the admin reads.
// The server checks them against HOW in server/api/_lib/partners.js.
import { msg } from './i18n.js';

export const SOURCES = [
  ['streamer', msg('Da una live o da uno streamer')],
  ['social', msg('Da un video su TikTok, Instagram o YouTube')],
  ['discord', msg('Da Discord')],
  ['friend', msg('Me ne ha parlato un amico')],
  ['search', msg('Cercando su internet')],
  ['again', msg('Ho già ordinato qui')],
  ['other', msg('Altro')],
];
export const SOURCE_LABEL = Object.fromEntries(SOURCES);
export const NAMED = ['streamer', 'social'];   // the answers that ask for a name too
