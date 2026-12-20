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
const call = async (fn, ...args) => { const { body } = await execute({ fn, args, db: fakeDb, env: {} }); return body; };
import { ecpayCfg, encData, decData } from './ecpay.js';
const cfg = ecpayCfg({}); const seen = [];
let mode = 'ok';
globalThis.fetch = async (url, init) => { const b = JSON.parse(init.body); const d = await decData(cfg, b.Data); seen.push({ url, d });
  if (mode === 'q') { const out3 = { RtnCode: 1, IIS_Number: 'AB10000001', IIS_Create_Date: '2026-11-18 12:00:00', IIS_Random_Number: '1234', IIS_Sales_Amount: 910, IIS_Tax_Amount: 43, IIS_Invalid_Status: '0', IIS_Customer_Name: '王小明', IIS_Customer_Phone: '0912345678', IIS_Carrier_Type: '1', IIS_Remain_Allowance_Amt: 910, Items: [{ ItemName: '包包 黑', ItemCount: 1, ItemPrice: 595, ItemAmount: 595 }], q: d };
    return { status: 200, text: async () => JSON.stringify({ TransCode: 1, Data: await encData(cfg, out3) }) }; }
  if (mode === 'dup' || mode === 'void') { const isGet = /GetIssue/.test(url);
    const out2 = !isGet ? { RtnCode: 5000049, RtnMsg: '自訂編號重複' } : { RtnCode: 1, IIS_Number: 'ZZ99999999', IIS_Create_Date: '2026-12-01 10:00:00', IIS_Random_Number: '5678', IIS_Invalid_Status: mode === 'void' ? '1' : '0', IIS_Relate_Number: d.RelateNumber };
    return { status: 200, text: async () => JSON.stringify({ TransCode: 1, Data: await encData(cfg, out2) }) }; }
  const out = mode === 'ok' ? { RtnCode: 1, RtnMsg: '開立發票成功', InvoiceNo: 'AB' + String(10000000 + seen.length), InvoiceDate: '2026-11-18 12:00:00', RandomNumber: '1234' } : { RtnCode: 5000001, RtnMsg: '格式錯誤' };
  return { status: 200, text: async () => JSON.stringify({ TransCode: 1, Data: await encData(cfg, out) }) }; };
let r; const r0 = await call('adminLogin', 'admin', 'Passw0rd!'); const tk = r0.result.token;
const ship = (id, st, extra) => Object.assign({ remit_info: '銀行:富邦銀行(012)\n帳號:8212', ship_id: id, order_id: 'O1', status: st, name: '王小明', phone: '0912-345-678', pay_method: '匯款', receiver: 'x', subtotal: 1000, promo_discount: 100, credit_used: 50, shipping: 60, total: 910, line_id: '', invoice_no: '', invoice_date: '' }, extra || {});
DB['出貨單'].push(ship('S1', '已出貨'), ship('S2', '待匯款'), ship('S3', '已出貨', { phone: '04-1234567' }), ship('S4', '已出貨', { subtotal: 300, promo_discount: 0, credit_used: 0, shipping: 0, total: 300 }));
DB['訂單明細'].push({ order_id: 'O1', product_name: '包包', qty: 1, unit_price: 700, line_total: 700, ship_id: 'S1', spec: '黑' }, { order_id: 'O1', product_name: '帽子', qty: 3, unit_price: 100, line_total: 300, ship_id: 'S1' },
  { order_id: 'O1', product_name: '襪子', qty: 3, unit_price: 100, line_total: 300, ship_id: 'S4' });
