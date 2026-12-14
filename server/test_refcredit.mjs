import * as code from './code.js';
import { TABLES, createRuntime } from './adapter.js';
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const mk = (goods) => {
  const td = Object.fromEntries(Object.keys(TABLES).map(n => [n, []]));
  td['會員'].push({ line_id: 'UX', nickname: 'x', level: '一般會員' });
  td['購物金'].push({ seq: 'G1', line_id: 'UX', granted_at: '2026-11-01', amount: 300, remaining: 300, expires: '2099-01-01', source: '手動發放' });
  td['購物金'].push({ seq: 'G2', line_id: 'UX', granted_at: '2026-12-01', amount: 2140, remaining: 2140, expires: '9999-12-31', source: '退款' });
  td['訂單'].push({ order_id: 'O1', ordered_at: '2026-12-01 10:00:00', name: 'x', status: '已下訂', subtotal: goods, shipping: 0, total: goods, line_id: 'UX', promo_discount: 0, credit_used: 0 });
  td['訂單明細'].push({ id: 1, order_id: 'O1', product_id: 'P1', product_name: 'a', qty: 1, unit_price: goods, line_total: goods, arrival_status: '已到貨', ship_id: '' });
  const rt = createRuntime({ H: code.H, tableData: td, kv: new Map(), props: {}, fetchMap: {} }); Object.assign(globalThis, rt.globals); code.__reset();
  return rt;
};
{ mk(1000); const L = code.INTERNAL.rows_('訂單明細'); const c = code.INTERNAL.shipCalc_(L, { method: '自取', pay: '匯款', ctx: { lid: 'UX' }, credit: 99999 });
  ok(c.allowed === 1000 && c.normCap === 150, '滿千:退款不受限,可折到商品金額 ' + c.allowed + ' normCap ' + c.normCap); }
{ mk(400); const L = code.INTERNAL.rows_('訂單明細'); const c = code.INTERNAL.shipCalc_(L, { method: '自取', pay: '匯款', ctx: { lid: 'UX' }, credit: 99999 });
  ok(c.allowed === 400 && c.normCap === 0, '未滿 500 一般不能用,退款可用 ' + c.allowed); }
{ mk(3000); const L = code.INTERNAL.rows_('訂單明細'); const c = code.INTERNAL.shipCalc_(L, { method: '自取', pay: '匯款', ctx: { lid: 'UX' }, credit: 99999 });
  ok(c.allowed === 2290, '退款 2140 + 一般上限 150 ' + c.allowed);
  const d = code.INTERNAL.spend_('UX', 2290, c.normCap); ok(d.G1 === 150 && d.G2 === 2140, '扣法:一般 150、退款 2140 ' + JSON.stringify(d)); }
{ mk(1000); const d = code.INTERNAL.spend_('UX', 500); ok(d.G1 === 300 && d.G2 === 200, '其他地方照舊先到期先扣 ' + JSON.stringify(d)); }
{ const f = code.INTERNAL.st0_; ok(f('刷卡', 0) === '已刷卡待出貨' && f('匯款', 0) === '已查帳待出貨' && f('刷卡', 10) === '待刷卡' && f('匯款', 5) === '待匯款' && f('付現金', 0) === '待自取通知' && f('賣貨便', 0) === '待出貨', '應付 0 直接待出貨'); }
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
