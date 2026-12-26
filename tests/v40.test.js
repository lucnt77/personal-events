import test from "node:test";
import assert from "node:assert/strict";
import {SyncV4} from "../dist/sync-v4.js";
import {parseOffsets,reminderSchedule} from "../dist/reminders-v4.js";
import {predictReplacement,dailyKm,maintenanceCosts} from "../dist/vehicle-v4.js";
import {checkedHub,nextExpense} from "../dist/hub-v4.js";
import {replacementWithPrice,repairLedger} from "../dist/maintenance-core.js";
import {readFileSync} from "node:fs";
const table="personal_events";
function fixture(){const storage=new Map(),server=new Map(),receipts=new Map();let network=true,conflict=false,lost=false;const cloud={localStore:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},user:{id:"owner"},config:{url:"https://project.supabase.co"},async request(path,{body}={}){
 if(!network)throw Error("Không thể kết nối Supabase.");
 if(!path.endsWith("ssk_mutate"))return [];
 if(receipts.has(body.p_op))return receipts.get(body.p_op);
 if(conflict){const e=Error("SSK_CONFLICT");e.status=409;throw e}
 const old=server.get(body.p_id);if(body.p_action!=="insert"&&old?.revision!==body.p_revision){const e=Error("SSK_CONFLICT");e.status=409;throw e}
 const result={...old,...body.p_data,id:body.p_id,revision:body.p_action==="insert"?0:body.p_revision+1};
 if(body.p_action==="delete")server.delete(body.p_id);else server.set(body.p_id,result);
 receipts.set(body.p_op,result);
 if(lost){lost=false;throw Error("Không thể kết nối Supabase.")}
 return result}};
 const sync=new SyncV4(cloud);return {cloud,sync,storage,server,receipts,online:v=>network=v,conflict:v=>conflict=v,lost:()=>lost=true}
}
test("v4 queued offline creation and follow-up edit survive restart, flush exactly once",async()=>{
 const f=fixture();await f.sync.probe();await f.sync.list(table,async()=>[]);f.online(false);
 const row=await f.sync.mutate(table,"insert",null,null,{title:"Giỗ"});await f.sync.mutate(table,"update",row.id,0,{title:"Giỗ bà"});
 assert.equal(f.sync.pending,2);assert.equal(f.sync.rows(table)[0].title,"Giỗ bà");
 const restored=new SyncV4(f.cloud);assert.equal(restored.pending,2);f.online(true);f.lost();await restored.flush();assert.equal(restored.pending,2);await restored.flush();assert.equal(restored.pending,0);assert.equal(f.server.size,1);assert.equal(f.server.get(row.id).title,"Giỗ bà");assert.equal(f.receipts.size,2)
});
test("conflict stops durable queue, no overwrite; account isolation",async()=>{
 const f=fixture();await f.sync.probe();await f.sync.list(table,async()=>[]);f.conflict(true);await f.sync.mutate(table,"insert",null,null,{title:"A"});assert.equal(f.sync.pending,1);assert.match(f.sync.error,/CONFLICT/);assert.equal(f.server.size,0);
 f.cloud.user={id:"other"};assert.equal(f.sync.pending,0);assert.equal(f.sync.ready,false);f.cloud.user={id:"owner"};assert.equal(f.sync.pending,1)
});
test("all batch changes are written to local queue before network sync",async()=>{
 const f=fixture();await f.sync.probe();await f.sync.list(table,async()=>[]);f.online(false);await f.sync.batch([{table,data:{title:"A"}},{table,data:{title:"B"}}]);assert.equal(f.sync.pending,2);assert.equal(f.sync.rows(table).length,2);
 const prior=f.sync.pending;await assert.rejects(f.sync.batch([{table,data:{title:"C"}},{table:"missing",data:{title:"D"}}]));assert.equal(f.sync.pending,prior);
 f.online(true);await f.sync.flush();assert.equal(f.server.size,2)
});
test("multiple reminders use start date, timezone-independent calendar days and unique offsets",()=>{
 assert.deepEqual(parseOffsets("7, 3 1;0,7"),[7,3,1,0]);assert.throws(()=>parseOffsets("366"));
 const e={id:"aaa",event_date:"2026-12-30",event_end_date:"2027-01-03",recurrence:"none",reminder_offsets:[7,3,0],reminder_time:"10:30"};
 assert.deepEqual(reminderSchedule([e],"2026-12-23").map(x=>[x.date,x.time]),[["2026-12-23","10:30"],["2026-12-27","10:30"],["2026-12-30","10:30"]]);
 assert.equal(reminderSchedule([{...e,reminder_offsets:[]}],"2026-12-23").length,0);
 assert.equal(reminderSchedule([{...e,recurrence:"daily",reminder_offsets:[0]}],"2026-12-30",2).length,3);
});
test("estimated maintenance date uses real dated km observations; costs count known prices once",()=>{
 const v={id:"v",odometer:12000},p={id:"p",vehicle_id:"v",part:"Dầu máy",last_date:"2026-12-01",last_km:12000,interval_km:3000,history:[{date:"2026-11-01",km:10500,price:200000},{date:"2026-12-01",km:12000,price:300000,current:true}]};
 assert.equal(dailyKm([p],v,"2026-12-24"),50);assert.equal(predictReplacement(p,v,[p],"2026-12-24").kmDate,"2027-02-22");assert.equal(dailyKm([{...p,history:[]}],v,"2026-12-24"),null);
 const rows=maintenanceCosts([p],"v","2026-12-24");assert.equal(rows.reduce((s,r)=>s+r.amount,0),500000);assert.equal(rows.at(-1).amount,300000);
 const update=replacementWithPrice({...p,history:[...p.history.slice(0,-1),{...p.history.at(-1),shop:"Garage A"}]},"2026-12-24",12000,100000,"2026-12-24",v);assert.equal(repairLedger({...p,...update})[1].shop,"Garage A")
});
test("asset/debt validation and month-end recurrence",()=>{
 assert.equal(checkedHub("asset",{name:"Xe",purchase:"2026-12-24",price:"0"}).price,0);
 assert.throws(()=>checkedHub("debt",{name:"A",direction:"receivable",price:100,paid:200,purchase:"2026-12-24"}));
 assert.equal(nextExpense("2027-01-31","month"),"2027-02-28");assert.equal(nextExpense("2026-12-24","week"),"2026-12-31");
});
test("migration adds fields without replacing data; server receipt and owner checks, stable OTA package",()=>{
 const sql=readFileSync(new URL("../supabase/migration-v4.0.sql",import.meta.url),"utf8");
 assert.match(sql,/add column if not exists revision/);assert.match(sql,/security invoker/);assert.match(sql,/user_id=caller/);assert.match(sql,/pg_advisory_xact_lock/);assert.match(sql,/personal_sync_receipts/);assert.match(sql,/personal_trash/);assert.doesNotMatch(sql,/drop table|truncate/i);
 const gradle=readFileSync(new URL("../android/app/build.gradle",import.meta.url),"utf8");assert.ok(Number(gradle.match(/versionCode (\d+)/)[1])>=4000);assert.match(gradle,/applicationId 'vn.sosukien.mobile'/);assert.match(gradle,/keyAlias 'ssk-release'/)
});
