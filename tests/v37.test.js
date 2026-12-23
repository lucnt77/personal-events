import {test} from "node:test";
import assert from "node:assert/strict";
import {repairLedger,repairEntries,editRepair,latestPrice,previousRepairs,maintenanceDue,replacementWithPrice} from "../dist/maintenance-core.js";
import {exportRepairRows} from "../dist/maintenance-excel.js";
const today="2026-12-23",vehicle={id:"v1",name:"Xe SH",odometer:40000};
const old={id:"p1",revision:3,vehicle_id:"v1",part:"Dầu máy",last_date:"2026-11-01",last_km:31930,interval_km:3000,interval_months:6,interval_days:null,notes:"Liqui xanh",history:[{date:"2025-12-28",km:25292,price:90000},{date:"2026-06-23",km:28810,price:270000,notes:"Liqui"},{date:"2026-11-01",km:31930,price:300000,current:true}]};
test("repair history includes current and previous repairs, ordered newest first and scoped to vehicle/part",()=>{
 const p2={...old,id:"p2",part:"DẦU  MÁY",last_date:"2024-01-01",last_km:1000,history:[],notes:"cũ"};
 const p3={...old,id:"p3",vehicle_id:"v2"};
 const p4={...old,id:"p4",part:"Lọc gió"};
 const list=repairEntries([old,p2,p3,p4],"v1","Dầu máy");
 assert.equal(list.length,4);assert.deepEqual(list.map(x=>x.date),["2026-11-01","2026-06-23","2025-12-28","2024-01-01"]);assert.equal(list[0].notes,"Liqui xanh");assert.equal(list[0].current,true);assert.equal(list[1].index,1);assert.equal(list.at(-1).planId,"p2");
 assert.equal(repairEntries([old,p2,p3,p4]).length,10);
});
test("editing past repair changes only that entry and does not add another or change the cycle",()=>{
 const copy=structuredClone(old);
 const changed={...old,...editRepair(old,1,{date:"2026-06-24",km:28820,price:"250000",notes:"Sửa giá"},today,vehicle)};
 assert.deepEqual(old,copy);assert.equal(changed.history.length,old.history.length);
 assert.deepEqual(previousRepairs(changed),[old.history[0],{date:"2026-06-24",km:28820,price:250000,notes:"Sửa giá"}]);
 assert.equal(changed.last_date,old.last_date);assert.equal(changed.last_km,old.last_km);assert.equal(latestPrice(changed),300000);assert.equal(changed.notes,old.notes);assert.equal(maintenanceDue(changed,vehicle,today).km,34930);
});
test("editing latest repair earlier promotes next-most-recent; old notes and prices retained",()=>{
 const corrected={...old,...editRepair(old,2,{date:"2026-01-01",km:26000,price:0,notes:"Miễn phí"},today,vehicle)};
 assert.equal(corrected.last_date,"2026-06-23");assert.equal(corrected.last_km,28810);assert.equal(latestPrice(corrected),270000);assert.equal(corrected.notes,"Liqui");assert.equal(maintenanceDue(corrected,vehicle,today).km,31810);assert.equal(maintenanceDue(corrected,vehicle,today).date,"2026-12-23");
 assert.equal(previousRepairs(corrected)[1].price,0);assert.equal(previousRepairs(corrected)[1].notes,"Miễn phí");
});
test("editing a past date into latest updates next due, suggested price and Excel export",()=>{
 const corrected={...old,...editRepair(old,0,{date:"2026-12-01",km:39000,price:310000,notes:"mới nhất"},today,vehicle)};
 assert.equal(corrected.last_date,"2026-12-01");assert.equal(latestPrice(corrected),310000);assert.equal(maintenanceDue(corrected,vehicle,today).km,42000);
 assert.equal(previousRepairs(corrected).at(-1).notes,"Liqui xanh");assert.equal(previousRepairs(corrected).at(-1).price,300000);
 const rows=exportRepairRows([vehicle],[corrected]);assert.equal(rows.length,4);assert.deepEqual(rows.at(-1).slice(2,6),[310000,"2026-12-01","mới nhất",39000]);
 const next={...corrected,...replacementWithPrice(corrected,"2026-12-23",40000,320000,today,vehicle,"tiếp")};
 assert.equal(repairLedger(next).length,4);assert.equal(previousRepairs(next).at(-1).price,310000);
});
test("legacy repair without current marker preserves its history and unknown price",()=>{
 const p={...old,history:[{date:"2025-12-28",km:25292}]};
 const changed={...p,...editRepair(p,0,{date:"2025-12-28",km:25292,price:"",notes:"bổ sung"},today,vehicle)};
 assert.equal(repairLedger(changed).length,2);assert.equal(latestPrice(changed),null);assert.equal(previousRepairs(changed)[0].price,null);
});
test("same-day same-km entries remain distinct by index and keep zero vs unknown price",()=>{
 const p={...old,history:[{date:"2026-06-23",km:28810,price:100},{date:"2026-06-23",km:28810,price:200},{date:old.last_date,km:old.last_km,price:300000,current:true}]};
 const changed={...p,...editRepair(p,1,{date:"2026-06-23",km:28810,price:0,notes:"b"},today,vehicle)};
 assert.equal(repairLedger(changed).length,3);assert.deepEqual(previousRepairs(changed).map(x=>x.price),[100,0]);assert.equal(previousRepairs(changed)[1].notes,"b");
});
test("invalid, out-of-range repairs and legacy cap cannot corrupt data",()=>{
 const valid={date:"2026-12-01",km:39000,price:300000,notes:""};
 for(const data of [{...valid,date:"2027-01-01"},{...valid,date:"2026-02-30"},{...valid,km:40001},{...valid,km:-1},{...valid,price:-1},{...valid,price:0.5},{...valid,notes:"x".repeat(2001)}])assert.throws(()=>editRepair(old,0,data,today,vehicle));
 assert.throws(()=>editRepair(old,3,valid,today,vehicle));assert.throws(()=>editRepair(old,0,valid,today,{...vehicle,id:"v2"}));
 const full={...old,history:Array.from({length:500},()=>({date:"2025-01-01",km:1000}))};
 assert.throws(()=>editRepair(full,1,valid,today,vehicle),/500/);assert.equal(full.history.length,500);
});
