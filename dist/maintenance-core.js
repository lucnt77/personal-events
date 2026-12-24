import {validDate,fromKey,dateKey,addDays,dayDiff,pad} from "./core.js";
const str=v=>String(v??"").trim();
function integer(v,min,max,name,optional=false){if(v===""||v===null||v===undefined){if(optional)return null;throw Error("Nhập "+name+".")}let n=Number(v);if(!Number.isInteger(n)||n<min||n>max)throw Error(name+" không hợp lệ.");return n}
export function normalizeVehicle(v){const name=str(v.name),vehicle_type=str(v.vehicle_type),plate=str(v.plate),notes=str(v.notes);if(!name||name.length>100||!["motorcycle","car"].includes(vehicle_type)||plate.length>40||notes.length>1000)throw Error("Thông tin xe không hợp lệ.");return {name,vehicle_type,plate,odometer:integer(v.odometer,0,10000000,"Số km hiện tại"),notes}}
export function normalizePlan(p,today,vehicle,{allowHistoryOnly=false}={}){const part=str(p.part),last_date=str(p.last_date),notes=str(p.notes);if(!part||part.length>120||!validDate(last_date)||last_date>today||notes.length>2000||!vehicle||p.vehicle_id!==vehicle.id)throw Error("Kiểm tra tên phụ tùng, xe và ngày thay gần nhất.");const last_km=integer(p.last_km,0,10000000,"Số km lúc thay"),interval_months=integer(p.interval_months,1,1200,"Chu kỳ tháng",true),interval_days=integer(p.interval_days,1,36500,"Chu kỳ ngày",true),interval_km=integer(p.interval_km,1,10000000,"Chu kỳ km",true);if(last_km>Number(vehicle.odometer))throw Error("Số km lúc thay không được lớn hơn số km hiện tại của xe. Hãy cập nhật xe trước.");if(interval_months&&interval_days||!allowHistoryOnly&&!interval_months&&!interval_days&&!interval_km)throw Error("Nhập ít nhất một chu kỳ ngày/tháng hoặc km.");return {vehicle_id:vehicle.id,part,last_date,last_km,interval_months,interval_days,interval_km,notes}}
export function addMonths(key,n){const d=fromKey(key),m=d.getMonth()+n,y=d.getFullYear()+Math.floor(m/12),mm=((m%12)+12)%12+1;return y+"-"+pad(mm)+"-"+pad(Math.min(d.getDate(),new Date(y,mm,0).getDate()))}
export function maintenanceDue(plan,vehicle,today){const date=plan.interval_months?addMonths(plan.last_date,Number(plan.interval_months)):plan.interval_days?addDays(plan.last_date,Number(plan.interval_days)):null,km=plan.interval_km?Number(plan.last_km)+Number(plan.interval_km):null,remainingDays=date?dayDiff(date,today):null,remainingKm=km==null?null:km-Number(vehicle.odometer);const overdue=(remainingDays!==null&&remainingDays<0)||(remainingKm!==null&&remainingKm<0),due=overdue||remainingDays===0||remainingKm===0,soon=!due&&((remainingDays!=null&&remainingDays<=30)||(remainingKm!=null&&remainingKm<=500));return {date,km,remainingDays,remainingKm,status:date==null&&km==null?"unplanned":overdue?"overdue":due?"due":soon?"soon":"normal",rank:date==null&&km==null?4:overdue?0:due?1:soon?2:3}}
export function replacement(plan,date,km,today,vehicle){const n=integer(km,0,10000000,"Số km lúc thay");if(!validDate(date)||date>today||date<plan.last_date||n<Number(plan.last_km)||n>Number(vehicle.odometer))throw Error("Ngày/km thay phải không nhỏ hơn lần trước và không lớn hơn hiện tại. Cập nhật công-tơ-mét xe nếu cần.");const history=Array.isArray(plan.history)?plan.history:[];if(history.length>=500)throw Error("Lịch sử đã đủ 500 lần thay; hãy tạo kế hoạch mới.");return {last_date:date,last_km:n,history:[...history,{date:plan.last_date,km:Number(plan.last_km)}]}}

