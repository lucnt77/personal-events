import {validDate,pad} from "./core.js";
import {partKey,latestPrice,previousRepairs,findPartPlan,normalizePrice} from "./maintenance-core.js";
export const EXCEL_HEADERS=["Title","Type","Price","Date_Repaired","Detail","Km_Repaired","Interval_Days","Interval_Months","Interval_Km"];
const clean=v=>String(v??"").trim();
const headerKey=s=>clean(s).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/đ/g,"d").replace(/[^a-z0-9]/g,"");
const keys=[["title","part","phutung","tenphutung","linhkien"],["type","vehicle","xe","tenxe"],["price","gia","giatien","giavnđ","giavnd"],["daterepaired","date","ngaythay","ngaysuachua"],["detail","notes","ghichu","chitiet"],["kmrepaired","km","kmlucthay","sokm"],["intervaldays","chukyngay"],["intervalmonths","chukythang"],["intervalkm","chukykm"]];
const months=["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
const iso=(y,m,d)=>String(y).padStart(4,"0")+"-"+pad(m)+"-"+pad(d);
export function excelDate(value,date1904=false){
 let s=clean(value),result="";
 if(typeof value==="number"){
  if(!Number.isFinite(value)||value<0||value>2958465||!date1904&&Math.floor(value)===60)throw Error("Ngày Excel không hợp lệ.");
  const n=Math.floor(value),base=date1904?Date.UTC(1904,0,1):Date.UTC(1899,11,n>=61?30:31);
  result=new Date(base+n*86400000).toISOString().slice(0,10);
 }else{
  let m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:T.*)?$/);
  if(m)result=iso(+m[1],+m[2],+m[3]);
  else if(m=s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/))result=iso(+m[3],+m[2],+m[1]);
  else if(m=s.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/)){const month=months.indexOf(m[1].slice(0,3).toLowerCase())+1;result=iso(+m[3],month,+m[2])}
 }
 if(!validDate(result)||result<"1900-01-01")throw Error("Ngày không hợp lệ (dùng DD/MM/YYYY hoặc YYYY-MM-DD).");
 return result;
}
export function parseMoney(value,scale=1){
 if(value==null||clean(value)==="")return null;
 let n=value;
 if(typeof n!=="number"){
  let t=clean(n).replace(/\s/g,"").replace(/(?:VND|VNĐ|₫|đ)$/i,"");
  if(!/^\d+(?:[.,]\d+)*$/.test(t))throw Error("Giá không hợp lệ.");
  const a=t.lastIndexOf("."),b=t.lastIndexOf(",");
  if(a>=0&&b>=0){const decimal=a>b?".":",";t=t.replaceAll(decimal==="."?",":".","").replace(decimal,".")}
  else if(a>=0||b>=0){const sep=a>=0?".":",",chunks=t.split(sep);if(chunks.length>2||chunks[1]?.length===3)t=chunks.join("");else t=chunks.join(".")}
  n=Number(t);
 }
 if(![1,1000].includes(scale)||!Number.isFinite(n))throw Error("Chọn đơn vị giá.");
 const scaled=n*scale,rounded=Math.round(scaled);if(Math.abs(scaled-rounded)>1e-5)throw Error("Giá sau quy đổi phải là số nguyên đồng.");
 return normalizePrice(rounded);
}
function int(v,max,label,optional=false){if(v==null||clean(v)===""){if(optional)return null;throw Error("Thiếu "+label+".")}if(typeof v==="object"||!/^\d+$/.test(clean(v))||!Number.isInteger(Number(v))||Number(v)<(optional?1:0)||Number(v)>max)throw Error(label+" không hợp lệ.");return Number(v)}
export function parseRepairSheet(rows,{scale,date1904=false,today}){
 if(![1,1000].includes(scale))throw Error("Chọn đơn vị giá trong Excel.");
 let at=-1,idx=[];
 for(let i=0;i<Math.min(rows.length,30);i++){
  const h=rows[i].cells.map(headerKey),candidate=keys.map(variants=>h.findIndex(x=>variants.includes(x)));
  if([0,1,2,3,5].every(k=>candidate[k]>=0)){at=i;idx=candidate;break}
 }
 if(at<0)throw Error("Không tìm thấy tiêu đề Title, Type, Price, Date_Repaired, Km_Repaired (Detail tùy chọn).");
 const records=[],errors=[];
 for(const row of rows.slice(at+1)){
  if(row.cells.every(x=>x==null||x===""))continue;
  try{
   const raw=idx.map(i=>i<0?"":row.cells[i]??"");if(raw.some(x=>typeof x==="object"))throw Error("Ô chứa công thức hoặc giá trị lỗi. Dán dưới dạng Values trước khi nhập.");
   const [title,type,price,date,detail,km,days,months,cycleKm]=raw,part=clean(title),vehicle=clean(type),notes=clean(detail);
   if(!part||part.length>120||!vehicle||vehicle.length>100||notes.length>2000)throw Error("Kiểm tra tên phụ tùng, tên xe hoặc ghi chú.");
   const d=excelDate(date,date1904);if(d>today)throw Error("Ngày sửa lớn hơn hôm nay.");
   const cycle={interval_days:int(days,36500,"Chu kỳ ngày",true),interval_months:int(months,1200,"Chu kỳ tháng",true),interval_km:int(cycleKm,10000000,"Chu kỳ km",true)};
   if(cycle.interval_days&&cycle.interval_months)throw Error("Chỉ dùng một chu kỳ ngày hoặc tháng.");
   records.push({line:row.number,part,vehicle,date:d,km:int(km,10000000,"Số km"),price:parseMoney(price,scale),notes,cycle});
  }catch(e){errors.push({line:row.number,message:e.message})}
 }
 if(!records.length&&!errors.length)throw Error("File không có dòng sửa chữa.");
 return {records,errors};
}
export function planRepairs(p){
 return [...previousRepairs(p).map(r=>({date:r.date,km:Number(r.km),price:r.price??null,notes:clean(r.notes)})),{date:p.last_date,km:Number(p.last_km),price:latestPrice(p),notes:clean(p.notes)}];
}
const sameTime=(a,b)=>a.date===b.date&&a.km===b.km;
const sameRepair=(a,b)=>sameTime(a,b)&&a.price===b.price&&a.notes===b.notes;
const compatible=(a,b)=>sameTime(a,b)&&(a.price==null||b.price==null||a.price===b.price)&&(!a.notes||!b.notes||a.notes===b.notes);
const cycleValues=p=>({interval_days:p?.interval_days??null,interval_months:p?.interval_months??null,interval_km:p?.interval_km??null});
const hasCycle=c=>Object.values(c).some(x=>x!=null);
const repairSort=(a,b)=>a.date.localeCompare(b.date)||a.km-b.km;
export function prepareRepairImport(records,vehicles,plans,mapping){
 const groups=new Map(),newVehicles=new Map(),warnings=[],stats={added:0,enriched:0,duplicate:0,conflict:0,newParts:0,historyOnly:0};
 for(const r of records){
  const destination=mapping[r.vehicle];if(!destination)throw Error("Chưa chọn xe cho "+r.vehicle);
  const vehicle=destination.startsWith("new:")?{id:"new:"+r.vehicle,name:r.vehicle,vehicle_type:destination.slice(4),odometer:0,plate:"",notes:""}:vehicles.find(v=>v.id===destination);
  if(!vehicle||!["car","motorcycle"].includes(vehicle.vehicle_type))throw Error("Xe không hợp lệ: "+r.vehicle);
  if(destination.startsWith("new:")){
   if(vehicles.some(v=>partKey(v.name)===partKey(vehicle.name)))throw Error("Tên xe "+r.vehicle+" đã có. Hãy chọn xe hiện có.");
   if([...newVehicles.values()].some(v=>v.id!==vehicle.id&&partKey(v.name)===partKey(vehicle.name)))throw Error("Tên xe trong file bị trùng khác hoa/thường. Chọn chung một xe hiện có.");
   newVehicles.set(vehicle.id,vehicle);
  }
  const key=JSON.stringify([vehicle.id,partKey(r.part)]),group=groups.get(key)||{vehicle,part:r.part,rows:[]};group.rows.push(r);groups.set(key,group);
 }
 const operations=[];
 for(const {vehicle,part,rows} of groups.values()){
  const old=findPartPlan(plans,vehicle.id,part),others=plans.filter(p=>p.id!==old?.id&&p.vehicle_id===vehicle.id&&partKey(p.part)===partKey(part)).flatMap(planRepairs);
  const ledger=old?planRepairs(old):[];let changes=0;
  for(const r of rows.sort(repairSort)){
   const data={date:r.date,km:r.km,price:r.price,notes:r.notes};
   if([...ledger,...others].some(x=>sameRepair(x,data))){stats.duplicate++;continue}
   const indices=ledger.map((x,i)=>sameTime(x,data)?i:-1).filter(i=>i>=0);
   if(indices.length===1&&compatible(ledger[indices[0]],data)&&!others.some(x=>sameTime(x,data))){
    const prev=ledger[indices[0]],merged={...prev,price:prev.price??data.price,notes:prev.notes||data.notes};
    if(sameRepair(prev,merged)){stats.duplicate++;continue}
    ledger[indices[0]]=merged;stats.enriched++;changes++;continue;
   }
   if(indices.length||others.some(x=>sameTime(x,data))){stats.conflict++;warnings.push({line:r.line,message:"Trùng ngày/km nhưng khác giá hoặc ghi chú. Giữ dữ liệu đã có: "+r.part});continue}
   ledger.push(data);stats.added++;changes++;
  }
  if(!changes)continue;
  if(ledger.length>500)throw Error(part+": vượt 500 lần sửa, không tự xóa lịch sử.");
  ledger.sort(repairSort);
  let cycle=cycleValues(old);
  if(!old||!hasCycle(cycle)){
   const specified=rows.map(r=>r.cycle).filter(hasCycle),first=specified[0];
   if(first&&specified.every(c=>JSON.stringify(c)===JSON.stringify(first)))cycle=first;
   else if(first)warnings.push({line:rows[0].line,message:part+": chu kỳ trong file không thống nhất, giữ chưa đặt."});
  }
  if(!old){stats.newParts++;if(!hasCycle(cycle))stats.historyOnly++;}
  const last=ledger[ledger.length-1];
  const payload={vehicle_id:vehicle.id,part:old?.part||part,last_date:last.date,last_km:last.km,...cycle,notes:last.notes,history:[...ledger.slice(0,-1),{...last,current:true}]};
  operations.push({old,vehicle,payload,maxKm:Math.max(...ledger.map(r=>r.km))});
 }
 const targets=new Map();
 for(const op of operations){const v=op.vehicle,t=targets.get(v.id)||{vehicle:v,odometer:Number(v.odometer)};t.odometer=Math.max(t.odometer,op.maxKm);targets.set(v.id,t)}
 return {operations,targets:[...targets.values()],stats,warnings};
}
export function exportRepairRows(vehicles,plans,selected="all"){
 const rows=[];
 for(const p of plans){const v=vehicles.find(v=>v.id===p.vehicle_id);if(!v||selected!=="all"&&selected!==v.id)continue;for(const r of planRepairs(p))rows.push([p.part,v.name,r.price,r.date,r.notes,r.km,p.interval_days??null,p.interval_months??null,p.interval_km??null])}
 rows.sort((a,b)=>a[1].localeCompare(b[1],"vi")||a[0].localeCompare(b[0],"vi")||String(a[3]).localeCompare(String(b[3]))||a[5]-b[5]);
 return [EXCEL_HEADERS,...rows];
}