r = await call('adminIssueInvoice', tk, ['S1', 'S2', 'S3', 'S4']);
ok(r.ok, 'issue ok ' + (r.error || ''));
console.log(r.result && r.result.msg);
const d1 = seen[0].d; const sum = d1.Items.reduce((t, i) => t + i.ItemAmount, 0);
ok(d1.SalesAmount === 910 && sum === 910, 'S1 amount 910, items sum ' + sum + ' ' + JSON.stringify(d1.Items.map(i => [i.ItemName, i.ItemCount, i.ItemPrice, i.ItemAmount])));
ok(d1.CustomerPhone === '0912345678' && d1.CarrierType === '1', 'phone normalized');
ok(seen.length === 2, 'only 2 sent (S2 status, S3 phone skipped): ' + seen.length);
const S = (id) => DB['出貨單'].find(x => x.ship_id === id);
ok(S('S1').invoice_no.startsWith('測試AB') && S('S4').invoice_no && !S('S2').invoice_no, 'saved: ' + S('S1').invoice_no + ' ' + S('S1').invoice_date);
ok(seen[1].d.Items.length === 1 && seen[1].d.Items[0].ItemCount === 3 && seen[1].d.Items[0].ItemPrice === 100, 'S4 no shipping, qty kept');
r = await call('adminIssueInvoice', tk, ['S1']); ok(r.ok && /已開過發票/.test(r.result.msg) && seen.length === 2, 'no double issue');
r = await call('adminDeleteShip', tk, 'S1'); ok(!r.ok, 'cannot delete invoiced: ' + r.error);
r = await call('adminOrders', tk, {}); 
mode = 'bad'; S('S2').status = '已出貨';
r = await call('adminIssueInvoice', tk, ['S2']); ok(r.ok && /開立失敗 1/.test(r.result.msg) && !S('S2').invoice_no, 'failure reported: ' + r.result.msg.split('\n').slice(-1));
// ---- 不可重複開立 ----
// 1) 同一張出貨單在一次請求裡出現兩次 → 只送一次
mode = 'ok'; DB['出貨單'].push(ship('S6', '已出貨')); let n0 = seen.length;
r = await call('adminIssueInvoice', tk, ['S6', 'S6']); ok(r.ok && seen.length === n0 + 1 && S('S6').invoice_no, 'same id twice in one batch -> issued once');
// 2) 綠界那邊已經開過(例如兩個人同時按、或上次寫回失敗),我們資料庫還沒記到 → 不再開新的,改查回原本那張寫回
DB['出貨單'].push(ship('S7', '已出貨')); mode = 'dup'; n0 = seen.length;
r = await call('adminIssueInvoice', tk, ['S7']); ok(r.ok && /ZZ99999999/.test(S('S7').invoice_no) && seen.filter((x, i) => i >= n0 && /\/Issue$/.test(x.url)).length === 1, 'already issued at ECPay -> recovered existing number, no new invoice: ' + S('S7').invoice_no);
r = await call('adminIssueInvoice', tk, ['S7']); ok(r.ok && /已開過發票/.test(r.result.msg), 'after recovery -> skipped');
// 3) 綠界那張已作廢 → 不會自動重開,回報失敗讓人工處理
DB['出貨單'].push(ship('S8', '已出貨')); mode = 'void';
r = await call('adminIssueInvoice', tk, ['S8']); ok(r.ok && !S('S8').invoice_no && /開立失敗 1/.test(r.result.msg), 'voided at ECPay -> not re-issued automatically');
// ---- 查詢發票 ----
mode = 'q'; n0 = seen.length;
r = await call('adminInvoiceInfo', tk, 'S1');
ok(r.ok && r.result.no === 'AB10000001' && r.result.live && r.result.live.IIS_Random_Number === '1234' && r.result.live.Items.length === 1, 'invoice info from ECPay: ' + (r.ok ? r.result.no : r.error));
ok(seen.length === n0 + 1 && /GetIssue/.test(seen[n0].url) && seen[n0].d.InvoiceNo === 'AB10000001' && seen[n0].d.InvoiceDate === '2026-11-18', 'test-mode invoice queried by number+date');
r = await call('adminInvoiceInfo', tk, 'S2'); ok(!r.ok && /還沒開立/.test(r.error), 'not issued -> error');
r = await call('adminInvoiceInfo', 'bad', 'S1'); ok(!r.ok, 'needs login');
// ---- 超商要已取貨才開、每日自動開立 ----
mode = 'ok';
DB['出貨單'].push(ship('C1', '已出貨', { ship_method: '店到店', pay_method: '賣貨便', shipped_at: '2026-12-07 10:00:00' }), ship('C2', '已取貨', { ship_method: '店到店', pay_method: '賣貨便', shipped_at: '2026-12-05 10:00:00', picked_at: '2026-12-07 15:00:00' }),
  ship('H1', '已出貨', { ship_method: '宅配', shipped_at: '2026-12-07 11:00:00' }), ship('H0', '已出貨', { ship_method: '宅配', shipped_at: '2026-12-01 11:00:00' }), ship('R1', '已退回', { ship_method: '店到店', pay_method: '賣貨便', shipped_at: '2026-12-07 11:00:00' }));
