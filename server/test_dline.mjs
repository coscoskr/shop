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
let r = await call('adminLogin', 'admin', 'Passw0rd!'); const tk = r.result.token;
// 取消單一品項:其他品項保留、金額重算、名額加回;購物金超過新金額退回;最後一個品項 → 刪整筆
await call('adminSaveProduct', tk, { name: '面霜A', price: 1000, stock: 5, type: '預購', tiers: '', cats: ['保養'], on: true, vendor: 'B', cost: 500, taxIncl: true, source: 'KR', newBrand: 'K' });
await call('adminSaveProduct', tk, { name: '精華B', price: 300, stock: 5, type: '預購', tiers: '', cats: ['保養'], on: true, vendor: 'B', cost: 100, taxIncl: true, source: 'KR', newBrand: 'K' });
r = await call('getShop'); const P = Object.fromEntries(r.result.products.map(p => [p.name, p.id])); const A = P['面霜A'], B = P['精華B'];
r = await call('placeOrder', { email: 'a@b.co', name: '王', phone: '0911000333', items: [{ id: A, qty: 1 }, { id: B, qty: 2 }] }); ok(r.ok, 'order ' + (r.error || ''));
const O = DB['訂單'][DB['訂單'].length - 1]; const oid = O.order_id;
// 假裝下單時用了 1500 購物金(G1)
DB['購物金'].push({ seq: 'G1', line_id: 'U1', amount: 1500, remaining: 0, expires: '9999-12-31', source: '手動發放' });
O.credit_used = 1500; O.credit_detail = JSON.stringify({ G1: 1500 }); O.total = 100;
const stockOf = id => Number(DB['商品'].find(p => p.id === id).stock);
ok(stockOf(A) === 4 && stockOf(B) === 3, '下單扣名額');
r = await call('adminDeleteLine', tk, oid, A); ok(!r.error, 'del line ' + (r.error || '') + ' ' + (r.msg || ''));
ok(DB['訂單明細'].filter(l => l.order_id === oid).length === 1, '剩 1 個品項');
ok(stockOf(A) === 5 && stockOf(B) === 3, '面霜名額加回');
const O2 = DB['訂單'].find(o => o.order_id === oid);
ok(Number(O2.subtotal) === 600 && Number(O2.credit_used) === 600 && Number(O2.total) === 0, '金額重算 ' + JSON.stringify([O2.subtotal, O2.credit_used, O2.total]));
ok(Number(DB['購物金'].find(g => g.seq === 'G1').remaining) === 900, '多的購物金退回 900');
ok(DB['重大事件'].some(e => e.type === '刪除訂單品項' || e.類型 === '刪除訂單品項' || JSON.stringify(e).includes('刪除訂單品項')), '重大事件有記錄');
r = await call('adminDeleteLine', tk, oid, B); ok(r.ok && /整筆/.test(r.result.msg), '最後一個品項刪整筆 ' + r.result.msg);
ok(!DB['訂單'].some(o => o.order_id === oid) && stockOf(B) === 5, '訂單刪除、名額加回');
// 取消不回補:藍色取消/改色都不加回名額、不記庫存
r = await call('adminSaveProduct', tk, { name: '老帽', price: 900, specs: [{ n: '藍色', q: 3 }, { n: '黑色', q: 5 }], type: '預購', tiers: '', cats: ['帽'], on: true, vendor: 'B', cost: 500, taxIncl: true, source: 'KR', newBrand: 'K', noback: '藍色' });
ok(r.ok, 'save noback ' + (r.error || ''));
r = await call('getShop'); const H = r.result.products.find(p => p.name === '老帽').id;
const spq = () => DB['商品'].find(p => p.id === H).specs;
await call('placeOrder', { email: 'a@b.co', name: '甲', phone: '0911000444', items: [{ id: H + '~藍色', qty: 1 }, { id: H + '~黑色', qty: 1 }] }); const OA = DB['訂單'][DB['訂單'].length - 1].order_id;
await call('placeOrder', { email: 'a@b.co', name: '乙', phone: '0911000555', items: [{ id: H + '~藍色', qty: 1 }] }); const OB = DB['訂單'][DB['訂單'].length - 1].order_id;
ok(spq() === '藍色=1|黑色=4', '下單後 ' + spq());
r = await call('adminDeleteLine', tk, OA, H + '~藍色'); ok(r.ok && spq() === '藍色=1|黑色=4', '取消藍色不回補 ' + spq());
r = await call('adminEditLineFull', tk, OB, H + '~藍色', { qty: 1, unit: 900, keep: false, name: '老帽', spec: '黑色', type: '預購', arr: '待到貨', vendor: 'B', cost: 500, tax: true, src: 'KR' });
ok(r.ok && spq() === '藍色=1|黑色=3', '藍色改黑色不回補 ' + spq() + (r.error || ''));
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