// Matching is scoped to a vehicle; different models can need different cycles.
export const partKey=v=>str(v).normalize("NFC").replace(/\s+/g," ").toLocaleLowerCase("vi-VN");
export function findPartPlan(plans,vehicleId,part,excludeId){
 const key=partKey(part);if(!key)return null;
 return plans.filter(p=>p.vehicle_id===vehicleId&&p.id!==excludeId&&partKey(p.part)===key)
  .sort((a,b)=>String(b.last_date).localeCompare(String(a.last_date))||Number(b.last_km)-Number(a.last_km)||String(b.id).localeCompare(String(a.id)))[0]||null
}
export function normalizePrice(value){return integer(value,0,100000000000,"Giá phụ tùng (VNĐ)",true)}
// The existing JSONB history stores a tagged current repair alongside previous
// repairs. Old records have only previous repairs; no schema change is needed.
const logRows=p=>Array.isArray(p?.history)?p.history:[];
const isCurrent=(r,p)=>r?.current===true&&r.date===p.last_date&&Number(r.km)===Number(p.last_km);
export function latestPrice(p){const r=logRows(p).findLast(r=>isCurrent(r,p));return Number.isSafeInteger(r?.price)&&r.price>=0?r.price:null}
export function previousRepairs(p){return logRows(p).filter(r=>!isCurrent(r,p)).map(r=>{const {current,...rest}=r;return rest})}
function attachCurrent(history,date,km,price){if(history.length>=500)throw Error("Lịch sử đã đủ 500 bản ghi. Không thể lưu thêm mà không mất dữ liệu.");return [...history,{date,km:Number(km),price:normalizePrice(price),current:true}]}
export function planWithPrice(data,today,vehicle,old=null){
 const plan=normalizePlan(data,today,vehicle,{allowHistoryOnly:!!old&&!old.interval_days&&!old.interval_months&&!old.interval_km});
 return {...plan,history:attachCurrent(old?previousRepairs(old):[],plan.last_date,plan.last_km,data.price)}
}
export function replacementWithPrice(plan,date,km,price,today,vehicle,notes=""){
 const previous=previousRepairs(plan),oldPrice=latestPrice(plan),update=replacement({...plan,history:previous},date,km,today,vehicle);
 // Keep the exact price of the previous repair; unknown remains null.
 update.history[update.history.length-1].price=oldPrice;const prior=logRows(plan).findLast(r=>isCurrent(r,plan));if(prior?.shop)update.history[update.history.length-1].shop=prior.shop;if(prior?.batch_id)update.history[update.history.length-1].batch_id=prior.batch_id;
 if(str(plan.notes))update.history[update.history.length-1].notes=str(plan.notes);
 const detail=str(notes);if(detail.length>2000)throw Error("Ghi chú quá dài.");
 return {...update,notes:detail,history:attachCurrent(update.history,update.last_date,update.last_km,price)}
}
export function cycleText(p){return [p.interval_days?Number(p.interval_days).toLocaleString("vi-VN")+" ngày":null,p.interval_months?Number(p.interval_months).toLocaleString("vi-VN")+" tháng":null,p.interval_km?Number(p.interval_km).toLocaleString("vi-VN")+" km":null].filter(Boolean).join(" / ")||"Chưa đặt"}
export function activePartPlans(plans){return plans.filter(p=>findPartPlan(plans,p.vehicle_id,p.part)?.id===p.id)}

// Compact overview: prioritize distance, but never hide a time-based deadline
// when it is the reason a part is due, overdue or due soon.
export function compactDueLabels(d){
 const labels=[];
 const distance=d.remainingKm,days=d.remainingDays;
 if(distance!=null){
  const amount=Math.abs(distance).toLocaleString("vi-VN")+" km";
  labels.push({text:distance<0?"Quá "+amount:"Còn "+amount,urgent:distance<=0});
 }
 if(days!=null&&(distance==null||days<=30)){
  const amount=Math.abs(days).toLocaleString("vi-VN")+" ngày";
  labels.push({text:days<0?"Quá "+amount:days===0?"Đến hạn hôm nay":"Còn "+amount,urgent:days<=0});
 }
 return labels;
}

