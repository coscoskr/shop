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
DB['商品'].push({ id: 'P9', name: '聖誕盲包', categories: '', sale_type: '現貨', price: 990, stock: 10, arrival: '', on_sale: 'Y', specs: '' });
DB['設定'].push({ key: '限購 P9', value: '1' });
let r = await call('getShop'); const p9 = (r.result.products || []).find(p => p.id === 'P9'); ok(p9 && p9.limit === 1, 'shop shows limit: ' + (p9 && p9.limit));
r = await call('placeOrder', { email: 'a@b.co', name: '王', phone: '0912345678', items: [{ id: 'P9', qty: 2 }] }); ok(!r.ok && /每人限購 1 件/.test(r.error), 'qty 2 blocked: ' + r.error);
r = await call('placeOrder', { email: 'a@b.co', name: '王', phone: '0912345678', items: [{ id: 'P9', qty: 1 }] }); ok(r.ok, 'qty 1 ok: ' + (r.error || ''));
r = await call('placeOrder', { email: 'a@b.co', name: '王', phone: '0912-345-678', items: [{ id: 'P9', qty: 1 }] }); ok(!r.ok && /已經訂過 1 件/.test(r.error), 'second order same phone blocked: ' + r.error);
r = await call('placeOrder', { email: 'c@b.co', name: '李', phone: '0987654321', items: [{ id: 'P9', qty: 1 }] }); ok(r.ok, 'other person ok: ' + (r.error || ''));
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
