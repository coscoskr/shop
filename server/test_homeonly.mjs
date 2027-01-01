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
// 僅限宅配的商品:不能店到店,自取、宅配可以;後台可勾選、前台顯示
await call('adminSaveProduct', tk, { name: '沐浴油500ml', price: 750, stock: 10, type: '現貨', tiers: '', cats: ['a'], on: true, vendor: 'B', cost: 607, taxIncl: true, source: 'KR', newBrand: 'S', homeOnly: true });
await call('adminSaveProduct', tk, { name: '護手霜', price: 300, stock: 10, type: '現貨', tiers: '', cats: ['a'], on: true, vendor: 'B', cost: 100, taxIncl: true, source: 'KR', brand: 'S' });
r = await call('getShop'); const P = Object.fromEntries(r.result.products.map(p => [p.name, p])); const A = P['沐浴油500ml'], B = P['護手霜'];
ok(A.home === true && !B.home, '前台 home 標記');
r = await call('adminInit', tk); const ap = r.result.products.find(p => p.id === A.id); ok(ap && ap.homeOnly === true, '後台 homeOnly');
const ph = '0911000333', mtk = 'Lt' + ph;
r = await call('placeOrder', { email: 'a@b.co', name: '王', phone: ph, items: [{ id: A.id, qty: 1 }, { id: B.id, qty: 1 }] }); ok(r.ok, 'order ' + (r.error || ''));
const O = DB['訂單'][DB['訂單'].length - 1].order_id;
const itA = [{ oid: O, pid: A.id }, { oid: O, pid: B.id }], itB = [{ oid: O, pid: B.id }];
r = await call('memberShipQuote', mtk, itB, { method: '店到店', pay: '匯款' }); ok(r.result.ok && !r.result.homeOnly, '只有護手霜可以店到店');
r = await call('memberShipQuote', mtk, itA, { method: '店到店', pay: '匯款' }); ok(r.result.homeOnly && /沐浴油/.test(r.result.homeMsg), 'homeOnly + 訊息 ' + r.result.homeMsg);
const base = { pay: '匯款', name: '王', phone: ph, rname: '王小明' };
r = await call('memberCreateShip', mtk, itA, { ...base, method: '店到店', cvs: '7-11', store: '台中店' }); ok(!r.ok && /僅限宅配/.test(r.error), '店到店擋下:' + r.error);
r = await call('memberCreateShip', mtk, itA, { ...base, method: '宅配', addr: '台中市西區民生路1號' }); ok(r.ok, '宅配可以 ' + (r.error || ''));
const ap2 = (await call('adminInit', tk)).result.products.find(p => p.id === A.id); r = await call('adminSaveProduct', tk, { ...ap2, id: A.id, name: '沐浴油500ml', price: 750, stock: 10, type: '現貨', cats: ['a'], on: true, homeOnly: false, specs: [] });
r = await call('getShop'); ok(!r.result.products.find(p => p.id === A.id).home, '取消僅限宅配');
// 幾件以上才限宅配 + 原因
const bp = (await call('adminInit', tk)).result.products.find(p => p.id === B.id);
r = await call('adminSaveProduct', tk, { ...bp, id: B.id, name: '護手霜', price: 300, stock: 10, type: '現貨', cats: ['a'], on: true, homeOnly: false, homeN: 2, homeWhy: '因體積過大,超過超商包裹尺寸限制', specs: [] }); ok(r.ok, 'homeN 存 ' + (r.error || ''));
r = await call('getShop'); let pb = r.result.products.find(p => p.id === B.id); ok(!pb.home && pb.homeN === 2 && /體積過大/.test(pb.homeWhy), '前台 homeN/why ' + JSON.stringify([pb.home, pb.homeN, pb.homeWhy]));
r = await call('placeOrder', { email: 'a@b.co', name: '王', phone: ph, items: [{ id: B.id, qty: 2 }] }); const O2 = DB['訂單'][DB['訂單'].length - 1].order_id;
r = await call('placeOrder', { email: 'a@b.co', name: '王', phone: ph, items: [{ id: B.id, qty: 1 }] }); const O1 = DB['訂單'][DB['訂單'].length - 1].order_id;
r = await call('memberShipQuote', mtk, [{ oid: O1, pid: B.id }], { method: '店到店', pay: '匯款' }); ok(r.result.ok && !r.result.homeOnly, '1 件可以店到店 ' + JSON.stringify(r.result).slice(0,120));
r = await call('memberShipQuote', mtk, [{ oid: O2, pid: B.id }], { method: '店到店', pay: '匯款' }); ok(r.result.homeOnly && /2 件以上/.test(r.result.homeMsg) && /體積過大/.test(r.result.homeMsg), '2 件限宅配:' + r.result.homeMsg);
const bp2 = (await call('adminInit', tk)).result.products.find(p => p.id === B.id); ok(bp2.homeN === 2 && !bp2.homeOnly, '後台 homeN');
r = await call('adminSaveProduct', tk, { ...bp2, id: B.id, name: '護手霜', price: 300, stock: 10, type: '現貨', cats: ['a'], on: true, specs: [] }); r = await call('getShop'); pb = r.result.products.find(p => p.id === B.id); ok(pb.homeN === 2, '原樣儲存不會清掉 homeN');
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
