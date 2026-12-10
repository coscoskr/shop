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
await call('adminSaveProduct', tk, { name: '餅乾A', price: 700, stock: 20, type: '現貨', tiers: '', cats: ['零食'], on: true, vendor: 'B', cost: 40, taxIncl: true, source: 'KR', newBrand: 'DP' });
await call('adminSaveProduct', tk, { name: '餅乾B', price: 600, stock: 20, type: '現貨', tiers: '', cats: ['零食'], on: true, vendor: 'B', cost: 40, taxIncl: true, source: 'KR', newBrand: 'DP' });
r = await call('getShop'); const P = Object.fromEntries(r.result.products.map(p => [p.name, p.id])); const A = P['餅乾A'], B = P['餅乾B'];
const setS = (k, v) => { const x = DB['設定'].find(z => z.key === k); if (x) x.value = v; else DB['設定'].push({ key: k, value: v }); };
const pad = n => String(n).padStart(2, '0'); const d = new Date(Date.now() + 8 * 3600e3), day = d.toISOString().slice(0, 10);
setS('活動免運門檻', 1212); setS('活動免運開始', day); setS('活動免運結束', day + ' 23:59'); setS('活動免運名稱', '1212 限時免運');
KV.clear(); r = await call('getShop'); ok(r.result.pfree && r.result.pfree.m === 1212 && r.result.pfree.live, 'getShop exposes promo: ' + JSON.stringify(r.result.pfree));
const ph = '0911000111', mtk = 'Lt' + ph;
r = await call('placeOrder', { email: 'a@b.co', name: '王', phone: ph, items: [{ id: A, qty: 1 }, { id: B, qty: 1 }] }); ok(r.ok, 'order 1300 placed');
const O1 = DB['訂單'][DB['訂單'].length - 1].order_id;
const q = async (items, extra) => (await call('memberShipQuote', mtk, items, { method: '店到店', pay: '匯款', ...(extra || {}) })).result;
let x = await q([{ oid: O1, pid: A }]); ok(x.ok && x.fee > 0 && x.pmiss === '1212 限時免運', 'partial ship → normal fee + warning: ' + JSON.stringify(x));
x = await q([{ oid: O1, pid: A }, { oid: O1, pid: B }]); ok(x.ok && x.fee === 0 && x.promo === '1212 限時免運', 'whole order → free shipping: ' + JSON.stringify(x));
r = await call('placeOrder', { email: 'a@b.co', name: '王', phone: ph, items: [{ id: B, qty: 1 }] }); const O2 = DB['訂單'][DB['訂單'].length - 1].order_id;
x = await q([{ oid: O2, pid: B }]); ok(x.ok && x.fee > 0 && !x.promo && !x.pmiss, 'order below 1212 → normal fee');
x = await q([{ oid: O1, pid: A }, { oid: O1, pid: B }, { oid: O2, pid: B }]); ok(x.fee === 0, 'whole promo order combined with another order → free');
// 活動外下單的不算
DB['訂單'].find(o => o.order_id === O1).ordered_at = '2026-01-01 10:00:00';
x = await q([{ oid: O1, pid: A }, { oid: O1, pid: B }]); ok(x.fee === 0 ? false : true, 'order outside window → normal fee (1300 < 1500)');
DB['訂單'].find(o => o.order_id === O1).ordered_at = day + ' 10:00:00';
// 實際建立出貨單
r = await call('memberCreateShip', mtk, [{ oid: O1, pid: A }, { oid: O1, pid: B }], { method: '店到店', pay: '匯款', name: '王', phone: ph, cvs: '7-11', store: '台中店', rname: '王小明' });
const S = DB['出貨單'][DB['出貨單'].length - 1];
ok(r.ok && S && Number(S.shipping) === 0, 'created shipment has fee 0: ' + JSON.stringify(r).slice(0, 160) + ' ' + JSON.stringify(S && S.shipping));
// 活動結束後
setS('活動免運結束', '2026-01-02'); setS('活動免運開始', '2026-01-01');
KV.clear(); r = await call('getShop'); ok(!r.result.pfree, 'ended promo hidden');
const tk2 = (await call('adminLogin', 'admin', 'Passw0rd!')).result.token;
r = await call('adminSaveSettings', tk2, { 店到店運費: 60, 賣貨便運費: 38, 宅配運費: 80, 免運門檻: 1500, 購物金使用門檻: 0, 購物金預設有效天數: 30, 購物金折抵上限: '', 活動免運結束: '2026/12/12' });
ok(!r.ok && /活動免運結束/.test(r.error), 'bad date rejected: ' + JSON.stringify(r).slice(0, 80));
setS('跑馬燈', '限時3天\n\n第二則 '); setS('跑馬燈結束', '');
KV.clear(); r = await call('getShop'); ok(JSON.stringify(r.result.ticker.lines) === '["限時3天","第二則"]', 'ticker lines: ' + JSON.stringify(r.result.ticker));
setS('跑馬燈結束', '2026-01-01 10:00'); KV.clear(); r = await call('getShop'); ok(r.result.ticker === null, 'ticker hidden after end');
setS('跑馬燈結束', ''); setS('跑馬燈', 'A @2026-01-01 10:00\nB @2099-12-26\nC'); KV.clear(); r = await call('getShop');
ok(JSON.stringify(r.result.ticker.lines) === '["B","C"]' && r.result.ticker.ends[0] === '2099-12-26 23:59:59', 'per-line end: ' + JSON.stringify(r.result.ticker));
// 早鳥加碼:名次在下單當下定下來,不遞補
setS('活動免運開始', day); setS('活動免運結束', day + ' 23:59'); setS('早鳥加碼', '120,60');
const buyer = async (p, q) => { await call('placeOrder', { email: 'a@b.co', name: '客' + p, phone: p, items: [{ id: A, qty: q || 1 }, { id: B, qty: 1 }] }); return DB['訂單'][DB['訂單'].length - 1].order_id; };
const E1 = await buyer('0922000001'), E1b = await buyer('0922000001'), E2 = await buyer('0922000002'), E3 = await buyer('0922000003');
const tk3 = (await call('adminLogin', 'admin', 'Passw0rd!')).result.token;
let er = (await call('adminEarlyList', tk3)).result; let top = er.list.map(x => x.oid);
ok(er.on && JSON.stringify(top) === JSON.stringify([E1, E2]) && er.list[1].amt === 60, 'early list fixed at order time, one per person: ' + JSON.stringify(er.list.map(x => [x.rank, x.oid, x.amt])));
// 第 1 位取消(刪單)→ 不遞補
r = await call('adminDeleteOrder', tk3, E1); er = (await call('adminEarlyList', tk3)).result;
ok(er.list.length === 2 && er.list[0].gone && er.list.map(x => x.oid).indexOf(E3) < 0, 'cancelled rank not refilled: ' + JSON.stringify(r).slice(0, 80) + ' ' + JSON.stringify(er.list.map(x => [x.rank, x.oid, x.gone])));
r = await call('earlyTick'); ok(r.result.n === 0, 'nothing granted before pickup');
r = await call('memberCreateShip', 'Lt0922000002', [{ oid: E2, pid: A }, { oid: E2, pid: B }], { method: '自取', pay: '付現金', name: '王小明', phone: '0922000002', rname: '王小明' });
ok(r.ok, 'ship created ' + JSON.stringify(r).slice(0,100)); DB['出貨單'][DB['出貨單'].length - 1].status = '已自取付款'; 
r = await call('earlyTick'); const g = DB['購物金'].filter(x => Object.values(x).includes('早鳥加碼'));
ok(r.result.n === 1 && g.length === 1 && Object.values(g[0]).includes(60), 'granted $60 to rank-2 after pickup: ' + JSON.stringify(g).slice(0, 200));
r = await call('earlyTick'); ok(r.result.n === 0, 'no double grant');
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);

