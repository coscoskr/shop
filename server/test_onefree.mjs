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
await call('adminSaveProduct', tk, { name: '測試現貨', price: 300, stock: 10, type: '現貨', tiers: '', cats: ['a'], on: true, vendor: 'B', cost: 100, taxIncl: true, source: 'KR' });
r = await call('getShop'); const X = r.result.products.find(p => p.name === '測試現貨').id;
const ph = '0911000444', mtk = 'Lt' + ph, lid = 'U' + ph;
r = await call('placeOrder', { email: 'a@b.co', name: '安', phone: ph, items: [{ id: X, qty: 1 }] }); ok(r.ok, 'order');
const O1 = DB['訂單'][DB['訂單'].length - 1].order_id;
r = await call('placeOrder', { email: 'a@b.co', name: '安', phone: ph, items: [{ id: X, qty: 1 }] }); ok(r.ok, 'order2');
const O2 = DB['訂單'][DB['訂單'].length - 1].order_id;
const base = { pay: '匯款', name: '安', phone: ph, rname: '陳均安', method: '宅配', addr: '台中市西區民生路1號' };
r = await call('memberShipQuote', mtk, [{ oid: O1, pid: X }], base); ok(r.result.fee > 0, '沒設定要運費 ' + r.result.fee);
r = await call('adminSetOneFree', tk, lid, true, '跟 S1 併單'); ok(r.ok && r.result.members.find(m => m.lid === lid).oneFree, '設定單次免運');
r = await call('memberShipQuote', mtk, [{ oid: O1, pid: X }], base); ok(r.result.fee === 0 && r.result.promo === '併單免運', '試算免運 ' + r.result.fee + ' ' + r.result.promo);
r = await call('memberCreateShip', mtk, [{ oid: O1, pid: X }], base); ok(r.ok, 'create ' + (r.error || ''));
const s1 = DB['出貨單'][DB['出貨單'].length - 1]; ok(Number(s1.shipping) === 0, '出貨單運費 0');
r = await call('adminMembers', tk); ok(!r.result.members.find(m => m.lid === lid).oneFree, '用掉後自動取消');
r = await call('memberShipQuote', mtk, [{ oid: O2, pid: X }], base); ok(r.result.fee > 0, '下一張恢復收運費');
r = await call('adminSetXFee', tk, lid, 38, '上次退回補寄運費'); ok(r.ok && r.result.members.find(m => m.lid === lid).xfee === 38, '設定加收');
r = await call('memberShipQuote', mtk, [{ oid: O2, pid: X }], { ...base, method: '自取' }); ok(r.result.fee === 38 && r.result.xfee === 38, '自取也加收 ' + r.result.fee);
r = await call('memberCreateShip', mtk, [{ oid: O2, pid: X }], { ...base, method: '自取' }); ok(r.ok, 'create2 ' + (r.error || ''));
const s2 = DB['出貨單'][DB['出貨單'].length - 1]; ok(Number(s2.shipping) === 38, '出貨單運費 38: ' + s2.shipping);
r = await call('adminMembers', tk); ok(!r.result.members.find(m => m.lid === lid).xfee, '加收用掉後取消');
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
