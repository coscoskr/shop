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


const P0={ ...base, name:'氣墊', vendor:'酷柏', price:1200, cost:800 }; let id;
const sv=async(specs,x={})=>{const q=await call('adminSaveProduct',tk,{...P0,...(id?{id}:{}),specs,...x}); if(!q.ok) return q.error; id=DB['商品'].find(p=>p.name==='氣墊').id; return ''};
const st=(k)=>{const r=DB['設定'].find(s=>s.key===k+' '+id);return r?r.value:''}, inn=()=>Number(DB['商品_內部'].find(p=>p.product_id===id).cost);
let e=await sv([{n:'粉餅',q:'',p:'',c:''},{n:'補充蕊',q:'',p:'600',c:'350'},{n:'贈品',q:'',p:'',c:'0'}]); ok(!e,'save '+e); ok(st('規格成本')==='{"補充蕊":350,"贈品":0}','存成本 '+st('規格成本'));
const ap=async()=>(await call('adminProductOne',tk,id)).result; const a0=await ap(); ok(a0.specCost['補充蕊']===350&&a0.cost===800,'後台帶回');
KV.delete('shop1'); r=await call('getShop'); ok(!/specCost|"cost"|350/.test(JSON.stringify(r)),'前台看不到成本');
r=await call('placeOrder',{name:'王',phone:'0912345678',items:['粉餅','補充蕊','贈品'].map(k=>({id:id+'~'+k,qty:1}))}); ok(r.ok,'order '+(r.error||''));
const L=()=>DB['訂單明細'].filter(l=>String(l.product_id).startsWith(id)); const cs=()=>L().map(l=>l.spec+Number(l.cost)).join(); ok(cs()==='粉餅800,補充蕊350,贈品0','訂單成本 '+cs());
ok(!/"cost"/.test(JSON.stringify((await call('memberOrders','Lt0912345678')).result)),'會員看不到成本');
r=await call('adminAddStockIn',tk,{pid:id,spec:'補充蕊',qty:3,arrived:false}); ok(r.ok&&Number(DB['庫存進貨'].at(-1).cost)===350,'庫存進貨用規格成本 '+(r.error||'')); ok(r.result.products.find(p=>p.id===id).specCost['補充蕊']===350,'庫存表');
const rt=(f)=>{const R=createRuntime({H:code.H,tableData:Object.fromEntries(Object.keys(TABLES).map(n=>[n,DB[n].map(x=>({...x}))])),kv:KV,props:{},fetchMap:{}});Object.assign(globalThis,R.globals);code.__reset();f();for(const o of R.collectOps()){const n=tname(o.table),t=TABLES[n];if(o.kind==='update')Object.assign(DB[n].find(x=>String(x[o.pkcol])===String(o.pk)),o.rec);else if(o.kind!=='delete'){const q={...o.rec};if(t.hasId)q.id=NEXT++;DB[n].push(q)}}};
rt(()=>code.INTERNAL.cbInnCost_({[id+'~補充蕊']:380})); ok(inn()===800&&/"補充蕊":380/.test(st('規格成本')),'補充蕊進價不蓋粉餅成本 '+inn()+st('規格成本'));
rt(()=>code.INTERNAL.cbInnCost_({[id+'~粉餅']:820})); ok(inn()===820&&/380/.test(st('規格成本')),'粉餅進價改商品成本');
rt(()=>code.INTERNAL.cbInnCost_({[id]:810})); ok(inn()===810,'舊格式(只有商品ID)照舊');
const kc=L().find(l=>l.spec==='補充蕊'); r=await call('adminLineInfo',tk,[kc.order_id+'|'+kc.product_id],{cost:'390'}); ok(r.ok&&inn()===810&&/390/.test(st('規格成本')),'手動改進貨成本只動該規格 '+(r.error||'')+inn()+st('規格成本'));
e=await sv([{n:'粉餅',q:'',o:'粉餅'},{n:'補充蕊2',q:'',o:'補充蕊'},{n:'贈品',q:'',o:'贈品'}],{cost:810}); ok(!e&&/"補充蕊2":390/.test(st('規格成本'))&&/"補充蕊2":600/.test(st('規格價格')),'改名+舊畫面不清掉 '+e+st('規格成本')+st('規格價格'));
for(const b of ['-1','abc']){e=await sv([{n:'粉餅',q:'',c:b}]);ok(/成本不正確/.test(e),'擋 '+b+' '+e)}
// 自動補:有單獨價格但還沒填成本的規格,第一次進價記在該規格
e=await sv([{n:'粉餅',q:'',o:'粉餅',p:'',c:''},{n:'補充蕊2',q:'',o:'補充蕊2',p:'600',c:''},{n:'贈品',q:'',o:'贈品',p:'',c:''}],{cost:810}); ok(!e&&st('規格成本')==='','清空');
rt(()=>code.INTERNAL.cbInnCost_({[id+'~補充蕊2']:400,[id+'~粉餅']:810})); ok(inn()===810&&st('規格成本')==='{"補充蕊2":400}','單獨定價的規格自動記自己的成本');
// 原本沒成本 → 補上
id=undefined; P0.name='眼影'; P0.cost=''; const sv2=async(sp,c)=>{const q=await call('adminSaveProduct',tk,{...P0,...(id?{id}:{}),cost:c,specs:sp}); id=DB['商品'].find(p=>p.name==='眼影').id; return q.error||''};
await sv2([{n:'A',q:'',c:''},{n:'B',q:'',c:''}],''); await call('placeOrder',{name:'王',phone:'0912345678',items:[{id:id+'~A',qty:1},{id:id+'~B',qty:1}]}); 
await sv2([{n:'A',q:'',o:'A',c:''},{n:'B',q:'',o:'B',c:'100'}],''); ok(L().map(l=>l.spec+(l.cost==null?'':l.cost)).join()==='A,B100','只補有填的規格 '+L().map(l=>l.spec+l.cost).join());
await sv2([{n:'A',q:'',o:'A',c:''},{n:'B',q:'',o:'B',c:'100'}],'200'); ok(cs()==='A200,B100','再補商品成本 '+cs());
process.exit(fails?1:0);
