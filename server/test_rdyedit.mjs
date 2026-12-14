// 預購商品、已到貨(非現貨下單)的品項:後台加數量要從現貨扣,不是看預購名額
import * as code from './code.js';
import { TABLES, createRuntime } from './adapter.js';
import { execute } from './core.js';
const INT = new Set(['stock','qty','used','usage_limit','item_count','valid_days']);
const DB = {}; Object.keys(TABLES).forEach(n => DB[n] = []); let NEXT = 1; const KV = new Map();
const tname = (tbl) => Object.keys(TABLES).find(k => TABLES[k].table === tbl);
const fakeDb = { async withTx(fn) { return fn({
  async loadAll() { const td = {}; for (const n in TABLES) { const t = TABLES[n]; td[n] = DB[n].map(r => { const o = {}; for (const k in r) { const v = r[k]; o[k] = (v !== null && typeof v === 'number' && t.numSet.has(k) && !INT.has(k)) ? String(v) : v; } return o; }); } return { tableData: td, kv: KV, props: {} }; },
  async commit(ops) { for (const o of ops) { const n = tname(o.table), t = TABLES[n], rows = DB[n];
    if (o.kind === 'delete') { const i = rows.findIndex(r => String(r[o.pkcol]) === String(o.pk)); if (i >= 0) rows.splice(i, 1); }
    else if (o.kind === 'update') Object.assign(rows.find(r => String(r[o.pkcol]) === String(o.pk)), o.rec);
    else { const r = { ...o.rec }; if (t.hasId) r.id = NEXT++; rows.push(r); } } },
}); } };
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
{ const rt = createRuntime({ H: code.H, tableData: Object.fromEntries(Object.keys(TABLES).map(n => [n, []])), kv: KV, props: {}, fetchMap: {} });
  Object.assign(globalThis, rt.globals); code.__reset(); code.INTERNAL.setup(); code.INTERNAL.saveAdmin_('admin', '管理員', 'Passw0rd!', true);
  for (const o of rt.collectOps()) { const n = tname(o.table), t = TABLES[n]; const r = { ...o.rec }; if (t.hasId) r.id = NEXT++; DB[n].push(r); } }
