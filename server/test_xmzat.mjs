import * as code from './code.js';
import { TABLES, createRuntime } from './adapter.js';
import { execute } from './core.js';
const INT = new Set(['stock','qty','used','usage_limit','item_count','valid_days']);
const DB = {}; Object.keys(TABLES).forEach(n => DB[n] = []); let NEXT = 1; const KV = new Map(); let txCount = 0;
const tname = (tbl) => Object.keys(TABLES).find(k => TABLES[k].table === tbl);
const fakeDb = { async withTx(fn) { txCount++; return fn({
  async loadAll() { const td = {}; for (const n in TABLES) { const t = TABLES[n]; td[n] = DB[n].map(r => { const o = {}; for (const k in r) { const v = r[k]; o[k] = (v !== null && typeof v === 'number' && t.numSet.has(k) && !INT.has(k)) ? String(v) : v; } return o; }); } return { tableData: td, kv: KV, props: {} }; },
  async commit(ops) { for (const o of ops) { const n = tname(o.table), t = TABLES[n], rows = DB[n];
    if (o.kind === 'delete') { const i = rows.findIndex(r => String(r[o.pkcol]) === String(o.pk)); if (i >= 0) rows.splice(i, 1); }
    else if (o.kind === 'update') Object.assign(rows.find(r => String(r[o.pkcol]) === String(o.pk)), o.rec);
    else { const r = { ...o.rec }; if (t.hasId) r.id = NEXT++; rows.push(r); } } },
}); } };
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
// 以模組方式(嚴格模式)直接種入初始資料
{ const rt = createRuntime({ H: code.H, tableData: Object.fromEntries(Object.keys(TABLES).map(n => [n, []])), kv: KV, props: {}, fetchMap: {} });
  Object.assign(globalThis, rt.globals); code.__reset(); code.INTERNAL.setup(); code.INTERNAL.saveAdmin_('admin', '管理員', 'Passw0rd!', true);
  for (const o of rt.collectOps()) { const n = tname(o.table), t = TABLES[n]; const r = { ...o.rec }; if (t.hasId) r.id = NEXT++; DB[n].push(r); } }
const call = async (fn, ...args) => { const { body } = await execute({ fn, args, db: fakeDb, env: {} }); return body; };
const lg = await call('adminLogin', 'admin', 'Passw0rd!'); const tk = lg.result.token;
DB['商品'].push({ id: 'P9', name: '聖誕盲包', categories: '聖誕專區/大禮包', sale_type: '現貨', price: 1999, stock: 10, arrival: '', on_sale: 'Y', specs: '' });
const sent = () => (DB['設定'].find(x => x.key === '聖誕專區上線通知') || {}).value || '';
let r = await call('xmzTick'); ok(r.ok && !r.result.done && !sent(), 'no schedule → nothing');
r = await call('adminXmasSchedule', tk, '2020-01-01 12:00'); ok(!r.ok, 'past time rejected: ' + r.error);
r = await call('adminXmasSchedule', tk, '2099-12-01T12:00'); ok(r.ok && r.result.at === '2099-12-01 12:00', 'schedule saved');
r = await call('adminSettings', tk); ok(r.ok && r.result.xmz.at === '2099-12-01 12:00', 'settings shows at');
r = await call('xmzTick'); ok(!r.result.done && !sent(), 'before time → nothing');
DB['設定'].find(x => x.key === '聖誕專區預約上線').value = '2020-01-01 12:00';
r = await call('xmzTick'); ok(r.ok && r.result.done && /開放/.test(sent()), 'time passed → launched: ' + sent());
const s1 = sent(); r = await call('xmzTick'); ok(r.result.done && sent() === s1, 'second tick no repeat');
r = await call('adminXmasSchedule', tk, '2099-12-01 12:00'); ok(!r.ok, 'cannot schedule after launch');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
