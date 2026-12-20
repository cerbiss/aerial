// The read-only export script: pages through every table and stops when something is wrong.
const test = require('node:test');
const assert = require('node:assert/strict');
const { FakeSupabase } = require('./fake-supabase.js');
const { exportAll } = require('../scripts/backup.js');

test('exports every row of every table, in pages', async () => {
  const fake = new FakeSupabase().install();
  const ids = ['a', 'b', 'c'].map(n => fake.addUser({ email: `${n}@example.com`, name: n }));
  ids.forEach((id, i) => { const o = fake.addOrder({ user_id: id }); fake.tables.order_events.push({ id: i + 1, order_id: o.id, type: 'created' }); });
  fake.addOrder({ user_id: ids[0] }); fake.addOrder({ user_id: ids[1] });
  const out = await exportAll({ url: 'https://fake.supabase.co', key: 'sb_secret_test', pageSize: 2 });   // 5 orders → three pages
  assert.equal(out.tables.profiles.length, 3);
  assert.equal(out.tables.orders.length, 5);
  assert.equal(out.tables.order_events.length, 3);
  assert.deepEqual(out.tables.orders.map(o => o.number), [1, 2, 3, 4, 5]);
  assert.match(out.exported_at, /^\d{4}-\d\d-\d\dT/);
});

test('a wrong key fails loudly instead of writing an empty backup', async () => {
  new FakeSupabase().install();
  await assert.rejects(exportAll({ url: 'https://fake.supabase.co', key: 'nope' }), /profiles: the database answered 401/);
});

test('the audit log is exported when it exists, and skipped (not an error) on a database that has not got it yet', async () => {
  const fake = new FakeSupabase().install();
  const id = fake.addUser({ email: 'a@example.com', name: 'a' });
  fake.tables.audit_log.push({ id: 1, actor_id: id, action: 'set_role', target_id: id, data: {} });
  assert.equal((await exportAll({ url: 'https://fake.supabase.co', key: 'sb_secret_test' })).tables.audit_log.length, 1);
  delete fake.tables.audit_log;   // an older database: the table is missing (404)
  const out = await exportAll({ url: 'https://fake.supabase.co', key: 'sb_secret_test' });
  assert.deepEqual(out.tables.audit_log, []);
  assert.equal(out.tables.profiles.length, 1);
});