const call = async (fn, ...args) => { const { body } = await execute({ fn, args, db: fakeDb, env: {} }); return body; };
let r = await call('adminLogin', 'admin', 'Passw0rd!'); const tk = r.result.token;
r = await call('adminSaveProduct', tk, { name: '面膜-膠原蛋白', price: 390, stock: 0, type: '預購', tiers: '', cats: ['美妝'], on: true, vendor: '酷柏', cost: 246, taxIncl: false, source: '韓國', newBrand: 'Biodance' });
const PID = (await call('getShop')).result.products.find(p => p.name === '面膜-膠原蛋白').id;
r = await call('adminAddStockIn', tk, { pid: PID, qty: 26, cost: 246, spec: '', arrived: true });
const rdy = () => JSON.parse(DB['設定'].find(x => x.key === '現貨 ' + PID).value)[''].reduce((a, x) => a + Number(x[0]), 0);
ok(rdy() === 26, '現貨 26');
DB['訂單'].push({ order_id: 'O1', ordered_at: '2026-10-08 12:00:00', name: '王', phone: '0912345678', status: '已下訂', subtotal: 390, shipping: 0, total: 390 });
DB['訂單明細'].push({ id: NEXT++, order_id: 'O1', product_id: PID, product_name: '面膜-膠原蛋白', qty: 1, unit_price: 390, line_total: 390, arrival_status: '已到貨', shippable: 'Y', sale_type: '預購', cost: 246, ordered_status: '已叫貨' });
const L = () => DB['訂單明細'].find(l => l.order_id === 'O1');
const edit = (q, arr, type) => call('adminEditLineFull', tk, 'O1', PID, { name: '面膜-膠原蛋白', type: type || '現貨', qty: q, unit: 390, arr: arr || '已到貨', spec: '', vendor: '酷柏', cost: 246, tax: false, src: '韓國', eta: '' });
r = await edit(3); ok(r.ok && Number(L().qty) === 3 && rdy() === 24, '已到貨品項 1→3 從現貨扣 2:' + (r.error || rdy()));
r = await edit(30); ok(!r.ok && /現貨不足,只剩 24 件/.test(r.error) && rdy() === 24 && Number(L().qty) === 3, '超過現貨擋下:' + r.error);
r = await edit(2); ok(r.ok && rdy() === 25, '減 1 退回現貨:' + rdy());
r = await edit(4, '待到貨', '預購'); ok(!r.ok && /預購名額不足/.test(r.error), '待到貨照預購名額:' + r.error);
// LINE 會員下單也要填姓名+電話;會員資料沒有的會存起來
DB['登入階段'].push({ hash: code.INTERNAL.sha_('Lmem1'), line_id: 'UM1', expires: '2099-01-01 00:00:00' });
DB['會員'].push({ line_id: 'UM1', nickname: '小美', friend: 'Y', level: '一般會員', real_name: '', phone: '' });
r = await call('placeOrder', { name: '遊客', phone: '0912345678', email: 'a@b.co', items: [{ id: PID, qty: 1 }] }); ok(!r.ok && /LINE 登入/.test(r.error), '遊客下單已關閉:' + r.error);
r = await call('placeOrder', { token: 'Lmem1', items: [{ id: PID, qty: 1 }] }); ok(!r.ok && /姓名/.test(r.error), 'LINE 會員沒填姓名擋下:' + r.error);
r = await call('placeOrder', { token: 'Lmem1', name: '王小美', phone: '12', items: [{ id: PID, qty: 1 }] }); ok(!r.ok && /電話/.test(r.error), 'LINE 會員電話不對擋下:' + r.error);
r = await call('placeOrder', { token: 'Lmem1', name: '王小美', phone: '0912345678', items: [{ id: PID, qty: 1 }] });
const M = DB['會員'].find(m => m.line_id === 'UM1'), O = DB['訂單'].find(o => o.line_id === 'UM1');
ok(r.ok && O && O.name === '王小美' && O.phone === '0912345678' && M.real_name === '王小美' && M.phone === '0912345678', 'LINE 會員填了就能下單,資料存進會員:' + (r.error || JSON.stringify([O && O.name, M.real_name, M.phone])));
// 規格圖片:存起來、前台拿得到;不在圖片清單裡的網址會被丟掉
r = await call('adminSaveProduct', tk, { name: 'UGG 拖鞋', price: 2100, stock: '', unlimited: true, type: '預購', tiers: '', cats: ['美妝'], on: true, vendor: '酷柏', cost: 1500, taxIncl: false, source: '韓國', newBrand: 'UGG',
  img: 'https://x.com/a.png|https://x.com/b.png', specs: [{ n: '白 / US6', q: '' }, { n: '杏 / US6', q: '' }], specImg: { '杏': 'https://x.com/b.png', '白': 'https://evil.com/z.png' } });
const sp = (await call('getShop')).result.products.find(p => p.name === 'UGG 拖鞋');
ok(r.ok && sp && JSON.stringify(sp.specImg) === '{"杏":"https://x.com/b.png"}', '規格圖片存取:' + (r.error || JSON.stringify(sp && sp.specImg)));
// 封鎖偵測:unfollow 記封鎖時間,follow 清掉
{ const rt = createRuntime({ H: code.H, tableData: Object.fromEntries(Object.keys(TABLES).map(n => [n, DB[n].map(r => ({ ...r }))])), kv: KV, props: {}, fetchMap: {} }); Object.assign(globalThis, rt.globals); code.__reset();
  code.INTERNAL.contactSeen_('UM1', '', '', false);
  let ops = rt.collectOps(); const up = ops.find(o => o.table === 'members' && o.rec && o.rec.blocked_at);
  ok(up && up.rec.friend === 'N', '封鎖會記封鎖時間:' + JSON.stringify(up && up.rec.blocked_at));
  for (const o of ops) if (o.table === 'members') Object.assign(DB['會員'].find(r => r.line_id === o.pk), o.rec); }
r = await call('adminMembers', tk); const mm = r.result.members.find(x => x.lid === 'UM1'); ok(mm && mm.blocked && !mm.friend, '後台看得到已封鎖:' + JSON.stringify(mm && mm.blocked));
{ const rt = createRuntime({ H: code.H, tableData: Object.fromEntries(Object.keys(TABLES).map(n => [n, DB[n].map(r => ({ ...r }))])), kv: KV, props: {}, fetchMap: {} }); Object.assign(globalThis, rt.globals); code.__reset();
  code.INTERNAL.contactSeen_('UM1', '', '', true); const up = rt.collectOps().find(o => o.table === 'members'); ok(up && up.rec.friend === 'Y' && up.rec.blocked_at === '', '解除封鎖清掉時間'); }
