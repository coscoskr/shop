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
// 前 N 件特價:前 2 件單價 999,第 3 位恢復 1110;取消的訂單釋出名額;可以再用折扣碼
r = await call('adminSaveProduct', tk, { name: '護髮精油', price: 1110, stock: '', unlimited: true, type: '預購', tiers: '', cats: ['保養'], on: true, vendor: 'B', cost: 600, taxIncl: true, source: 'KR', newBrand: 'K', fnN: 2, fnP: 999 });
ok(r.ok, 'save fn ' + (r.error || ''));
r = await call('adminSaveProduct', tk, { name: '錯誤', price: 900, stock: 5, type: '預購', tiers: '', cats: ['保養'], on: true, vendor: 'B', cost: 600, taxIncl: true, source: 'KR', newBrand: 'K', fnN: 2, fnP: 999 });
ok(!r.ok && /比單價/.test(r.error), '特價要比單價低:' + r.error);
r = await call('getShop'); let P = r.result.products.find(p => p.name === '護髮精油'); const id = P.id;
ok(P.fn && P.fn.n === 2 && P.fn.price === 999 && P.fn.left === 2, 'getShop fn ' + JSON.stringify(P.fn));
const buy = async (ph) => { const x = await call('placeOrder', { email: 'a@b.co', name: '王' + ph, phone: ph, items: [{ id, qty: 1 }] }); return [x, DB['訂單'][DB['訂單'].length - 1].order_id]; };
const price = oid => Number(DB['訂單明細'].find(l => l.order_id === oid).unit_price);
let [a, o1] = await buy('0911000001'); ok(a.ok && price(o1) === 999, '第1位 999');
let [b, o2] = await buy('0911000002'); ok(b.ok && price(o2) === 999, '第2位 999');
let [c, o3] = await buy('0911000003'); ok(c.ok && price(o3) === 1110, '第3位原價:' + price(o3));
[...KV.keys()].filter(k => !/^t_/.test(k)).forEach(k => KV.delete(k)); r = await call('getShop'); P = r.result.products.find(p => p.id === id); ok(P.fn.left === 0, '額滿 left 0');
DB['訂單'].find(o => o.order_id === o1).status = '已取消';
let [d2, o4] = await buy('0911000004'); ok(d2.ok && price(o4) === 999, '取消釋出名額 999');
// 件數:剩 0 件時 → 原價;改成 3 件特價後已用 2 件,剩 1 件:買 2 件原價、買 1 件特價
DB['設定'].find(x => x.key === '前N位特價 ' + id).value = '3,999';
let x = await call('placeOrder', { email: 'a@b.co', name: '王5', phone: '0911000005', items: [{ id, qty: 2 }] }); let o5 = DB['訂單'][DB['訂單'].length - 1].order_id;
ok(x.ok && price(o5) === 1110, '買 2 件超過剩下 1 件 → 原價');
let [e1, o6] = await buy('0911000006'); ok(e1.ok && price(o6) === 999, '買 1 件 → 特價');
let [e2, o7] = await buy('0911000007'); ok(e2.ok && price(o7) === 1110, '特價賣完 → 原價');
// 階梯合併:不同顏色面膜合併算 5 件優惠
r = await call('adminSaveProduct', tk, { name: '面膜粉', price: 410, stock: 20, type: '現貨', tiers: '5=400', cats: ['保養'], on: true, vendor: 'B', cost: 300, taxIncl: true, source: 'KR', newBrand: 'Bio' });
r = await call('adminSaveProduct', tk, { name: '面膜紫', price: 410, stock: 20, type: '現貨', tiers: '5=400', cats: ['保養'], on: true, vendor: 'B', cost: 300, taxIncl: true, source: 'KR', brand: 'Bio' });
[...KV.keys()].filter(k => !/^t_/.test(k)).forEach(k => KV.delete(k)); r = await call('getShop'); const M1 = r.result.products.find(p => p.name === '面膜粉').id, M2 = r.result.products.find(p => p.name === '面膜紫').id;
let y = await call('placeOrder', { email: 'a@b.co', name: '丙', phone: '0911000777', items: [{ id: M1, qty: 3 }, { id: M2, qty: 2 }] }); let oy = DB['訂單'][DB['訂單'].length - 1].order_id;
ok(y.ok && price(oy) === 410, '沒設合併:各自不到 5 件 → 410');
DB['設定'].push({ key: '階梯合併', value: M1 + ',' + M2 }); [...KV.keys()].filter(k => !/^t_/.test(k)).forEach(k => KV.delete(k));
r = await call('getShop'); ok(r.result.products.find(p => p.id === M1).tg === M1, 'getShop tg');
y = await call('placeOrder', { email: 'a@b.co', name: '丁', phone: '0911000888', items: [{ id: M1, qty: 3 }, { id: M2, qty: 2 }] }); oy = DB['訂單'][DB['訂單'].length - 1].order_id;
ok(y.ok && DB['訂單明細'].filter(l => l.order_id === oy).every(l => Number(l.unit_price) === 400), '合併 3+2=5 件 → 400');
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
