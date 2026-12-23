#!/usr/bin/env node
// Read-only export of the database to one JSON file: npm run backup
// Supabase's free plan has no automatic backups, so run this now and then (and before anything risky) and
// keep the file somewhere private. It holds customers' emails and orders: it is in .gitignore, never commit it,
// and delete old copies you no longer need. Needs SUPABASE_URL and SUPABASE_SECRET_KEY in the environment.
const fs = require('node:fs');
const path = require('node:path');

// the third value marks a table older installs may not have yet (the audit log, the chat and the streamer links came with later updates)
const TABLES = [['profiles', 'created_at'], ['orders', 'number'], ['order_events', 'id'], ['audit_log', 'id', 'optional'],
  ['order_messages', 'id', 'optional'], ['order_reads', 'order_id.asc,user_id', 'optional'],
  ['partners', 'created_at.asc,id', 'optional'], ['partner_payouts', 'id', 'optional']];

async function exportAll({ url, key, fetchFn = fetch, pageSize = 1000 }) {
  const out = { exported_at: new Date().toISOString(), tables: {} };
  for (const [table, order, optional] of TABLES) {
    const rows = [];
    for (let offset = 0, pages = 0; ; offset += pageSize) {
      if (++pages > 10000) throw new Error(`${table}: more than 10000 pages, stopping`);   // never loop forever on a misbehaving server
      const r = await fetchFn(`${url}/rest/v1/${table}?select=*&order=${order}.asc&limit=${pageSize}&offset=${offset}`, {
        headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20000),
      });
      if (r.status === 404 && optional && offset === 0) break;   // not created yet: nothing to export
      if (!r.ok) throw new Error(`${table}: the database answered ${r.status}`);
      const page = await r.json();
      rows.push(...page);
      if (page.length < pageSize) break;
    }
    out.tables[table] = rows;
  }
  return out;
}

async function main() {
  const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, ''), key = process.env.SUPABASE_SECRET_KEY || '';
  if (!url || !key) { console.error('Set SUPABASE_URL and SUPABASE_SECRET_KEY first (see .env.example).'); process.exit(1); }
  const data = await exportAll({ url, key });
  const dir = path.join(process.cwd(), 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `aerial-${data.exported_at.slice(0, 10)}.json`);
  fs.writeFileSync(file, JSON.stringify(data, null, 2), { mode: 0o600 });
  console.log(`Saved ${file}`);
  for (const [t, rows] of Object.entries(data.tables)) console.log(`  ${t}: ${rows.length} rows`);
}

module.exports = { exportAll };
if (require.main === module) main().catch(e => { console.error(e.message); process.exit(1); });
