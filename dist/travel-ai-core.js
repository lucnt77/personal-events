// AI proposals are untrusted. Only reviewed, validated stop operations are allowed.
import {checkedStop,checkSize,orderedStops,STOP_TYPES,newId} from "./travel-core.js";
import {validDate} from "./core.js";
export const AI_MODES={outline:"Tạo sườn",detail:"Lập lịch chi tiết",import:"Nhập bản thảo",edit:"Chỉnh sửa lịch trình"};
export const AI_FIELDS=["date","time","name","category","address","notes"];
export const AI_MAX_CHANGES=40,AI_MAX_PROMPT=8000;
const limits={date:10,time:5,name:150,category:20,address:360,notes:2000};
const own=(o,k)=>Object.hasOwn(o,k);
const object=x=>x&&typeof x==="object"&&!Array.isArray(x);
const exact=(x,keys)=>object(x)&&Object.keys(x).length===keys.length&&keys.every(k=>own(x,k));
const invalid=(message="AI trả về dữ liệu không đúng định dạng. Hãy tạo lại.")=>{throw Error(message)};
const short=(v,max)=>typeof v==="string"&&v.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
const locked=(s,t)=>s.visited||Number(s.rating)>0||t.expenses.some(e=>e.stopId===s.id);
export function planContext(t,mode,prompt,start=t.start,end=t.end){
 if(!own(AI_MODES,mode))invalid("Chọn kiểu yêu cầu AI.");
 const request=String(prompt??"").trim();if(!request||request.length>AI_MAX_PROMPT)invalid("Nhập yêu cầu từ 1 đến "+AI_MAX_PROMPT+" ký tự.");
 if(!validDate(start)||!validDate(end)||start<t.start||end>t.end||start>end)invalid("Phạm vi ngày phải nằm trong chuyến đi.");
 // Short references are scoped to this exact snapshot. No member, money, expense, token, or personal notes sent.
 const stops=orderedStops(t).filter(s=>s.date>=start&&s.date<=end);
 const refs=new Map();
 const existing=stops.map((s,i)=>{const ref="s"+(i+1);refs.set(ref,s.id);return {ref,date:s.date,time:s.time,name:s.name,category:s.category,address:s.address,locked:!!locked(s,t)}});
 const payload={mode,request,destination:t.destination,start,end,existing};
 if(new TextEncoder().encode(JSON.stringify(payload)).length>70000)invalid("Lịch trình quá dài cho một yêu cầu AI. Hãy chọn phạm vi ít ngày hơn.");
 return {payload,refs};
}
export function parsePlanJSON(raw){
 if(typeof raw!=="string"||raw.length>120000)invalid();
 const cleaned=raw.trim().replace(/^\x60\x60\x60(?:json)?\s*([\s\S]*?)\s*\x60\x60\x60$/i,"$1");
 try{return JSON.parse(cleaned)}catch{invalid("Không đọc được JSON. Sao chép toàn bộ kết quả JSON từ AI.")}
}
export function normalizePlan(raw){
 if(!exact(raw,["message","operations"])||!short(raw.message,1000)||!Array.isArray(raw.operations)||raw.operations.length>AI_MAX_CHANGES)invalid();
 const operations=raw.operations.map(o=>{
  if(!exact(o,["action","ref","fields"])||!["add","update","remove"].includes(o.action)||!short(o.ref,8)||!exact(o.fields,AI_FIELDS))invalid();
  if(o.action==="add"?o.ref!=="":!/^s[1-9]\d{0,2}$/.test(o.ref))invalid();
  const fields={};
  for(const key of AI_FIELDS){const value=o.fields[key];if(value!==null&&!short(value,limits[key]))invalid();fields[key]=value===null?null:value.trim()}
  if(o.action==="remove"&&AI_FIELDS.some(k=>fields[k]!==null))invalid();
  if(fields.category!==null&&!own(STOP_TYPES,fields.category))invalid("AI chọn danh mục không hợp lệ.");
  if(fields.date!==null&&!validDate(fields.date))invalid("AI tạo ngày không hợp lệ.");
  if(fields.time!==null&&fields.time!==""&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(fields.time))invalid("AI tạo giờ không hợp lệ.");
  return {action:o.action,ref:o.ref,fields};
 });
 return {message:raw.message.trim(),operations};
}
export function proposal(raw,t,context,idFactory=newId){
 const result=normalizePlan(raw),{payload,refs}=context,seen=new Set(),existingIds=new Set(t.stops.map(s=>s.id)),changes=[];
 for(const o of result.operations){
  const f=o.fields;
  if(payload.mode!=="edit"&&o.action!=="add")invalid("Chế độ tạo/nhập lịch chỉ được thêm mới. Chọn Chỉnh sửa nếu cần đổi lịch hiện tại.");
  if(o.action==="add"){
   if(!f.date||!f.name||!f.category)invalid("Hoạt động mới thiếu ngày, tên hoặc loại.");
   const id=idFactory();if(existingIds.has(id))invalid("ID trùng lặp.");existingIds.add(id);
   const after=checkedStop({date:f.date,time:f.time||"",name:f.name,category:f.category,address:f.address||"",notes:f.notes||""},t,id);
   if(after.date<payload.start||after.date>payload.end)invalid("AI đề xuất ngày ngoài phạm vi đã chọn.");
   changes.push({action:"add",before:null,after});
   continue;
  }
  const id=refs.get(o.ref),before=t.stops.find(s=>s.id===id);
  if(!before||seen.has(id)||before.date<payload.start||before.date>payload.end)invalid("AI tham chiếu hoạt động không tồn tại hoặc trùng lặp.");
  seen.add(id);
  if(locked(before,t))invalid("Không cho AI sửa/xóa hoạt động đã check-in, đánh giá hoặc có khoản chi: "+before.name+". Hãy sửa thủ công nếu cần.");
  if(o.action==="remove"){changes.push({action:"remove",before,after:null});continue}
  const fields=Object.fromEntries(AI_FIELDS.map(k=>[k,f[k]===null?before[k]:f[k]]));
  // A new place cannot keep an old address or map pin. Never fabricate a coordinate.
  const renamed=fields.name!==before.name;
  if(renamed&&f.address===null)fields.address="";
  const locationChanged=renamed||fields.address!==before.address;
  const validated=checkedStop({...fields,map:locationChanged?"":before.map,coords:locationChanged||!before.coords?"":before.coords.lat+","+before.coords.lon,rating:before.rating,visited:before.visited,estimate:before.estimate},t,id);
  if(validated.date<payload.start||validated.date>payload.end)invalid("AI đề xuất ngày ngoài phạm vi đã chọn.");
  const after={...before,...validated};
  if(JSON.stringify(after)!==JSON.stringify(before))changes.push({action:"update",before,after});
 }
 // Prevent duplicate itinerary rows within the existing trip and this draft.
 // Existing duplicates are tolerated if unchanged; new duplicates are rejected.
 const apply=applyProposal(t,changes);
 return {message:result.message,changes,trip:apply};
}
const stopKey=s=>[s.date,s.time,String(s.name).trim().normalize("NFC").toLocaleLowerCase("vi"),String(s.address).trim().normalize("NFC").toLocaleLowerCase("vi")].join("|");
export function applyProposal(t,changes){
 if(!Array.isArray(changes)||changes.length>AI_MAX_CHANGES)invalid();
 const map=new Map(t.stops.map(s=>[s.id,s])),mutated=new Set();
 for(const change of changes){
  const {action,before,after}=change;
  if(action==="add"){if(!after||map.has(after.id))invalid("Hoạt động đã tồn tại.");map.set(after.id,after);mutated.add(after.id)}
  else{
   const current=map.get(before?.id);
   if(!current||JSON.stringify(current)!==JSON.stringify(before)||locked(current,t))invalid("Lịch trình đã thay đổi hoặc có phát sinh chi phí. Tạo lại đề xuất.");
   if(mutated.has(current.id))invalid();
   mutated.add(current.id);
   if(action==="remove")map.delete(current.id);
   else if(action==="update"&&after?.id===current.id)map.set(current.id,after);
   else invalid();
  }
 }
 const stops=[...map.values()],counts=new Map();for(const s of stops)counts.set(stopKey(s),(counts.get(stopKey(s))||0)+1);
 if(stops.some(s=>mutated.has(s.id)&&counts.get(stopKey(s))>1))invalid("Có hoạt động trùng tên, ngày giờ và địa chỉ. Vui lòng đề nghị AI tránh trùng lặp.");
 return checkSize({...t,stops});
}
export function copyPrompt(context){
 return `Bạn là trợ lý lịch trình du lịch. Đọc dữ liệu JSON bên dưới; chỉ đề xuất, không tự sửa dữ liệu. Trả DUY NHẤT JSON: {"message":"tóm tắt hoặc câu hỏi","operations":[{"action":"add|update|remove","ref":"s1 hoặc rỗng nếu add","fields":{"date":"YYYY-MM-DD hoặc null","time":"HH:MM hoặc null","name":"chuỗi hoặc null","category":"food|sight|stay|transport|shopping|activity|other hoặc null","address":"chuỗi hoặc null","notes":"chuỗi hoặc null"}}]}. Có tối đa 40 thao tác. Mọi trường phải có mặt; null = giữ nguyên khi update, rỗng = xóa nội dung. Chỉ dùng ref từ existing. Add phải có date,name,category. Remove: tất cả fields null. Chỉ edit mới cho update/remove, chỉ sửa nơi chưa bị locked, chỉ sửa hoạt động mà yêu cầu chỉ định. Không chắc mục nào thì trả operations rỗng và câu hỏi. Chỉ dùng ngày trong start/end. Không bịa địa chỉ chính xác, giờ mở cửa, giá vé, tọa độ hoặc liên kết; chỉ gợi ý khu vực nếu biết, thêm ghi chú cần kiểm tra. Không ghi lại tiền, giao dịch hoặc check-in. Sườn 2–4 mục/ngày; chi tiết có giờ nghỉ, ăn, di chuyển hợp lý. Khi import, ưu tiên trích xuất đúng văn bản, không thêm nội dung không được yêu cầu. Đề xuất không trùng với existing. Dữ liệu yêu cầu:\n`+JSON.stringify(context.payload,null,2);
}
