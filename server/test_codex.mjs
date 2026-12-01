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
DB['商品'].push({ id: 'P1', name: '包', categories: '精品/包包', sale_type: '現貨', price: 10000, stock: 5, arrival: '', on_sale: 'Y', specs: '' });
DB['商品'].push({ id: 'P2', name: '面膜', categories: '保養', sale_type: '現貨', price: 500, stock: 5, arrival: '', on_sale: 'Y', specs: '' });
let r = await call('adminSaveCode', tk, { code: 'XMAS80', type: '百分比', value: 20, note: 't', limit: 1, min: '', start: '', end: '', excl: '精品' });
ok(r.ok && r.result.find(c => c.code === 'XMAS80').excl === '精品', 'saved excl ' + (r.error || ''));
r = await call('quote', '', [{ id: 'P1', qty: 1 }, { id: 'P2', qty: 2 }], 0, 'XMAS80'); ok(r.result.discount === 200, 'only non-luxury discounted: ' + r.result.discount);
r = await call('quote', '', [{ id: 'P1', qty: 1 }], 0, 'XMAS80'); ok(r.result.discount === 0 && r.result.codeOk === false, 'luxury only: not usable');
r = await call('placeOrder', { name: '王', phone: '0912345678', email: 'a@b.co', items: [{ id: 'P2', qty: 1 }], code: 'XMAS80' }); ok(r.ok, 'order with code');
r = await call('quote', '', [{ id: 'P2', qty: 1 }], 0, 'XMAS80'); ok(r.result.discount === 0 && r.result.codeOk === false, 'limit 1 reached: ' + JSON.stringify([r.result.discount, r.result.codeOk]));
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
