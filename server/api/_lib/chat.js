// The chat inside an order: the customer, the booster it is assigned to and the admins. Nobody else can read or
// write it, and a booster who is replaced loses access with the order. Messages are plain text and can only be
// added: the server has no permission to change or delete them (see supabase/schema.sql).
const db = require('./db.js');

const MAX = 1000;                   // characters in a message (the database checks it too)
const PAGE = 200;                   // messages returned at most
const OPEN = ['authorized', 'assigned', 'capturing', 'active'];
const AFTER_DONE_MS = 14 * 864e5;   // a completed order can still be discussed for two weeks

const eq = v => `eq.${v}`;
const inList = list => `in.(${list.join(',')})`;

// Which side of the chat this person is on, or null when it is none of their business.
function sideOf(order, profile) {
  if (order.user_id === profile.id) return 'customer';
  if (order.booster_id && order.booster_id === profile.id) return 'booster';
  return profile.role === 'admin' ? 'admin' : null;
}

function canWrite(order, now = Date.now()) {
  if (OPEN.includes(order.status)) return true;
  return order.status === 'completed' && !!order.completed_at && now - Date.parse(order.completed_at) < AFTER_DONE_MS;
}

// Text as typed, minus what has no business in a message: control and text-direction characters, broken
// emoji halves (the database refuses them) and walls of blank lines.
function clean(v) {
  if (typeof v !== 'string') return '';
  return v.toWellFormed().replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\n{3,}/g, '\n\n').trim();
}

// A chat is stored, so a password must never end up in it: "password: abc123", "la pass è Abc-123",
// "pwd=segreto", "password abc123". Talking about passwords is fine ("la password è cambiata"), and so is
// the Rocket Pass.
const SECRETS = [
  /(?:^|[^\p{L}])(?:password|passwd|pwd|psw)(?:\s+(?:è|e['’]|is))?\s*[:=]\s*\S{6,}/iu,
  /(?:^|[^\p{L}])(?<!rocket\s)(?:password|passwd|pass|pwd|psw)(?:\s+(?:è|e['’]|is))?(?:\s*[:=]\s*|\s+)(?=\S*\d)(?=\S*\p{L})\S{5,}/iu,
  /(?:^|[^\p{L}])(?<!rocket\s)(?:password|passwd|pass|pwd|psw)(?:\s+(?:è|e['’]|is)\s+|\s*[:=]\s*)(?=\S*[@#$%&*!?_+=.-][\p{L}\p{N}])\S{5,}/iu,
];
const looksSecret = text => SECRETS.some(re => re.test(text));

// The order and the side this person is on; null when it does not exist or is not theirs (the same answer).
async function orderFor(id, profile) {
  if (!db.isUuid(id)) return null;
  const [order] = await db.select('orders', { id: eq(id), select: 'id,number,user_id,booster_id,status,epic,completed_at', limit: '1' });
  const side = order && sideOf(order, profile);
  return side ? { order, side } : null;
}

// Who wrote it, as this side may see it. The booster knows the customer by their Epic name only: the name on
// the account can be the first half of an email address.
function author(order, side, senderId, people) {
  const p = people[senderId];
  if (senderId && senderId === order.user_id) return { from: 'customer', name: side === 'booster' || !p ? order.epic : p.display_name };
  if (p && p.role === 'admin' && senderId !== order.booster_id) return { from: 'admin', name: 'Aerial' };
  return { from: 'booster', name: p ? p.display_name : 'Booster' };
}

// Messages newer than `after`, oldest first; without it, the latest page.
async function list(order, side, profile, after) {
  const query = { order_id: eq(order.id), select: 'id,sender_id,body,created_at', order: 'id.desc', limit: String(PAGE) };
  if (after > 0) query.id = `gt.${after}`;
  const rows = (await db.select('order_messages', query)).reverse();
  const people = {};
  const ids = [...new Set([...rows.map(r => r.sender_id), order.booster_id].filter(Boolean))];
  if (ids.length) (await db.select('profiles', { id: inList(ids), select: 'id,display_name,role' })).forEach(p => { people[p.id] = p; });
  const booster = people[order.booster_id];
  return {
    booster: booster ? booster.display_name : null,
    messages: rows.map(r => ({ id: r.id, body: r.body, at: r.created_at, mine: r.sender_id === profile.id, ...author(order, side, r.sender_id, people) })),
  };
}

async function send(order, profile, body) {
  const [row] = await db.insert('order_messages', { order_id: order.id, sender_id: profile.id, body });
  return row;
}

// The latest message so far: decides whether a new one deserves a notification.
const lastOf = async order => (await db.select('order_messages', { order_id: eq(order.id), select: 'id,sender_id,created_at', order: 'id.desc', limit: '1' }))[0] || null;

// Remembers how far this person has read. A failure only costs a badge that stays on, so it is logged, not thrown.
async function markRead(order, profile, lastId) {
  try { await db.upsert('order_reads', ['order_id', 'user_id'], { order_id: order.id, user_id: profile.id, last_id: lastId }); }
  catch (e) { console.error('[chat] read mark', e.message); }
}

// How many messages from others each order holds that this person has not seen: { [orderId]: n }.
// null when the chat tables are not there yet (or do not answer), so the pages hide the chat instead of failing.
async function unread(profile, orderIds) {
  const ids = [...new Set(orderIds)], out = {};
  try {
    const parts = [];
    for (let i = 0; i < ids.length; i += 60) parts.push(ids.slice(i, i + 60));   // keep the URL short
    await Promise.all(parts.map(async part => {
      const [messages, reads] = await Promise.all([
        db.select('order_messages', { order_id: inList(part), select: 'id,order_id,sender_id', order: 'id.desc', limit: '1000' }),
        db.select('order_reads', { order_id: inList(part), user_id: eq(profile.id), select: 'order_id,last_id' }),
      ]);
      const seen = Object.fromEntries(reads.map(r => [r.order_id, Number(r.last_id)]));
      for (const m of messages) if (m.sender_id !== profile.id && Number(m.id) > (seen[m.order_id] || 0)) out[m.order_id] = (out[m.order_id] || 0) + 1;
    }));
    return out;
  } catch (e) {
    if (!(e instanceof db.DbError && e.status === 404)) console.error('[chat] unread', e.message);
    return null;
  }
}

// Adds `chat` (can it be opened) and `unread` to orders on their way to a page. Takes one or more lists and
// returns them in the same order, asking the database once for all.
async function decorate(profile, ...lists) {
  const n = await unread(profile, lists.flat().map(o => o.id));
  return lists.map(orders => orders.map(o => ({ ...o, chat: n !== null && o.status !== 'pending', unread: (n && n[o.id]) || 0 })));
}

module.exports = { MAX, sideOf, canWrite, clean, looksSecret, orderFor, list, send, lastOf, markRead, unread, decorate };
