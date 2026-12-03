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
const Z = '聖誕專區/500元交換禮物';
DB['商品'].push({ id: 'P1', name: '咖啡', categories: '其他,' + Z, sale_type: '現貨', price: 500, stock: 10, arrival: '', on_sale: 'Y', specs: '' });
DB['商品'].push({ id: 'P2', name: '一般', categories: '其他', sale_type: '現貨', price: 500, stock: 10, arrival: '', on_sale: 'Y', specs: '' });
DB['活動'].push({ activity_id: 'A001', name: '聖誕交換禮物97折', starts: '2020-01-01', ends: '2099-12-31', scope: '類別', scope_value: Z, levels: '', type: '折數', value: 97, min_spend: 0, trigger: '下單', valid_days: 0, enabled: 'Y' });
const clr = () => { for (const k of [...KV.keys()]) if (String(k).includes('shop1')) KV.delete(k); };
let r = await call('getShop'); ok(!r.result.products.find(p => p.id === 'P1').sale, 'before launch: no sale shown');
r = await call('quote', '', [{ id: 'P1', qty: 1 }], 0, ''); ok(r.result.discount === 0, 'before launch: no discount at checkout ' + r.result.discount);
r = await call('getShopPreview', tk); ok(r.result.products.find(p => p.id === 'P1').sale && r.result.products.find(p => p.id === 'P1').sale.price === 485, 'preview shows 485');
DB['設定'].push({ key: '聖誕專區上線通知', value: 'x' }); clr();
r = await call('getShop'); const p1 = r.result.products.find(p => p.id === 'P1'), p2 = r.result.products.find(p => p.id === 'P2');
ok(p1.sale && p1.sale.price === 485 && p1.sale.pct === 97 && !p2.sale, 'after launch sale: ' + JSON.stringify(p1.sale));
r = await call('quote', '', [{ id: 'P1', qty: 2 }, { id: 'P2', qty: 1 }], 0, ''); ok(r.result.discount === 0 && r.result.sub === 1470 && r.result.total === 1470, 'checkout uses sale price: ' + JSON.stringify([r.result.discount, r.result.total, r.result.dname]));
r = await call('adminSaveCode', tk, { code: 'lovecos', type: '百分比', value: 5, note: 't', limit: '', min: '', start: '', end: '' });
ok(r.ok, 'code saved ' + (r.error||''));
r = await call('quote', '', [{ id: 'P1', qty: 2 }, { id: 'P2', qty: 1 }], 0, 'lovecos');
// 970 + 500 = 1470 (after sale), 95折 → 74 ; discount 30+74=104 ; total 1500-104
ok(r.result.sub === 1470 && r.result.discount === 74 && r.result.total === 1396 && r.result.dname === '折扣碼 lovecos', 'stack: ' + JSON.stringify([r.result.discount, r.result.total, r.result.dname]));
r = await call('quote', '', [{ id: 'P2', qty: 1 }], 0, 'lovecos');
ok(r.result.discount === 25 && r.result.dname === '折扣碼 lovecos', 'code only: ' + JSON.stringify([r.result.discount, r.result.dname]));
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