// 待禁止名單:第一次私訊官方 LINE、暱稱相同 → 自動禁止下單並從名單移除
{ DB['設定'].push({ key: '待禁止名單', value: JSON.stringify([{ name: '善澤', why: '棄單' }, { name: '子萱', why: '棄單' }]) });
  const rt = createRuntime({ H: code.H, tableData: Object.fromEntries(Object.keys(TABLES).map(n => [n, DB[n].map(r => ({ ...r }))])), kv: KV, props: {}, fetchMap: {} }); Object.assign(globalThis, rt.globals); code.__reset();
  code.INTERNAL.contactSeen_('UPB1', '善澤', '', true); code.INTERNAL.contactSeen_('UPB2', '小明', '', true);
  const ops = rt.collectOps(), m1 = ops.find(o => o.table === 'members' && o.rec && o.rec.line_id === 'UPB1'), m2 = ops.find(o => o.table === 'members' && o.rec && o.rec.line_id === 'UPB2');
  const st = ops.filter(o => o.table === 'settings').pop();
  ok(m1 && m1.rec.pay_limit === 'BAN' && m2 && m2.rec.pay_limit !== 'BAN' && st && !/善澤/.test(JSON.stringify(st.rec)) && /子萱/.test(JSON.stringify(st.rec)), '待禁止名單自動套用:' + JSON.stringify([m1 && m1.rec.pay_limit, m2 && m2.rec.pay_limit, st && st.rec])); }
// ---- 舊編輯畫面不能蓋掉新資料 ----
{ let rr = await call('adminProductOne', tk, 'P001'); const v0 = rr.result.ver; ok(rr.ok && v0, 'product ver');
  const base = { id: 'P001', name: rr.result.name, price: rr.result.price, stock: rr.result.stock === '' ? '' : rr.result.stock, unlimited: rr.result.stock === '', type: rr.result.type, tiers: '', cats: rr.result.cats, on: rr.result.on, vendor: rr.result.vendor, cost: rr.result.cost, taxIncl: rr.result.taxIncl, source: rr.result.source, newBrand: '', specs: rr.result.specs.map(n => ({ n, q: rr.result.specQty[n] == null ? '' : rr.result.specQty[n] })) };
  rr = await call('adminSaveProduct', tk, Object.assign({}, base, { price: 777, ver: v0 })); ok(rr.ok, 'save with current ver ok ' + (rr.error || ''));
  rr = await call('adminSaveProduct', tk, Object.assign({}, base, { price: 555, ver: v0 })); ok(!rr.ok && /已經被修改過/.test(rr.error), 'stale ver blocked');
  rr = await call('adminProductOne', tk, 'P001'); ok(rr.result.price === 777 && rr.result.ver !== v0, 'new data kept');
  rr = await call('adminSaveProduct', tk, Object.assign({}, base, { price: 556 })); ok(rr.ok, 'no ver (old client) still saves'); }
// 現貨商品規格一定要填數量、不能無限
{ const b = { name: '德訓鞋客訂', price: 3000, type: '現貨', tiers: '', cats: ['美妝'], on: true, vendor: '酷柏', cost: 2000, taxIncl: true, source: '韓國', newBrand: 'UGG' };
  let rr = await call('adminSaveProduct', tk, Object.assign({}, b, { specs: [{ n: 'EU40', q: 0 }, { n: 'EU39', q: '' }] })); ok(!rr.ok && /EU39/.test(rr.error), '現貨規格沒填數量擋下:' + rr.error);
  rr = await call('adminSaveProduct', tk, Object.assign({}, b, { stock: '', unlimited: true })); ok(!rr.ok && /無限/.test(rr.error), '現貨無限擋下:' + rr.error);
  rr = await call('adminSaveProduct', tk, Object.assign({}, b, { specs: [{ n: 'EU40', q: 0 }, { n: 'EU39', q: 1 }] })); ok(rr.ok, '現貨規格都有數量可存 ' + (rr.error || ''));
  rr = await call('adminSaveProduct', tk, Object.assign({}, b, { type: '預購', unlimited: true, specs: [{ n: 'EU39', q: '' }] })); ok(rr.ok, '預購規格不填數量照常 ' + (rr.error || '')); }
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
