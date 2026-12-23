import {test} from "node:test";
import assert from "node:assert/strict";
import {excelDate,parseMoney,parseRepairSheet,prepareRepairImport,exportRepairRows,EXCEL_HEADERS,planRepairs} from "../dist/maintenance-excel.js";
import {makeXlsx,openZip,zipStored} from "../dist/xlsx-lite.js";
import {maintenanceDue,replacementWithPrice,planWithPrice} from "../dist/maintenance-core.js";
const today="2026-12-23",v={id:"v1",name:"XeSH_SaiGon",vehicle_type:"motorcycle",odometer:14300,revision:0};
const row=(cells,i)=>({number:i+1,cells});
const sample=[EXCEL_HEADERS,["Dầu máy",v.name,"315.00 đ","June 9, 2024","Mobil 1",14296],["Dầu máy",v.name,"1,950.00 đ","04/03/2025","Liqui",19200],["Lọc gió",v.name,170,"June 11, 2024","",14300],["Dầu máy",v.name,300,"01/11/2026","Liqui xanh",31930]];
test("date formats and Excel serials; reject invalid dates",()=>{assert.equal(excelDate("June 11, 2024"),"2024-06-11");assert.equal(excelDate("7/9/2025"),"2025-09-07");assert.equal(excelDate(45454),"2024-06-11");assert.equal(excelDate(0,true),"1904-01-01");assert.throws(()=>excelDate("31/02/2025"));assert.throws(()=>excelDate(60));});
test("price explicit unit scale, zero and blank; English/Vietnamese formatted strings",()=>{assert.equal(parseMoney("1,950.00 đ",1000),1950000);assert.equal(parseMoney("1.950,00 đ",1000),1950000);assert.equal(parseMoney(280,1),280);assert.equal(parseMoney(280,1000),280000);assert.equal(parseMoney("",1),null);assert.equal(parseMoney("0.00 đ",1000),0);assert.throws(()=>parseMoney("abc",1000));assert.throws(()=>parseMoney(12.5,1));});
test("parse original 6-column file, errors separate; scale never guessed",()=>{const p=parseRepairSheet(sample.map(row),{scale:1000,today});assert.equal(p.records.length,4);assert.equal(p.records[0].price,315000);assert.equal(p.records[1].date,"2025-03-04");assert.equal(p.errors.length,0);const bad=parseRepairSheet([...sample,["Bugi",v.name,{formula:true},"31/02/2024","",1000]].map(row),{scale:1,today});assert.equal(bad.errors.length,1);assert.throws(()=>parseRepairSheet(sample.map(row),{today}));});
test("import groups all historical repairs; latest sets date/km/price; no guessed cycle",()=>{
 const {records}=parseRepairSheet(sample.map(row),{scale:1000,today}),result=prepareRepairImport(records,[v],[],{[v.name]:v.id});
 assert.equal(result.stats.added,4);assert.equal(result.stats.historyOnly,2);assert.equal(result.operations.length,2);assert.equal(result.targets[0].odometer,31930);
 const p=result.operations.find(x=>x.payload.part==="Dầu máy").payload;
 assert.equal(p.last_date,"2026-11-01");assert.equal(p.last_km,31930);assert.equal(p.history.length,3);assert.equal(p.history[0].notes,"Mobil 1");assert.equal(p.interval_km,null);assert.equal(maintenanceDue(p,{...v,odometer:31930},today).status,"unplanned");
});
test("import retains existing cycle and newer replacement, handles duplicate and conflicting history",()=>{
 const {records}=parseRepairSheet(sample.map(row),{scale:1000,today});
 const old={id:"p1",vehicle_id:v.id,part:"Dầu máy",last_date:"2026-12-01",last_km:33000,interval_km:3000,interval_days:null,interval_months:6,notes:"Lần mới",history:[{date:"2024-06-09",km:14296,price:315000,notes:"Mobil 1"},{date:"2026-12-01",km:33000,price:350000,current:true}]};
 const r=prepareRepairImport(records,[v],[old],{[v.name]:v.id}),p=r.operations.find(o=>o.old?.id==="p1").payload;
 assert.equal(r.stats.duplicate,1);assert.equal(p.last_km,33000);assert.equal(p.interval_km,3000);assert.equal(p.history.length,4);assert.equal(p.notes,"Lần mới");
 const second=prepareRepairImport(records,[v],r.operations.map((o,i)=>({...o.payload,id:"id"+i})),{[v.name]:v.id});assert.equal(second.operations.length,0);assert.equal(second.stats.duplicate,4);
 const conflict=prepareRepairImport([{...records[0],price:1}],[v],[old],{[v.name]:v.id});assert.equal(conflict.stats.conflict,1);assert.equal(conflict.operations.length,0);
});
test("fill empty price and detail only, no duplicate; exported workbook rows include all prices",()=>{
 const p={id:"p1",vehicle_id:v.id,part:"Dầu máy",last_date:"2024-06-09",last_km:14296,interval_km:3000,notes:"",history:[]};
 const {records}=parseRepairSheet(sample.map(row),{scale:1000,today});
 const r=prepareRepairImport([records[0]],[v],[p],{[v.name]:v.id});assert.equal(r.stats.enriched,1);assert.equal(r.stats.added,0);const out=exportRepairRows([v],[r.operations[0].payload]);assert.deepEqual(out[1],["Dầu máy",v.name,315000,"2024-06-09","Mobil 1",14296,null,null,3000]);
});
test("new repair archives old note; existing history-only part can be corrected",()=>{
 const p={id:"p1",vehicle_id:v.id,part:"Dầu máy",last_date:"2024-06-09",last_km:14296,interval_km:null,notes:"Mobil 1",history:[{date:"2024-06-09",km:14296,price:315000,current:true}]};
 const next={...p,...replacementWithPrice(p,"2024-06-11",14300,200000,today,v,"Liqui")};assert.equal(planRepairs(next)[0].notes,"Mobil 1");assert.equal(planRepairs(next)[1].notes,"Liqui");
 assert.equal(planWithPrice({...next,price:210000},today,v,next).interval_km,null);
});
test("XLSX stored ZIP layout, CRC checks, string formulas are literal, numeric prices preserved",async()=>{
 const b=makeXlsx([EXCEL_HEADERS,["=danger","Xe",1950000,"2026-01-01","A & B",1000]]),zip=openZip(b),sheet=await zip.read("xl/worksheets/sheet1.xml");
 assert(sheet.includes('t="inlineStr"><is><t xml:space="preserve">=danger'));assert(sheet.includes("<v>1950000</v>"));assert(sheet.includes("A &amp; B"));assert(sheet.includes("autoFilter"));
 const corrupt=zipStored({"hello":"abc"});corrupt[35]^=1;await assert.rejects(openZip(corrupt).read("hello"),/lỗi/);
});
