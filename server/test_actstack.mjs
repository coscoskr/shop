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
const base = { price: 1000, type: '預購', arrival: '下單後3週', tiers: '', cats: ['美妝'], on: true, vendor: '酷柏', cost: 600, taxIncl: true, source: '', newBrand: 'HT', unlimited: true, stock: '', specs: [] };
await call('adminSaveProduct', tk, { ...base, name: '乳液' });
const id = DB['商品'].find(p => p.name === '乳液').id;
r = await call('adminSaveCode', tk, { code: 'LOVECOS', type: '百分比', value: 5, on: true, note: '', limit: '', from: '', to: '', min: '' });
ok(r.ok, 'code ' + (r.error || ''));
// 不勾疊加:取最划算
r = await call('adminSaveActivity', tk, { name: '跨年滿2027折127', from: '', to: '', scope: '全館', val: '', lv: '', type: '折金額', num: 127, min: 2027, when: '', days: '', on: true });
ok(r.ok, 'act ' + (r.error || ''));
let q = (await call('quote', '', [{ id, qty: 3 }], false, 'LOVECOS')).result;
ok(q.discount === 150, '不疊加 取最大 150(95折) got ' + q.discount + ' ' + q.dname);
// 勾疊加
const aid = r.result[0].id;
r = await call('adminSaveActivity', tk, { id: aid, name: '跨年滿2027折127', from: '', to: '', scope: '全館', val: '', lv: '', type: '折金額', num: 127, min: 2027, when: '', days: '', on: true, stack: true });
ok(r.ok && r.result.find(a => a.id === aid).stack === true, 'stack saved');
q = (await call('quote', '', [{ id, qty: 3 }], false, 'LOVECOS')).result;
ok(q.discount === 277 && /LOVECOS \+ 跨年/.test(q.dname), '疊加 150+127=277 got ' + q.discount + ' ' + q.dname);
q = (await call('quote', '', [{ id, qty: 2 }], false, 'LOVECOS')).result;
ok(q.discount === 100, '未滿2027 只有95折 got ' + q.discount + ' ' + q.dname);
q = (await call('quote', '', [{ id, qty: 3 }], false, '')).result;
ok(q.discount === 127, '沒折扣碼 只有127 got ' + q.discount);
r = await call('placeOrder', { name: '王小明', phone: '0912345678', email: 'a@b.co', items: [{ id, qty: 3 }], code: 'LOVECOS' });
ok(r.ok, 'order ' + (r.error || ''));
const o = DB['訂單'][DB['訂單'].length - 1];
ok(Number(o.promo_discount) === 277 && Number(o.total) === 2723 && String(o.discount_code).toUpperCase() === 'LOVECOS', 'order disc ' + o.promo_discount + ' total ' + o.total + ' ' + o.promo_name + ' code ' + o.discount_code);
ok(Number(DB['折扣碼'].find(c => c.code === 'LOVECOS').used) === 1, 'code used 1');
// 前 N 名:名額 1 筆,折 270,可疊加;用完換 127
r = await call('adminSaveActivity', tk, { name: '前1名折270', from: '', to: '', scope: '全館', val: '', lv: '', type: '折金額', num: 270, min: 2027, when: '', days: '', on: true, stack: true, cap: 1 });
ok(r.ok && r.result.find(a => a.name === '前1名折270').cap === 1, 'cap saved ' + (r.error || ''));
q = (await call('quote', '', [{ id, qty: 3 }], false, 'LOVECOS')).result;
ok(q.discount === 420 && /前1名折270/.test(q.dname) && !/跨年/.test(q.dname), '前1名 150+270 got ' + q.discount + ' ' + q.dname);
r = await call('placeOrder', { name: '李', phone: '0911111111', email: 'a@b.co', items: [{ id, qty: 3 }], code: 'LOVECOS' });
ok(r.ok && Number(DB['訂單'][DB['訂單'].length - 1].promo_discount) === 420, 'order1 420');
q = (await call('quote', '', [{ id, qty: 3 }], false, 'LOVECOS')).result;
ok(q.discount === 277 && /跨年/.test(q.dname), '名額用完 換127 got ' + q.discount + ' ' + q.dname);
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
