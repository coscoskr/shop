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
await call('adminSaveProduct', tk, { name: '便宜品', price: 300, stock: 50, type: '現貨', tiers: '', cats: ['a'], on: true, vendor: 'B', cost: 100, taxIncl: true, source: 'KR' });
await call('adminSaveProduct', tk, { name: '高價品', price: 900, stock: 50, type: '現貨', tiers: '', cats: ['a'], on: true, vendor: 'B', cost: 100, taxIncl: true, source: 'KR' });
r = await call('getShop'); const P = Object.fromEntries(r.result.products.map(p => [p.name, p.id]));
const ph = '0911000666', mtk = 'Lt' + ph, lid = 'U' + ph;
r = await call('placeOrder', { email: 'a@b.co', name: '壽星', phone: ph, items: [{ id: P['便宜品'], qty: 1 }] }); ok(r.ok, 'order1');
const O1 = DB['訂單'][DB['訂單'].length - 1].order_id;
r = await call('placeOrder', { email: 'a@b.co', name: '壽星', phone: ph, items: [{ id: P['高價品'], qty: 1 }] }); ok(r.ok, 'order2');
const O2 = DB['訂單'][DB['訂單'].length - 1].order_id;
const mo = new Date(Date.now() + 8 * 3600e3).toISOString().slice(5, 7);
r = await call('memberSaveProfile', mtk, { name: '壽星', phone: ph, birthday: '1990-' + mo + '-15' }); ok(r.ok && r.result.birthday === '1990-' + mo + '-15', '填生日 ' + (r.error || ''));
r = await call('memberSaveProfile', mtk, { name: '壽星', phone: ph, birthday: '1991-01-01' }); ok(!r.ok && /無法自行修改/.test(r.error), '不能自己改');
const yr = Number(new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 4));
DB['設定'].push({ key: '生日禮金起始年', value: String(yr + 1) });
r = await call('bdayTick'); ok(r.ok && r.result.wait, '起始年前不發 ' + JSON.stringify(r.result));
DB['設定'].find(x => x.key === '生日禮金起始年').value = String(yr);
r = await call('bdayTick'); ok(r.ok && r.result.n === 0, '去年沒出貨不發 ' + JSON.stringify(r.result));
DB['出貨單'].push({ ship_id: 'SX1', line_id: lid, status: '已出貨', shipped_at: (yr - 1) + '-06-01 10:00:00', total: 500 });
r = await call('bdayTick'); ok(r.ok && r.result.n === 1, '發一次 ' + JSON.stringify(r.result));
r = await call('bdayTick'); ok(r.ok && r.result.n === 0, '不重複發');
const g = DB['購物金'].find(x => x.activity_id === 'BDAY-' + yr); ok(g && Number(g.amount) === 100 && /-10$/.test(g.expires), '金額100 到期隔月10號 ' + (g && g.expires));
const base = { pay: '匯款', name: '壽星', phone: ph, rname: '壽星', method: '自取' };
r = await call('memberShipQuote', mtk, [{ oid: O1, pid: P['便宜品'] }], { ...base, credit: 100 }); ok(r.ok && r.result.allowed === 0, '未滿800不能折 ' + r.result.allowed);
r = await call('memberShipQuote', mtk, [{ oid: O2, pid: P['高價品'] }], { ...base, credit: 100 }); ok(r.ok && r.result.allowed === 100, '滿800可全額折100 ' + r.result.allowed);
r = await call('memberCreateShip', mtk, [{ oid: O2, pid: P['高價品'] }], { ...base, credit: 100 }); ok(r.ok, 'create ' + (r.error || ''));
const s = DB['出貨單'][DB['出貨單'].length - 1]; ok(Number(s.credit_used) === 100, '出貨單折抵100 ' + s.credit_used);
ok(Number(DB['購物金'].find(x => x.activity_id === 'BDAY-' + yr).remaining) === 0, '生日禮金用完');
r = await call('quote', mtk, [{ id: P['高價品'], qty: 1 }], true); ok(r.ok && r.result.allowed === 0, '下單結帳不能用生日禮金 ' + r.result.allowed);
r = await call('adminSetBirthday', tk, lid, '1991-02-03'); ok(r.ok && r.result.members.find(m => m.lid === lid).birthday === '1991-02-03', '後台改生日');
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
