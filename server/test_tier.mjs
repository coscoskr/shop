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
const r0 = await call('adminLogin', 'admin', 'Passw0rd!'); const tk = r0.result.token;
DB['商品'].push({ id: 'P2', name: '氣墊', categories: '', sale_type: '預購', price: 599, stock: null, arrival: '', on_sale: 'Y', specs: 'A|B', tiers: '2=525' });
const L = (oid, pid, q, u, sp) => DB['訂單明細'].push({ id: NEXT++, order_id: oid, product_id: pid, product_name: '氣墊', qty: q, unit_price: u, line_total: u * q, arrival_status: '待到貨', sale_type: '預購', ship_id: '', spec: sp });
const O = (id) => DB['訂單'].find(x => x.order_id === id), Ln = (oid, pid) => DB['訂單明細'].find(x => x.order_id === oid && x.product_id === pid);
DB['訂單'].push({ order_id: 'T1', ordered_at: '2026-12-24 10:00:00', name: '張', phone: '0934', status: '已下訂', subtotal: 599, shipping: 0, credit_used: 0, total: 599, line_id: 'U1' });
L('T1', 'P2~A', 1, 599, 'A');
let r = await call('adminEditLineFull', tk, 'T1', 'P2~A', { qty: 2, unit: 599, keep: true });
ok(r.ok && Ln('T1','P2~A').unit_price == 525 && O('T1').subtotal == 1050, '1→2 tier 525: ' + (r.error || Ln('T1','P2~A').unit_price + ' ' + O('T1').subtotal));
r = await call('adminEditLineFull', tk, 'T1', 'P2~A', { qty: 1, unit: 525, keep: true });
ok(r.ok && Ln('T1','P2~A').unit_price == 599 && O('T1').subtotal == 599, '2→1 back 599: ' + (r.error || Ln('T1','P2~A').unit_price));
L('T1', 'P2~B', 1, 599, 'B'); O('T1').subtotal = 1198;
r = await call('adminEditLineFull', tk, 'T1', 'P2~A', { qty: 2, unit: 599, keep: true });
ok(r.ok && Ln('T1','P2~A').unit_price == 525 && Ln('T1','P2~B').unit_price == 525 && O('T1').subtotal == 1575, 'sibling repriced: ' + (r.error || Ln('T1','P2~B').unit_price + ' ' + O('T1').subtotal));
r = await call('adminEditLineFull', tk, 'T1', 'P2~A', { qty: 3, unit: 500, keep: true });
ok(r.ok && Ln('T1','P2~A').unit_price == 500, 'manual price kept: ' + Ln('T1','P2~A').unit_price);
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
