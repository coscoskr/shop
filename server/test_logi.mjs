import * as code from './code.js';
import { TABLES, createRuntime } from './adapter.js';
import { execute } from './core.js';
const INT = new Set(['stock','qty','used','usage_limit','item_count','valid_days']);
const DB = {}; Object.keys(TABLES).forEach(n => DB[n] = []); let NEXT = 1; const KV = new Map(); let txCount = 0;
const tname = (tbl) => Object.keys(TABLES).find(k => TABLES[k].table === tbl);
const fakeDb = { async withTx(fn) { txCount++; return fn({
  async loadAll() { const td = {}; for (const n in TABLES) { const t = TABLES[n]; td[n] = DB[n].map(r => { const o = {}; for (const k in r) { const v = r[k]; o[k] = (v !== null && typeof v === 'number' && t.numSet.has(k) && !INT.has(k)) ? String(v) : v; } return o; }); } return { tableData: td, kv: KV, props: globalThis.PROPS || {} }; },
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
const call = async (fn, ...args) => { const { body } = await execute({ fn, args, db: fakeDb, env: {} }); return body; };
import { handleEcpayLogi, handleEcpayMap } from './core.js';
import { logiCfg, logiMac } from './ecpay.js';
const cfg = logiCfg({});
const r0 = await call('adminLogin', 'admin', 'Passw0rd!'); const tk = r0.result.token;
DB['設定'].push({ key: '寄件人姓名', value: '陳緯安' }, { key: '寄件人手機', value: '0958072395' });
DB['訂單'].push({ order_id: 'O1', ordered_at: '2026-11-18 10:00:00', name: '王', phone: '0912345678', status: '處理中', subtotal: 1000, shipping: 0, total: 1000, line_id: 'U1' });
DB['出貨單'].push({ ship_id: 'S1', order_id: 'O1', status: '已查帳待出貨', name: '王', phone: '0912-345-678', pay_method: '匯款', receiver: '【店到店】7-11 竹中門市(店號 123456)｜收件人 王小明', ship_method: '店到店', subtotal: 1000, promo_discount: 0, credit_used: 0, shipping: 65, total: 1065, line_id: 'U1', logistics_id: '' });
DB['出貨單'].push({ ship_id: 'S3', order_id: 'O1', status: '待出貨', name: '王', phone: '0912345678', pay_method: '賣貨便', receiver: '【店到店】7-11 某店(店號 111111)｜收件人 王小明', ship_method: '店到店', subtotal: 500, promo_discount: 0, credit_used: 0, shipping: 38, total: 538, line_id: 'U1', logistics_id: '' });
DB['出貨單'].push({ ship_id: 'S4', order_id: 'O1', status: '已查帳待出貨', name: '李', phone: '0922333444', pay_method: '匯款', receiver: '【店到店】全家 台中店(店號 F002)｜收件人 李 大 同', ship_method: '店到店', subtotal: 800, promo_discount: 0, credit_used: 0, shipping: 60, total: 860, line_id: 'U2', logistics_id: '' });
DB['出貨單'].push({ ship_id: 'S5', order_id: 'O1', status: '已查帳待出貨', name: '李', phone: '0922333444', pay_method: '匯款', receiver: '【店到店】全家 台中店(店號 F002)｜收件人 李小姐', ship_method: '店到店', subtotal: 800, promo_discount: 0, credit_used: 0, shipping: 60, total: 860, line_id: 'U2', logistics_id: '' });
DB['出貨單'].push({ ship_id: 'S2', order_id: 'O1', status: '待匯款', name: '王', phone: '0912345678', pay_method: '匯款', receiver: '【店到店】全家 某店(店號 F001)｜收件人 王小明', ship_method: '店到店', subtotal: 500, promo_discount: 0, credit_used: 0, shipping: 65, total: 565, line_id: 'U1', logistics_id: '' });
const S = (id) => DB['出貨單'].find(x => x.ship_id === id);
let sent = null;
globalThis.fetch = async (url, init) => { sent = { url, body: Object.fromEntries(new URLSearchParams(init.body)) }; return { status: 200, text: async () => '1|AllPayLogisticsID=1718546&BookingNote=&CVSPaymentNo=C9876543&CVSValidationNo=1234&CheckMacValue=X' }; };
let r = await call('adminLogiCreate', tk, 'S1');
ok(r.ok && /寄件代碼:C98765431234/.test(r.result.msg), 'create prepaid ' + (r.error || ''));
ok(sent.body.IsCollection === 'N' && sent.body.GoodsAmount === '1000' && sent.body.ReceiverName === '王小明' && sent.body.ReceiverStoreID === '123456' && sent.body.ReceiverCellPhone === '0912345678' && sent.body.SenderName === '陳緯安' && sent.body.LogisticsSubType === 'UNIMARTC2C', 'payload ' + JSON.stringify(sent.body).slice(0, 200));
ok(sent.body.CheckMacValue === logiMac(cfg, sent.body), 'mac ok');
ok(S('S1').logistics_id.startsWith('測試:1718546|C9876543|1234|UNIMARTC2C') && S('S1').carrier === '7-11', 'saved ' + S('S1').logistics_id);
r = await call('adminLogiCreate', tk, 'S1'); ok(!r.ok, 'no double: ' + r.error);
r = await call('adminLogiCreate', tk, 'S2'); ok(!r.ok && /還沒付款/.test(r.error), 'unpaid blocked: ' + r.error);
r = await call('adminLogiCreate', tk, 'S3'); ok(!r.ok && /賣貨便後台/.test(r.error), '賣貨便 blocked: ' + r.error);
r = await call('adminLogiBatch', tk, ['S1', 'S2', 'S3', 'S4', 'S5']);
ok(r.ok && /已產生 1 張/.test(r.result.msg) && /略過 4 張/.test(r.result.msg) && /李小姐/.test(r.result.msg), 'batch ' + (r.error || r.result.msg));
ok(S('S4').tracking_no === 'C98765431234' && S('S4').carrier === '全家' && sent.body.ReceiverName === '李大同' && sent.body.LogisticsSubType === 'FAMIC2C', 'batch saved ' + S('S4').tracking_no);
r = await call('adminUpdateShip', tk, 'S4', { st: '已查帳待出貨', fee: 60, method: '店到店', rname: '李大同', cvs: '7-11', store: '某店', co: '', no: '' });
ok(!r.ok && /清除物流單/.test(r.error), 'recv locked: ' + r.error);
r = await call('adminLogiClear', tk, 'S4'); ok(r.ok && S('S4').logistics_id === '' && S('S4').tracking_no === '', 'clear');
r = await call('adminLogiPrint', tk, 'S1'); ok(r.ok && /PrintUniMartC2COrderInfo/.test(r.result.action) && r.result.fields.CVSValidationNo === '1234', 'print fields');
const cb = async (code) => { const p = { MerchantID: cfg.mid, MerchantTradeNo: 'S1LX', RtnCode: code, RtnMsg: 'x', AllPayLogisticsID: '1718546', LogisticsType: 'CVS', LogisticsSubType: 'UNIMARTC2C', GoodsAmount: '1065', UpdateStatusDate: '2026/11/20 10:00:00', ReceiverName: '王小明', ReceiverPhone: '', ReceiverCellPhone: '0912345678', ReceiverEmail: '', ReceiverAddress: '', CVSPaymentNo: 'C9876543', CVSValidationNo: '1234', BookingNote: '' }; p.CheckMacValue = logiMac(cfg, p); return handleEcpayLogi({ rawBody: new URLSearchParams(p).toString(), db: fakeDb, env: {} }); };
globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => '{}' });
r = await cb('300'); ok(r === '1|OK' && S('S1').status === '已查帳待出貨', '300 not shipped');
r = await cb('2068'); ok(r === '1|OK' && S('S1').status === '已出貨' && !!S('S1').shipped_at, '2068 → 已出貨 ' + S('S1').status);
r = await cb('2068'); ok(r === '1|OK' && S('S1').status === '已出貨', '2068 repeat ok');
r = await cb('2063'); ok(r === '1|OK', 'arrive cb');
{ const st0 = S('S1').status; S('S1').status = '已查帳待出貨'; S('S1').shipped_at = ''; r = await cb('3032'); ok(r === '1|OK' && S('S1').status === '已出貨', '全家 3032 賣家已到門市寄件 → 已出貨 ' + S('S1').status); }
{ let pushed = 0; globalThis.fetch = async (u) => { if (/line\.me/.test(String(u))) pushed++; return { ok: true, status: 200, text: async () => '{}' }; };
  S('S1').status = '已出貨'; r = await cb('2067'); ok(r === '1|OK' && S('S1').status === '已取貨' && !!S('S1').picked_at && pushed === 0, '2067 已取件 → 已取貨, no LINE ' + S('S1').status + ' pushed=' + pushed);
  r = await cb('2067'); ok(r === '1|OK' && S('S1').status === '已取貨', '2067 repeat ok');
  S('S1').status = '已查帳待出貨'; S('S1').shipped_at = ''; r = await cb('3022'); ok(S('S1').status === '已取貨' && !!S('S1').shipped_at, '3022 directly → 已取貨 with shipped time');
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => '{}' }); }
S('S1').status = '已出貨'; r = await cb('2074'); ok(r === '1|OK' && S('S1').status === '已出貨', 'prepaid return: status kept');
r = await handleEcpayLogi({ rawBody: 'MerchantID=' + cfg.mid + '&AllPayLogisticsID=1&CheckMacValue=BAD', db: fakeDb, env: {} }); ok(r.startsWith('0|'), 'bad mac');
const html = await handleEcpayMap({ rawBody: 'LogisticsSubType=FAMIC2C&CVSStoreID=F012&CVSStoreName=' + encodeURIComponent('全家台中店') + '&CVSAddress=x', db: fakeDb, env: {} });
ok(/^https:.*#cvs=/.test(html) && /F012/.test(decodeURIComponent(html)), 'map redirect');
// 切換成超商取貨付款(ECPAY_LOGI_FROM):切換前建立的賣貨便出貨單照舊賣貨便、不能建綠界物流單;切換後的會代收貨款
globalThis.PROPS = { ECPAY_LOGI_FROM: '2000-01-01 00:00:00' };
S('S3').created_at = '1999-12-31 10:00:00';
r = await call('adminLogiCreate', tk, 'S3'); ok(!r.ok && /賣貨便後台/.test(r.error), 'legacy 賣貨便 still blocked after switch: ' + r.error);
r = await call('adminOrders', tk); ok(r.ok && r.result.logiLive === true, 'logi live after FROM');
DB['出貨單'].push({ ship_id: 'S9', order_id: 'O1', status: '待出貨', name: '王', phone: '0912345678', pay_method: '賣貨便', receiver: '【店到店】7-11 新店(店號 222222)｜收件人 王小明', ship_method: '店到店', subtotal: 500, promo_discount: 0, credit_used: 0, shipping: 60, total: 560, line_id: 'U1', logistics_id: '', created_at: '2026-12-01 01:00:00' });
globalThis.fetch = async (url, init) => { sent = { url, body: Object.fromEntries(new URLSearchParams(init.body)) }; return { status: 200, text: async () => '1|AllPayLogisticsID=99&CVSPaymentNo=C1&CVSValidationNo=1&CheckMacValue=X' }; };
r = await call('adminLogiCreate', tk, 'S9'); ok(r.ok && sent.body.IsCollection === 'Y' && sent.body.CollectionAmount === '560' && sent.body.GoodsAmount === '560', 'new COD → collection 560 ' + (r.error || JSON.stringify(sent && sent.body).slice(0, 120)));
globalThis.PROPS = {};
// 同箱:付款方式不同不能合併時,子單跟著主單的物流單號與貨態
globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => '{}' });
DB['出貨單'].push({ ship_id: 'S1B', order_id: 'O1', status: '已刷卡待出貨', name: '王', phone: '0912345678', line_id: S('S1').line_id || '', pay_method: '刷卡', receiver: S('S1').receiver, ship_method: '店到店', subtotal: 300, promo_discount: 0, credit_used: 0, shipping: 0, total: 300, created_at: '2026-11-20 10:00:00' });
r = await call('adminShipBox', tk, 'S1B', 'S4'); ok(!r.ok, 'box other customer? ' + (r.error || 'ok'));
r = await call('adminShipBox', tk, 'S1B', 'S1'); ok(r.ok && S('S1B').tracking_no === S('S1').tracking_no, 'box set, tracking copied ' + (r.error || S('S1B').tracking_no));
r = await call('adminLogiCreate', tk, 'S1B'); ok(!r.ok && /同一箱/.test(r.error), 'kid cannot create logi: ' + r.error);
S('S1').status = '已查帳待出貨'; S('S1').shipped_at = '';
{ let pushed = 0; globalThis.fetch = async (u) => { if (/line\.me/.test(String(u))) pushed++; return { ok: true, status: 200, text: async () => '{}' }; };
  r = await cb('2068'); ok(S('S1').status === '已出貨' && S('S1B').status === '已出貨' && !!S('S1B').shipped_at, 'kid shipped with parent ' + S('S1B').status);
  r = await cb('2067'); ok(S('S1B').status === '已取貨', 'kid picked with parent ' + S('S1B').status); }
console.log(DB['操作紀錄'].slice(-4).map(x => x.action + ' ' + x.detail));
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
