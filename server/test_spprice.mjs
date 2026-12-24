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
const base = { price: 1200, type: '預購', arrival: '下單後4週', tiers: '', cats: ['美妝'], on: true, vendor: '酷柏', cost: 900, taxIncl: true, source: '', newBrand: 'TB', unlimited: true, stock: '' };

let id; const S=(p1,p2,x={})=>({ ...base, ...(id?{id}:{}), name:'氣墊', price:1200, tiers:'2=1100', fnN:'', fnP:'', specs:[{n:'粉餅',q:'',o:x.o?'粉餅':'',p:p1},{n:x.n||'補充蕊',q:'',o:x.o||'',p:p2}], ...(x.d||{}) });
r = await call('adminSaveProduct', tk, S('', '600')); ok(r.ok,'save '+(r.error||'')); id=DB['商品'].find(p=>p.name==='氣墊').id;
ok(JSON.stringify(r.result.find(p=>p.id===id).specPrice)==='{"補充蕊":600}','後台帶回');
let sh=async()=>{KV.delete('shop1');return (await call('getShop')).result.products.find(p=>p.id===id)}; ok((await sh()).specPrice['補充蕊']===600,'前台帶價');
const Q=async(m)=>{const q=await call('adminProxyQuote',tk,{name:'王',phone:'0911111111',items:Object.entries(m).map(([k,v])=>({id:id+'~'+k,qty:v}))});return q.result.ok?q.result.lines.map(l=>l.spec+l.unit+'x'+l.qty).join()+'='+q.result.sub:q.result.msg};
const T=async(m,w,t)=>{const g=await Q(m);ok(g===w,t+' '+g)};
await T({粉餅:1,補充蕊:1},'粉餅1200x1,補充蕊600x1=1800','各自價格;補充蕊不湊階梯');
await T({粉餅:2,補充蕊:3},'粉餅1100x2,補充蕊600x3=4000','階梯只算粉餅');
r = await call('placeOrder',{name:'王',phone:'0912345678',items:[{id:id+'~粉餅',qty:1},{id:id+'~補充蕊',qty:2}]}); ok(r.ok,'order '+(r.error||''));
const L=DB['訂單明細'].filter(l=>String(l.product_id).startsWith(id)); ok(L.map(l=>l.spec+':'+l.unit_price+':'+l.line_total).join()==='粉餅:1200:1200,補充蕊:600:1200','訂單明細 '+L.map(l=>l.spec+':'+l.unit_price+':'+l.line_total).join());
r = await call('adminSaveProduct',tk,S('','600',{o:'補充蕊',d:{fnN:'1',fnP:'999'}})); ok(r.ok,'fn '+(r.error||''));
await T({粉餅:1,補充蕊:1},'粉餅999x1,補充蕊600x1=1599','前N件特價:賣掉的補充蕊不占名額');
r = await call('adminSaveProduct',tk,S('','600',{o:'補充蕊',n:'補充蕊(替換)'})); ok((await sh()).specPrice['補充蕊(替換)']===600,'改名跟著走');
r = await call('adminSaveProduct',tk,{...S('','',{o:'補充蕊(替換)',n:'補充蕊(替換)'}),specs:[{n:'粉餅',q:''},{n:'補充蕊(替換)',q:''}]}); ok(r.ok&&(await sh()).specPrice['補充蕊(替換)']===600,'舊畫面沒帶價格欄不會清掉');
DB['活動']&&0;
for (const b of ['0','-5','abc']) { r=await call('adminSaveProduct',tk,S('',b,{o:'補充蕊(替換)',n:'補充蕊(替換)'})); ok(!r.ok&&/價格不正確/.test(r.error),'擋 '+b+' '+r.error); }
r = await call('adminSaveProduct',tk,S('1200','',{o:'補充蕊(替換)',n:'補充蕊(替換)'})); ok(r.ok&&Object.keys((await sh()).specPrice).length===0,'清空=用單價');
await T({粉餅:1,'補充蕊(替換)':1},'粉餅1100x1,補充蕊(替換)1100x1=2200','清空後照舊合併階梯');
r = await call('adminSaveProduct',tk,{...S('','600',{o:'補充蕊(替換)',n:'補充蕊(替換)'}),tiers:'2=2000'}); ok(!r.ok&&/請改填 2=1000/.test(r.error),'擋總價 '+r.error);
process.exit(fails?1:0);