// Read every repair, including the current repair and older duplicate plans.
// The index identifies the entry in this exact plan revision, not its date/km.
export function repairLedger(plan){
 const current=logRows(plan).findLast(r=>isCurrent(r,plan))||{};
 const {current:tag,...rest}=current;
 return [...previousRepairs(plan),{...rest,date:plan.last_date,km:Number(plan.last_km),price:latestPrice(plan),notes:str(plan.notes)}];
}
export const REPAIR_SORTS=[["date-desc","Ngày: mới nhất"],["date-asc","Ngày: cũ nhất"],["km-desc","Km: cao đến thấp"],["km-asc","Km: thấp đến cao"]];
export function sortRepairEntries(rows,mode="date-desc"){
 const date=(a,b)=>String(a.date).localeCompare(String(b.date)),km=(a,b)=>Number(a.km)-Number(b.km);
 return [...rows].sort((a,b)=>{
  const order=mode==="date-asc"?date(a,b)||km(a,b):mode==="km-desc"?km(b,a)||date(b,a):mode==="km-asc"?km(a,b)||date(a,b):date(b,a)||km(b,a);
  return order||Number(b.current)-Number(a.current)||String(a.planId).localeCompare(String(b.planId))||b.index-a.index;
 });
}
export function repairEntries(plans,vehicleId="all",part=null){
 return sortRepairEntries(plans.filter(p=>(vehicleId==="all"||p.vehicle_id===vehicleId)&&(part===null||partKey(p.part)===partKey(part)))
  .flatMap(p=>{const ledger=repairLedger(p);return ledger.map((r,index)=>({...r,price:r.price??null,notes:str(r.notes),planId:p.id,index,vehicleId:p.vehicle_id,part:p.part,current:index===ledger.length-1}))}));
}
// Correct exactly one entry and reselect the chronological latest.
export function editRepair(plan,index,data,today,vehicle){
 const ledger=repairLedger(plan);
 if(!Number.isInteger(index)||index<0||index>=ledger.length)throw Error("Không tìm thấy lần thay. Đồng bộ lại trước khi sửa.");
 if(plan.vehicle_id!==vehicle?.id)throw Error("Xe không hợp lệ.");
 const date=str(data.date),km=integer(data.km,0,10000000,"Số km lúc thay"),price=normalizePrice(data.price),notes=str(data.notes);
 if(!validDate(date)||date>today)throw Error("Ngày thay không hợp lệ hoặc lớn hơn hôm nay.");
 if(notes.length>2000)throw Error("Ghi chú quá dài.");
 if(km>Number(vehicle.odometer))throw Error("Số km lúc thay lớn hơn công-tơ-mét xe.");
 if(ledger.length>500)throw Error("Lịch sử vượt giới hạn 500 bản ghi. Không lưu để tránh mất dữ liệu.");
 ledger[index]={...ledger[index],date,km,price,notes,...(Object.hasOwn(data,"shop")?{shop:str(data.shop)}:{})};
 return rebuildRepairLedger(ledger);
}
// Return null only when no repairs remain. The caller must explicitly confirm
// removing the corresponding maintenance plan (last_date is NOT NULL).
export function deleteRepair(plan,index){
 const ledger=repairLedger(plan);
 if(!Number.isInteger(index)||index<0||index>=ledger.length)throw Error("Không tìm thấy lần thay. Đồng bộ lại trước khi xóa.");
 ledger.splice(index,1);
 return ledger.length?rebuildRepairLedger(ledger):null;
}
function rebuildRepairLedger(ledger){
 if(ledger.length>500)throw Error("Lịch sử vượt giới hạn 500 bản ghi. Không lưu để tránh mất dữ liệu.");
 const ordered=ledger.map(({current,...r})=>r).sort((a,b)=>String(a.date).localeCompare(String(b.date))||Number(a.km)-Number(b.km));
 const last=ordered.pop();
 return {last_date:last.date,last_km:Number(last.km),notes:str(last.notes),history:[...ordered,{...last,price:last.price??null,current:true}]};
}
