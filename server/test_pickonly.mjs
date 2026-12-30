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
// 只能匯款+到店自取的會員
await call('adminSaveProduct', tk, { name: '測試現貨', price: 500, stock: 10, type: '現貨', tiers: '', cats: ['a'], on: true, vendor: 'B', cost: 300, taxIncl: true, source: 'KR' });
r = await call('getShop'); const P = Object.fromEntries(r.result.products.map(p => [p.name, p.id])); const X = P['測試現貨'];
const ph = '0911000333', mtk = 'Lt' + ph, lid = 'U' + ph;
r = await call('placeOrder', { email: 'a@b.co', name: '帆', phone: ph, items: [{ id: X, qty: 3 }] }); ok(r.ok, 'order ' + (r.error || ''));
const O1 = DB['訂單'][DB['訂單'].length - 1].order_id;
r = await call('adminSetPickOnly', tk, lid, true); ok(r.ok && r.result.members.find(m => m.lid === lid).pickOnly, '後台設定 pickOnly');
r = await call('memberOrders', mtk); ok(r.ok && r.result.me && r.result.me.pick === true, '前台 me.pick');
const it = [{ oid: O1, pid: X }], base = { name: '帆', phone: ph, rname: '王俐帆' };
r = await call('memberCreateShip', mtk, it, { ...base, pay: '匯款', method: '店到店', cvs: '7-11', store: '台中店' }); ok(!r.ok && /自取/.test(r.error), '店到店擋下:' + r.error);
r = await call('memberCreateShip', mtk, it, { ...base, pay: '付現金', method: '自取' }); ok(!r.ok && /匯款/.test(r.error), '付現金擋下:' + r.error);
r = await call('memberCreateShip', mtk, it, { ...base, pay: '匯款', method: '自取' }); ok(r.ok, '匯款+自取可以 ' + (r.error || ''));
const sid = DB['出貨單'][DB['出貨單'].length - 1].ship_id;
r = await call('memberChangePay', mtk, sid, { pay: '付現金' }); ok(!r.ok && /匯款/.test(r.error), '改付現金擋下:' + r.error);
r = await call('adminSetPickOnly', tk, lid, false); ok(r.ok && !r.result.members.find(m => m.lid === lid).pickOnly, '取消 pickOnly');
r = await call('memberChangePay', mtk, sid, { pay: '付現金' }); ok(r.ok, '取消後可以改付現金 ' + (r.error || ''));
r = await call('placeOrder', { email: 'a@b.co', name: '帆', phone: ph, items: [{ id: X, qty: 1 }] }); const O2 = DB['訂單'][DB['訂單'].length - 1].order_id;
r = await call('adminSetRemitOnly', tk, lid, true); ok(r.ok && r.result.members.find(m => m.lid === lid).remitOnly, '設定限匯款');
r = await call('memberOrders', mtk); ok(r.result.me.remit === true, 'me.remit');
r = await call('memberCreateShip', mtk, [{ oid: O2, pid: X }], { ...base, pay: '付現金', method: '自取' }); ok(!r.ok && /匯款/.test(r.error), '限匯款擋付現金');
r = await call('memberCreateShip', mtk, [{ oid: O2, pid: X }], { ...base, pay: '匯款', method: '宅配', addr: '台中市西區民生路1號' }); ok(r.ok, '限匯款宅配可以 ' + (r.error || ''));
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
