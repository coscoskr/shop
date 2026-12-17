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
await call('adminSaveProduct', tk, { name: '拖鞋', price: 1400, stock: 20, type: '預購', arrival: '下單後4週', tiers: '', cats: ['鞋'], on: true, vendor: 'B', cost: 800, taxIncl: true, source: 'KR', newBrand: 'GAP' });
await call('adminSaveProduct', tk, { name: '襪子', price: 300, stock: 20, type: '預購', arrival: '下單後4週', tiers: '', cats: ['襪'], on: true, vendor: 'B', cost: 100, taxIncl: true, source: 'KR', newBrand: 'GAP' });
r = await call('getShop'); const P = Object.fromEntries(r.result.products.map(p => [p.name, p.id])); const A = P['拖鞋'], B = P['襪子'];
const ph = '0928640433', lid = 'U' + ph, mtk = 'Lt' + ph;
// 一般會員:沒到貨不能結帳
r = await call('placeOrder', { email: 'a@b.co', name: '李翌慈', phone: ph, items: [{ id: A, qty: 1 }] }); ok(r.ok, 'order placed');
const O1 = DB['訂單'][DB['訂單'].length - 1].order_id;
const base = { method: '宅配', pay: '匯款', name: '李翌慈', phone: ph, addr: '台中市西屯區台灣大道100號', rname: '李翌慈' };
r = await call('memberCreateShip', mtk, [{ oid: O1, pid: A }], base); ok(!r.ok && /尚未到貨/.test(r.error), '一般會員未到貨不能結帳:' + r.error);
// 設成先付款
r = await call('adminSetLevel', tk, lid, '一般會員', '', false, false, true); ok(r.ok, 'set pre ' + (r.error || ''));
ok(DB['會員'].find(m => m.line_id === lid).pay_limit === 'PRE', 'pay_limit PRE');
r = await call('adminMembers', tk); ok(r.result.members.find(m => m.lid === lid).pre === true, 'admin list pre flag');
r = await call('memberOrders', mtk); ok(r.result.me.pre === true && r.result.me.lim === true, 'member me.pre + lim');
// 叫貨被擋
let pl = await call('adminPurchaseList', tk); let L = pl.result.lines.find(l => l.oid === O1); ok(L.pre === '待付款', 'purchase list 待付款 ' + L.pre);
r = await call('adminBatchOrder', tk, [L.key], true); ok(/還沒付款/.test(r.result.msg) && DB['訂單明細'].find(l => l.order_id === O1).ordered_status !== '已叫貨', '未付款不能叫貨:' + r.result.msg);
// 賣貨便/自取擋
r = await call('memberCreateShip', mtk, [{ oid: O1, pid: A }], { ...base, method: '店到店', pay: '賣貨便', cvs: '7-11', store: '台中店' }); ok(!r.ok, '先付款不能賣貨便');
// 可以先結帳(未到貨)
r = await call('memberShipQuote', mtk, [{ oid: O1, pid: A }], base); ok(r.result.ok, 'quote ok ' + JSON.stringify(r.result).slice(0, 120));
r = await call('memberCreateShip', mtk, [{ oid: O1, pid: A }], base); ok(r.ok, 'prepay ship created ' + (r.error || ''));
const S = DB['出貨單'][DB['出貨單'].length - 1]; ok(S.status === '待匯款', 'status 待匯款');
pl = await call('adminPurchaseList', tk); L = pl.result.lines.find(l => l.oid === O1); ok(L.pre === '待付款', 'still 待付款');
// 查帳後可以叫貨
r = await call('adminBatchShipStatus', tk, [S.ship_id], '已查帳待出貨'); ok(r.ok, 'paid');
pl = await call('adminPurchaseList', tk); L = pl.result.lines.find(l => l.oid === O1); ok(L.pre === '已付款', '已付款');
r = await call('adminBatchOrder', tk, [L.key], true); ok(DB['訂單明細'].find(l => l.order_id === O1).ordered_status === '已叫貨', '付款後可叫貨 ' + r.result.msg);
// 沒到貨不能出貨
let ao = await call('adminOrders', tk); const sh = ao.result.orders.flatMap(o => o.ships).find(x => x && x.id === S.ship_id); ok(sh && sh.unarr === 1, 'admin ship unarr=1 ' + JSON.stringify(sh && sh.unarr));
r = await call('adminBatchShipStatus', tk, [S.ship_id], '已出貨'); ok(/沒到貨/.test(r.result.msg) && DB['出貨單'].find(x => x.ship_id === S.ship_id).status === '已查帳待出貨', '未到貨不能改已出貨:' + r.result.msg);
// 到貨後可以出貨
r = await call('adminBatchArrival', tk, [L.key], '已到貨', false); ok(r.ok && DB['訂單明細'].find(l => l.order_id === O1).arrival_status === '已到貨', 'arrived ' + (r.result && r.result.msg) + ' ' + DB['訂單明細'].find(l => l.order_id === O1).arrival_status);
r = await call('adminBatchShipStatus', tk, [S.ship_id], '已出貨'); ok(DB['出貨單'].find(x => x.ship_id === S.ship_id).status === '已出貨', '到貨後可出貨 ' + r.result.msg);
// 取消先付款
r = await call('adminSetLevel', tk, lid, '一般會員', '', false, false, false); ok(DB['會員'].find(m => m.line_id === lid).pay_limit === '', '取消先付款');
// 店到店選全家:物流要顯示全家
r = await call('placeOrder', { email: 'c@b.co', name: '馮譜嘉', phone: '0966515931', items: [{ id: B, qty: 1 }] });
const O2 = DB['訂單'][DB['訂單'].length - 1].order_id; DB['訂單明細'].filter(l => l.order_id === O2).forEach(l => { l.arrival_status = '已到貨'; l.shippable = 'Y'; });
r = await call('memberCreateShip', 'Lt0966515931', [{ oid: O2, pid: B }], { method: '店到店', pay: '賣貨便', cvs: '全家', store: '全家土城莊園店', cvsid: '024053', paytest: true, rname: '馮譜嘉', name: '馮譜嘉', phone: '0966515931' });
ok(r.ok, 'cvs ship ' + (r.error || ''));
ok(DB['出貨單'][DB['出貨單'].length - 1].carrier === '全家', '全家門市物流顯示全家:' + DB['出貨單'][DB['出貨單'].length - 1].carrier);
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