r = await call('adminIssueInvoice', tk, ['C1']); ok(r.ok && /已取貨/.test(r.result.msg) && !S('C1').invoice_no, 'CVS not picked up -> skipped');
const cron = async (k) => { const { body } = await execute({ fn: 'cronInvoice', args: [k], db: fakeDb, env: { props: { INV_CRON_KEY: 'K1', ECPAY_INV_MID: '1', ECPAY_INV_KEY: cfg.key, ECPAY_INV_IV: cfg.iv } } }); return body; };
r = await cron('bad'); ok(!r.ok, 'cron needs key');
DB['設定'].push({ key: '自動開發票起始日', value: '2026-12-07' });
r = await cron('K1');
ok(r.ok && S('C2').invoice_no && S('H1').invoice_no && !S('C1').invoice_no && !S('H0').invoice_no && !S('R1').invoice_no, 'cron issues picked CVS + shipped home since start date only: ' + (r.ok ? r.result.ok : r.error));
const n1 = seen.length; r = await cron('K1'); ok(r.ok && r.result.ok === 0 && seen.length === n1, 'cron second run issues nothing');
// ---- 只開進富邦的款項 ----
mode = 'ok'; DB['出貨單'].push(ship('M1', '已出貨', { remit_info: '銀行:中國信託(822)' }), ship('M2', '已出貨', { remit_info: '' }), ship('M3', '已自取付款', { pay_method: '付現金', ship_method: '自取' }), ship('M4', '已出貨', { pay_method: '刷卡', remit_info: '' }));
r = await call('adminIssueInvoice', tk, ['M1', 'M2', 'M3', 'M4']);
ok(r.ok && !S('M1').invoice_no && !S('M2').invoice_no && !S('M3').invoice_no && S('M4').invoice_no && /中國信託/.test(r.result.msg) && /付現金不開/.test(r.result.msg), 'only Fubon transfer / card / 賣貨便: ' + (r.ok ? r.result.msg.split('\n').filter(x => /M\d/.test(x)).join(' | ') : r.error));
// ---- 手機條碼載具 ----
DB['會員'].push({ line_id: 'UCAR', nickname: '小載', level: '一般會員', friend: 'Y', phone: '0911222333' });
r = await call('adminSetCarrier', tk, 'UCAR', 'abc1234'); ok(!r.ok && /格式/.test(r.error), 'bad carrier rejected: ' + r.error);
r = await call('adminSetCarrier', tk, 'UCAR', ' /abc+123. '); ok(!r.ok, '9 chars rejected');
r = await call('adminSetCarrier', tk, 'UCAR', ' ／ab.12+3 '); ok(r.ok && DB['會員'].find(m => m.line_id === 'UCAR').inv_carrier === '/AB.12+3', 'carrier normalized & saved: ' + (r.ok ? DB['會員'].find(m => m.line_id === 'UCAR').inv_carrier : r.error));
DB['出貨單'].push(ship('V1', '已出貨', { line_id: 'UCAR' }), ship('V2', '已出貨', { line_id: 'UCAR', phone: '' }));
let nv = seen.length; mode = 'ok';
r = await call('adminIssueInvoice', tk, ['V1', 'V2']);
const iv = seen.slice(nv).filter(x => /\/Issue$/.test(x.url)).map(x => x.d);
ok(r.ok && iv.length === 2 && iv.every(d => d.CarrierType === '3' && d.CarrierNum === '/AB.12+3' && d.Print === '0'), 'issued to phone barcode: ' + JSON.stringify(iv.map(d => [d.CarrierType, d.CarrierNum, d.CustomerPhone])));
ok(S('V1').inv_carrier === '/AB.12+3', 'shipment records carrier used');
r = await call('adminSetCarrier', tk, 'UCAR', ''); ok(r.ok && DB['會員'].find(m => m.line_id === 'UCAR').inv_carrier === '', 'carrier cleared');
DB['出貨單'].push(ship('V3', '已出貨', { line_id: 'UCAR' })); nv = seen.length;
r = await call('adminIssueInvoice', tk, ['V3']); ok(r.ok && seen[nv].d.CarrierType === '1' && seen[nv].d.CarrierNum === '', 'no carrier -> ECPay member carrier');
// 正式環境:條碼不存在要擋、財政部維護(查詢失敗)不擋
const prodCall = async (fn, ...args) => { const { body } = await execute({ fn, args, db: fakeDb, env: { props: { ECPAY_INV_MID: '1', ECPAY_INV_KEY: cfg.key, ECPAY_INV_IV: cfg.iv } } }); return body; };
const f0 = globalThis.fetch; let bc = 'N';
globalThis.fetch = async (url, init) => { if (/CheckBarcode/.test(url)) { const d = await decData(cfg, JSON.parse(init.body).Data); seen.push({ url, d }); if (bc === 'X') throw new Error('down'); return { status: 200, text: async () => JSON.stringify({ TransCode: 1, Data: await encData(cfg, { RtnCode: 1, IsExist: bc }) }) }; } return f0(url, init); };
r = await prodCall('adminSetCarrier', tk, 'UCAR', '/ZZZ9999'); ok(!r.ok && /不存在/.test(r.error) && seen[seen.length - 1].d.BarCode === '/ZZZ9999', 'nonexistent barcode rejected: ' + r.error);
bc = 'Y'; r = await prodCall('adminSetCarrier', tk, 'UCAR', '/ZZZ9999'); ok(r.ok && DB['會員'].find(m => m.line_id === 'UCAR').inv_carrier === '/ZZZ9999', 'existing barcode saved');
bc = 'X'; r = await prodCall('adminSetCarrier', tk, 'UCAR', '/YYY8888'); ok(r.ok && DB['會員'].find(m => m.line_id === 'UCAR').inv_carrier === '/YYY8888', 'check unavailable -> format only');
globalThis.fetch = f0;
// ---- 精品分類整張不開 ----
DB['商品'].push({ id: 'PLUX', name: 'GOYARD 包', categories: '精品/包包', price: 50000, stock: 0, on_sale: 'Y' }, { id: 'PNORM', name: '沐浴乳', categories: '韓國美妝香氛保養品', price: 280, stock: 0, on_sale: 'Y' });
DB['出貨單'].push(ship('L1', '已出貨'), ship('L2', '已出貨'), ship('L3', '已出貨', { shipped_at: '2026-12-08 10:00:00' }));
DB['訂單明細'].push({ order_id: 'O1', product_id: 'PLUX', product_name: 'GOYARD 包', qty: 1, ship_id: 'L1' }, { order_id: 'O1', product_id: 'PNORM', product_name: '沐浴乳', qty: 1, ship_id: 'L1' }, { order_id: 'O1', product_id: 'PNORM', product_name: '沐浴乳', qty: 1, ship_id: 'L2' }, { order_id: 'O1', product_id: 'PLUX', product_name: 'GOYARD 包', qty: 1, ship_id: 'L3' });
mode = 'ok'; r = await call('adminIssueInvoice', tk, ['L1', 'L2']);
ok(r.ok && !S('L1').invoice_no && S('L2').invoice_no && /精品/.test(r.result.msg), 'luxury mixed shipment skipped, normal issued: ' + (r.ok ? r.result.msg.split('\n').filter(x => /L1/.test(x)).join('|') : r.error));
nv = seen.length; r = await cron('K1'); ok(r.ok && !S('L3').invoice_no, 'cron skips luxury shipment');
DB['設定'].push({ key: '發票排除分類', value: '' }); r = await call('adminIssueInvoice', tk, ['L1']); ok(r.ok && S('L1').invoice_no, 'empty exclusion setting -> luxury issued');
// ---- 統編發票 ----
{ const T = code.INTERNAL;
  let e1 = ''; try { T.taxId_('12345678'); } catch (e) { e1 = e.message; } ok(/不正確/.test(e1), 'bad 統編 rejected');
  ok(T.taxId_(' 22099131 ') === '22099131', 'good 統編 (TSMC)');
  let e2 = ''; try { T.shipTax_({ taxId: '22099131', taxTitle: '台積電' }, '【店到店】7-11 x(店號 1)｜收件人 王'); } catch (e) { e2 = e.message; } ok(/Email/.test(e2), '統編要填 Email');
  const tx = T.shipTax_({ taxId: '22099131', taxTitle: '台灣積體電路', taxEmail: 'ap@tsmc.com' }, '【宅配】新竹市力行六路8號｜收件人 王'); ok(tx.addr === '新竹市力行六路8號' && tx.email === 'ap@tsmc.com', '宅配用收件地址');
  const tx2 = T.shipTax_({ taxId: '22099131', taxTitle: '台積', taxEmail: 'ap@tsmc.com' }, '【店到店】7-11 x｜收件人 王'); ok(tx2 && tx2.addr === '', '店到店不用地址'); }
