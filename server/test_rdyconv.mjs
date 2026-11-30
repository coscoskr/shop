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
DB['商品'].push({ id: 'P1', name: '面膜', categories: '', sale_type: '預購', price: 410, stock: 1, arrival: '', on_sale: 'Y', specs: '' });
DB['商品_內部'] && DB['商品_內部'].push({ product_id: 'P1', cost: 246 });
DB['設定'].push({ key: '現貨 P1', value: JSON.stringify({ '': [[5, 246]] }) });
const base = { id: 'P1', name: '面膜', price: 410, cats: [], on: true, specs: [], cost: 246 };
let r = await call('adminSaveProduct', tk, { ...base, type: '現貨', stock: 1 });
let p = DB['商品'].find(x => x.id === 'P1'); const st = () => (DB['設定'].find(x => x.key === '現貨 P1') || {}).value;
ok(r.ok && p.sale_type === '現貨' && Number(p.stock) === 5 && st() === '{}', '預購→現貨 converts 5: stock=' + p.stock + ' rdy=' + st() + ' ' + (r.error || ''));
r = await call('adminDeleteProduct', tk, 'P1'); ok(!r.ok && /STOCKLEFT/.test(r.error), 'delete blocked: ' + r.error);
r = await call('adminBatchProducts', tk, ['P1'], 'delete'); ok(r.ok && r.result.left.length === 1 && DB['商品'].some(x => x.id === 'P1'), 'batch delete held');
r = await call('adminSaveProduct', tk, { ...base, type: '預購', stock: '', unlimited: true });
p = DB['商品'].find(x => x.id === 'P1'); ok(r.ok && p.sale_type === '預購' && /\[\[5/.test(st()), '現貨→預購 keeps 5 as ready: ' + st());
// spec product
DB['商品'].push({ id: 'P2', name: '吊飾', categories: '', sale_type: '預購', price: 300, stock: null, arrival: '', on_sale: 'Y', specs: 'A|B' });
DB['設定'].push({ key: '現貨 P2', value: JSON.stringify({ A: [[2, 100]], B: [[3, 100]] }) });
r = await call('adminSaveProduct', tk, { id: 'P2', name: '吊飾', price: 300, cats: [], on: true, specs: ['A', 'B'], type: '現貨', stock: '', unlimited: true });
p = DB['商品'].find(x => x.id === 'P2'); ok(r.ok && p.specs === 'A=2|B=3' && Number(p.stock) === 5, 'spec convert: ' + p.specs + ' / ' + p.stock + ' ' + (r.error || ''));
r = await call('adminBatchProducts', tk, ['P2'], 'delete', true); ok(r.ok && !DB['商品'].some(x => x.id === 'P2'), 'force delete works');
DB['商品'].push({ id: 'P3', name: '空的', categories: '', sale_type: '現貨', price: 1, stock: 0, arrival: '', on_sale: 'N', specs: '' });
r = await call('adminDeleteProduct', tk, 'P3'); ok(r.ok && !DB['商品'].some(x => x.id === 'P3'), 'no-stock delete normal');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
