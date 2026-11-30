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
DB['商品'].push({ id: 'P9', name: '聖誕盲包', categories: '聖誕專區/大禮包', sale_type: '現貨', price: 1999, stock: 10, arrival: '', on_sale: 'Y', specs: '' });
DB['商品'].push({ id: 'P8', name: '一般', categories: '', sale_type: '現貨', price: 100, stock: 3, arrival: '', on_sale: 'Y', specs: '' });
let r = await call('getShop'); ok(!r.result.products.some(p => p.id === 'P9') && r.result.products.some(p => p.id === 'P8'), 'customer: xmas hidden, normal shown');
r = await call('getShopPreview', 'bad-token'); ok(!r.ok, 'bad token rejected: ' + r.error);
const lg = await call('adminLogin', 'admin', 'Passw0rd!'); const tk = lg.result.token;
r = await call('getShopPreview', tk); ok(r.ok && r.result.preview && r.result.products.some(p => p.id === 'P9') && r.result.products.some(p => p.id === 'P8'), 'admin preview sees xmas item');
r = await call('placeOrder', { email: 'a@b.co', name: '王', phone: '0912345678', items: [{ id: 'P9', qty: 1 }] }); ok(!r.ok, 'cannot order hidden item: ' + r.error);
r = await call('getShop'); ok(!r.result.products.some(p => p.id === 'P9'), 'customer still hidden after preview');
DB['商品'].push({ id: 'P7', name: '吊飾', categories: '玩偶/三麗鷗,聖誕專區/500元以下專區', sale_type: '現貨', price: 300, stock: 3, arrival: '', on_sale: 'Y', specs: '' });
for (const k of [...KV.keys()]) if (String(k).includes('shop1')) KV.delete(k); r = await call('getShop'); let p7 = r.result.products.find(p => p.id === 'P7'); ok(p7 && p7.cats.join() === '玩偶/三麗鷗', 'mixed item still sold, xmas cat hidden: ' + (p7 && p7.cats));
r = await call('getShopPreview', tk); p7 = r.result.products.find(p => p.id === 'P7'); ok(p7 && p7.cats.includes('聖誕專區/500元以下專區'), 'preview shows xmas cat');
r = await call('placeOrder', { email: 'x@b.co', name: '陳', phone: '0911111111', items: [{ id: 'P7', qty: 1 }] }); ok(r.ok, 'mixed item orderable: ' + (r.error || ''));
DB['設定'].push({ key: '聖誕專區上線通知', value: '2026-12-01 10:00' });
for (const k of [...KV.keys()]) if (String(k).includes('shop1')) KV.delete(k); r = await call('getShop'); p7 = r.result.products.find(p => p.id === 'P7'); ok(p7 && p7.cats.includes('聖誕專區/500元以下專區') && r.result.products.some(p => p.id === 'P9'), 'after launch: xmas cats + xmas-only items shown');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