DB['會員'].find(m => m.line_id === 'UCAR').inv_carrier = '/AB.12+3';
DB['出貨單'].push(ship('V9', '已出貨', { line_id: 'UCAR', inv_tax_id: '22099131', inv_title: '台灣積體電路', inv_addr: '', inv_email: 'ap@tsmc.com' }));
{ const nv = seen.length; mode = 'ok';
  r = await call('adminIssueInvoice', tk, ['V9']);
  const d = seen.slice(nv).filter(x => /\/Issue$/.test(x.url)).map(x => x.d)[0] || {};
  ok(r.ok && d.CustomerIdentifier === '22099131' && d.Print === '1' && d.CarrierType === '' && d.CarrierNum === '' && d.Donation === '0' && d.CustomerName === '台灣積體電路' && d.CustomerAddr === '電子郵件寄送' && d.CustomerEmail === 'ap@tsmc.com', '統編發票:寄 Email,不存載具 ' + JSON.stringify([d.CustomerIdentifier, d.Print, d.CarrierType, d.CustomerName, d.CustomerAddr, d.CustomerEmail])); }
{ const I = code.INTERNAL, s0 = { 付款方式: '刷卡', 狀態: '已出貨', 配送方式: '宅配', 'LINE ID': 'UNOINV' };
  ok(I.invPayWhy_(s0) === '', '一般會員要開');
}
// 退款購物金(客人之前真的付過錢)要算進發票金額;活動購物金不算
mode = 'ok';
DB['購物金'].push({ seq: 'GR1', line_id: 'Ur', amount: 3005, remaining: 0, source: '退款', expires: '9999-12-31', granted_at: '2026-12-14', note: '', operator: 'x', order_id: '', activity_id: '' },
  { seq: 'GA1', line_id: 'Ur', amount: 100, remaining: 0, source: '活動', expires: '9999-12-31', granted_at: '2026-12-14', note: '', operator: 'x', order_id: '', activity_id: '' });
