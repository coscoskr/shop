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
let call = async (fn, ...args) => { const { body } = await execute({ fn, args, db: fakeDb, env: {} }); return body; };
// 2026-12-03 起關閉遊客下單:測試裡沒帶 token 的下單,改用以電話區分的 LINE 會員下單(各電話是不同客人)
{ const call0 = call; call = async (fn, ...args) => { const o = args[0];
  if (fn === 'placeOrder' && o && !o.token && o.phone) { const lid = 'U' + o.phone, tk = 'Lt' + o.phone;
    if (!DB['登入階段'].some(x => x.line_id === lid)) DB['登入階段'].push({ hash: code.INTERNAL.sha_(tk), line_id: lid, expires: '2099-01-01 00:00:00' });
    if (!DB['會員'].some(x => x.line_id === lid)) DB['會員'].push({ line_id: lid, nickname: o.name || '客', level: '一般會員', friend: 'Y' });
    args[0] = { ...o, token: tk }; }
  return call0(fn, ...args); }; }
const lg = await call('adminLogin', 'admin', 'Passw0rd!'); const tk = lg.result.token;
const Z = '聖誕專區/1000元交換禮物';
DB['設定'].push({ key: '聖誕專區上線通知', value: 'x' });
DB['商品'].push({ id: 'P3', name: '手鍊', categories: '配件/手鍊,' + Z, sale_type: '預購', price: 1000, stock: null, arrival: '下單後4週', on_sale: 'Y', specs: '尺寸S|尺寸M' });
DB['商品'].push({ id: 'P4', name: '純銀手鍊', categories: '配件/手鍊,' + Z, sale_type: '預購', price: 2000, stock: null, arrival: '下單後4週', on_sale: 'Y', specs: '尺寸S|尺寸M' });
DB['商品'].push({ id: 'P5', name: '咖啡', categories: '其他,' + Z, sale_type: '現貨', price: 500, stock: 10, arrival: '', on_sale: 'Y', specs: '' });
DB['設定'].push({ key: '現貨 P3', value: JSON.stringify({ '尺寸S': [[1, 700]] }) });
DB['活動'].push({ activity_id: 'A001', name: '聖誕交換禮物97折', starts: '2020-01-01', ends: '2099-12-31', scope: '類別', scope_value: Z, levels: '', type: '折數', value: 97, min_spend: 0, trigger: '下單', valid_days: 0, enabled: 'Y', ord: 1 });
let r = await call('getShop'); const P = id => r.result.products.find(p => p.id === id);
ok(P('P3').sale && P('P3').sale.rdy && P('P3').sale.price === 970, 'P3 預購有現貨:顯示現貨價 ' + JSON.stringify(P('P3').sale));
ok(!P('P4').sale, 'P4 預購沒現貨:不顯示折扣 ' + JSON.stringify(P('P4').sale));
ok(P('P5').sale && !P('P5').sale.rdy && P('P5').sale.price === 485, 'P5 現貨照常 97 折');
r = await call('quote', '', [{ id: 'P3~尺寸S', qty: 3 }], 0, ''); ok(r.result.sub === 970 + 2000, 'S 買 3:1 件現貨 97 折+2 件預購原價 ' + r.result.sub);
r = await call('quote', '', [{ id: 'P3~尺寸M', qty: 1 }], 0, ''); ok(r.result.sub === 1000, 'M 沒現貨:原價 ' + r.result.sub);
r = await call('quote', '', [{ id: 'P4~尺寸S', qty: 1 }, { id: 'P5', qty: 2 }], 0, ''); ok(r.result.sub === 2000 + 970, 'P4 原價、P5 97 折 ' + r.result.sub);
r = await call('adminSaveCode', tk, { code: 'lovecos', type: '百分比', value: 5, note: 't', limit: '', min: '', start: '', end: '' });
r = await call('quote', '', [{ id: 'P3~尺寸S', qty: 3 }], 0, 'lovecos'); ok(r.result.sub === 2970 && r.result.discount === Math.round(2970 * 0.05), '疊折扣碼用正確小計 ' + JSON.stringify([r.result.sub, r.result.discount]));
r = await call('placeOrder', { name: '王小明', phone: '0912345678', email: 'a@b.co', items: [{ id: 'P3~尺寸S', qty: 3 }] });
ok(r.ok, 'placed ' + (r.error || ''));
const L = DB['訂單明細'].filter(l => l.product_id.startsWith('P3'));
const rl = L.find(l => l.sale_type === '現貨'), pl = L.find(l => l.sale_type === '預購');
ok(rl && rl.qty === 1 && rl.unit_price === 970 && rl.arrival_status === '已到貨', '現貨列 970 ' + JSON.stringify(rl && [rl.qty, rl.unit_price]));
ok(pl && pl.qty === 2 && pl.unit_price === 1000 && pl.line_total === 2000, '預購列原價 1000 ' + JSON.stringify(pl && [pl.qty, pl.unit_price]));
ok(DB['訂單'][DB['訂單'].length - 1].subtotal === 2970, '訂單商品金額 2970');
r = await call('getShop'); ok(!r.result.products.find(p => p.id === 'P3').sale, '現貨賣完後不再顯示折扣價');
r = await call('quote', '', [{ id: 'P3~尺寸S', qty: 3 }], 0, '');
DB['商品'].find(p => p.id === 'P3').stock = 1; DB['商品'].find(p => p.id === 'P3').specs = '尺寸S=1|尺寸M=0';
DB['設定'].find(x => x.key === '現貨 P3').value = JSON.stringify({ '尺寸S': [[1, 700]] });
r = await call('quote', '', [{ id: 'P3~尺寸S', qty: 3 }], 0, ''); ok(!r.result.ok && /剩 2 件/.test(r.result.msg), '剩幾件含現貨:' + r.result.msg);
r = await call('quote', '', [{ id: 'P3~尺寸M', qty: 1 }], 0, ''); ok(!r.result.ok && /已售完/.test(r.result.msg), 'M 售完:' + r.result.msg);
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
