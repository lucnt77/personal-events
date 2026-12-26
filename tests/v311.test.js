import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {elapsedCalendar,weddingElapsed} from "../dist/core.js";
import {repairEntries,repairLedger,sortRepairEntries,deleteRepair,latestPrice,maintenanceDue,previousRepairs} from "../dist/maintenance-core.js";
import {exportRepairRows} from "../dist/maintenance-excel.js";
import {dashboardSelection,DASHBOARD_OPTIONS,readDashboard,writeDashboard} from "../dist/dashboard-core.js";
import {topDialog,outsideDialog,cancelDialog,installDialogDismiss} from "../dist/ui-dialog.js";
const vehicle={id:"v1",name:"Xe SH",odometer:40000};
const plan={id:"p1",revision:3,vehicle_id:"v1",part:"Dầu máy",last_date:"2026-11-01",last_km:31930,interval_km:3000,interval_months:6,interval_days:null,notes:"Mới nhất",history:[{date:"2025-12-28",km:25292,price:90000},{date:"2026-06-23",km:35000,price:270000,notes:"Liqui"},{date:"2026-11-01",km:31930,price:300000,current:true}]};
test("all four history orders, without modifying source or repair identifiers",()=>{
 const rows=repairEntries([plan]),before=structuredClone(rows);
 assert.deepEqual(sortRepairEntries(rows,"date-desc").map(r=>r.index),[2,1,0]);
 assert.deepEqual(sortRepairEntries(rows,"date-asc").map(r=>r.index),[0,1,2]);
 assert.deepEqual(sortRepairEntries(rows,"km-desc").map(r=>r.index),[1,2,0]);
 assert.deepEqual(sortRepairEntries(rows,"km-asc").map(r=>r.index),[0,2,1]);
 assert.deepEqual(rows,before);
});
test("delete a repair selected in km-sorted view; keep latest price and interval",()=>{
 const copy=structuredClone(plan),row=sortRepairEntries(repairEntries([plan]),"km-desc")[0];
 const result={...plan,...deleteRepair(plan,row.index)};
 assert.deepEqual(plan,copy);assert.equal(repairLedger(result).length,2);
 assert.equal(result.last_date,plan.last_date);assert.equal(latestPrice(result),300000);
 assert.equal(result.interval_km,3000);assert.deepEqual(previousRepairs(result),[plan.history[0]]);
 assert.equal(maintenanceDue(result,vehicle,"2026-12-24").km,34930);
 assert.equal(vehicle.odometer,40000);
});
test("delete latest repair promotes previous with its correct date, km, price and notes",()=>{
 const result={...plan,...deleteRepair(plan,2)};
 assert.equal(result.last_date,"2026-06-23");assert.equal(result.last_km,35000);
 assert.equal(latestPrice(result),270000);assert.equal(result.notes,"Liqui");assert.equal(result.interval_months,6);
 assert.equal(maintenanceDue(result,vehicle,"2026-12-24").km,38000);
 assert.equal(maintenanceDue(result,vehicle,"2026-12-24").date,"2026-12-23");
 assert.equal(exportRepairRows([vehicle],[result]).length,3);
});
test("deletion of final repair is explicit, legacy/duplicates distinguish indices, invalid rejected",()=>{
 const one={...plan,history:[]};assert.equal(deleteRepair(one,0),null);
 assert.throws(()=>deleteRepair(plan,3),/Không tìm thấy/);
 const duplicate={...plan,history:[{date:"2026-06-23",km:35000,price:0},{date:"2026-06-23",km:35000,price:999}]};
 const change={...duplicate,...deleteRepair(duplicate,1)};
 assert.equal(previousRepairs(change).length,1);assert.equal(previousRepairs(change)[0].price,0);
 assert.equal(latestPrice(change),null);
});
test("elapsed wedding age is civil calendar years/months/days, clamped month ends/leap years",()=>{
 assert.deepEqual(elapsedCalendar("2023-09-19","2026-12-24"),{years:3,months:3,days:5});
 assert.equal(weddingElapsed("2023-09-19","2026-12-24"),"Đã cưới 3 năm 3 tháng 5 ngày");
 assert.equal(weddingElapsed("2024-02-29","2025-02-28"),"Đã cưới 1 năm");
 assert.equal(weddingElapsed("2025-01-31","2025-03-02"),"Đã cưới 1 tháng 2 ngày");
 assert.equal(weddingElapsed("2026-12-23","2026-12-24"),"Đã cưới 1 ngày");
 assert.equal(weddingElapsed("2026-12-24","2026-12-24"),"Cưới hôm nay");
 assert.equal(weddingElapsed("2026-12-25","2026-12-24"),null);
 assert.equal(elapsedCalendar("2025-02-30","2026-12-24"),null);
});
test("dashboard preference default, empty/partial selection, isolation and corrupt storage",()=>{
 const map=new Map(),storage={getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value)};
 const defaults=DASHBOARD_OPTIONS.map(x=>x[0]);assert.deepEqual(readDashboard(storage,"a","p"),defaults);
 assert.deepEqual(writeDashboard(storage,"a","p",["nearest","calendar","unknown","nearest"]),["nearest","calendar"]);
 assert.deepEqual(readDashboard(storage,"a","p"),["nearest","calendar"]);
 assert.deepEqual(readDashboard(storage,"b","p"),defaults);
 assert.deepEqual(readDashboard(storage,"a","p2"),defaults);
 writeDashboard(storage,"a","p",[]);assert.deepEqual(readDashboard(storage,"a","p"),[]);
 assert.deepEqual(dashboardSelection({bad:true}),defaults);
 map.set([...map.keys()][0],"not JSON");assert.deepEqual(readDashboard(storage,"a","p"),defaults);
});
function fakeDialog(block=false){
 const dialog={open:true,closed:0,getBoundingClientRect:()=>({left:20,right:120,top:30,bottom:160}),dispatchEvent:()=>!block,close(){this.closed++;this.open=false}};
 return dialog;
}
test("dialog target geometry, top modal and cancel guards",()=>{
 const first=fakeDialog(),second=fakeDialog(true),doc={querySelectorAll:()=>[first,second].filter(d=>d.open)};
 assert.equal(topDialog(doc),second);
 assert.equal(outsideDialog({target:second,clientX:3,clientY:3},second),true);
 assert.equal(outsideDialog({target:second,clientX:50,clientY:50},second),false);
 assert.equal(outsideDialog({target:{},clientX:3,clientY:3},second),false);
 assert.equal(cancelDialog(second),true);assert.equal(second.closed,0);
 cancelDialog(first);assert.equal(first.closed,1);
});
test("outside tap dismisses only top dialog; inside click or drag-out does not",()=>{
 const first=fakeDialog(),second=fakeDialog(),handlers={};
 const doc={querySelectorAll:()=>[first,second].filter(d=>d.open),addEventListener:(name,fn)=>handlers[name]=fn};
 installDialogDismiss(doc);
 const e=(dialog,x,y)=>({target:dialog,clientX:x,clientY:y,button:0,isPrimary:true,pointerId:1,preventDefault(){},stopImmediatePropagation(){}});
 handlers.pointerdown(e(second,50,50));handlers.click(e(second,1,1));assert.equal(second.closed,0);
 handlers.pointerdown(e(second,1,1));handlers.click(e(second,50,50));assert.equal(second.closed,0);
 handlers.pointerdown(e(second,1,1));handlers.pointercancel();handlers.click(e(second,1,1));assert.equal(second.closed,0);
 handlers.pointerdown(e(second,1,1));handlers.click(e(second,1,1));assert.equal(second.closed,1);assert.equal(first.closed,0);
});
test("wiring connects sort, deletion, dashboard preferences, and root Android back confirmation",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const v=read("dist/vehicles.js"),app=read("dist/app.js"),html=read("dist/index.html");
 assert.match(v,/historySort/);assert.match(v,/partHistorySort/);assert.match(v,/deleteRepair\(old,index\)/);assert.match(v,/cloud\.tableDelete\(PT,old.id,old.revision\)/);assert.match(v,/await persist\(PT,payload,old,true\)/);
 assert.match(app,/installDialogDismiss\(\)/);assert.match(app,/weddingElapsed\(d,today\(\)\)/);assert.match(app,/writeDashboard\(localStorage/);assert.match(html,/id="dashboardDialog"/);
 const native=read("android/app/src/main/java/vn/sosukien/mobile/MainActivity.java");
 assert.match(native,/window\.SSKHandleBack/);assert.match(native,/setPositiveButton\("Đóng ứng dụng",\(d,i\)->finish\(\)\)/);assert.match(native,/if\(!"true"\.equals\(value\)\)confirmExit\(\)/);
 assert.match(read("android/app/src/main/AndroidManifest.xml"),/enableOnBackInvokedCallback="false"/);
 assert.ok(Number(read("android/app/build.gradle").match(/versionCode (\d+)/)[1])>=4000);
});