DB['出貨單'].push(ship('RF1', '已出貨', { pay_method: '刷卡', subtotal: 3100, promo_discount: 95, credit_used: 3005, shipping: 0, total: 0, credit_detail: JSON.stringify({ GR1: 3005 }) }),
  ship('RF2', '已出貨', { pay_method: '刷卡', subtotal: 1000, promo_discount: 0, credit_used: 100, shipping: 0, total: 900, credit_detail: JSON.stringify({ GA1: 100 }) }));
DB['訂單明細'].push({ order_id: 'O1', product_name: '拖鞋', qty: 1, unit_price: 3100, line_total: 3100, ship_id: 'RF1' }, { order_id: 'O1', product_name: '帽子', qty: 1, unit_price: 1000, line_total: 1000, ship_id: 'RF2' });
let nS = seen.length;
r = await call('adminIssueInvoice', tk, ['RF1', 'RF2']); 
const iss = seen.slice(nS).filter(x => /\/Issue$/.test(x.url)).map(x => x.d);
const dR1 = iss.find(d => /^RF1/.test(d.RelateNumber)), dR2 = iss.find(d => /^RF2/.test(d.RelateNumber));
ok(dR1 && dR1.SalesAmount === 3005 && S('RF1').invoice_no, '退款購物金全額折抵:發票開 3005 ' + JSON.stringify(dR1 && dR1.SalesAmount));
ok(dR2 && dR2.SalesAmount === 900, '活動購物金不算:發票開 900 ' + JSON.stringify(dR2 && dR2.SalesAmount));
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
