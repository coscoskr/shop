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
// UGG 鞋子 2 雙以上不能店到店,只能宅配;圍巾不算
await call('adminSaveProduct', tk, { name: '哈林頓穆勒鞋', price: 3000, specs: [{ n: 'EU38', q: 10 }], type: '現貨', tiers: '', cats: ['ugg'], on: true, vendor: 'B', cost: 2000, taxIncl: true, source: 'KR', newBrand: 'UGG' });
await call('adminSaveProduct', tk, { name: '拷邊保暖圍巾', price: 2000, stock: 10, type: '現貨', tiers: '', cats: ['ugg'], on: true, vendor: 'B', cost: 1000, taxIncl: true, source: 'KR', brand: 'UGG' });
r = await call('getShop'); const P = Object.fromEntries(r.result.products.map(p => [p.name, p.id])); const S = P['哈林頓穆勒鞋'], W = P['拷邊保暖圍巾'];
const ph = '0911000222', mtk = 'Lt' + ph;
r = await call('placeOrder', { email: 'a@b.co', name: '王', phone: ph, items: [{ id: S + '~EU38', qty: 1 }, { id: W, qty: 2 }] }); ok(r.ok, 'order1 ' + (r.error || ''));
const O1 = DB['訂單'][DB['訂單'].length - 1].order_id;
r = await call('placeOrder', { email: 'a@b.co', name: '王', phone: ph, items: [{ id: S + '~EU38', qty: 1 }] }); ok(r.ok, 'order2 ' + (r.error || ''));
const O2 = DB['訂單'][DB['訂單'].length - 1].order_id;
const lineOf = (o, pid) => DB['訂單明細'].find(l => l.order_id === o && String(l.product_id).split('~')[0] === pid).product_id;
const it1 = [{ oid: O1, pid: lineOf(O1, S) }, { oid: O1, pid: lineOf(O1, W) }], it2 = it1.concat([{ oid: O2, pid: lineOf(O2, S) }]);
r = await call('memberShipQuote', mtk, it1, { method: '店到店', pay: '匯款' }); ok(r.result.ok && !r.result.homeOnly, '1 雙鞋 + 2 條圍巾 可以店到店');
r = await call('memberShipQuote', mtk, it2, { method: '店到店', pay: '匯款' }); ok(r.result.ok && r.result.homeOnly, '2 雙鞋 homeOnly');
const base = { pay: '匯款', name: '王', phone: ph, rname: '王小明' };
r = await call('memberCreateShip', mtk, it2, { ...base, method: '店到店', cvs: '7-11', store: '台中店' }); ok(!r.ok && /UGG/.test(r.error), '2 雙鞋店到店擋下:' + r.error);
r = await call('memberCreateShip', mtk, it2, { ...base, method: '宅配', addr: '台中市西區民生路1號' }); ok(r.ok, '2 雙鞋宅配可以 ' + (r.error || ''));
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
