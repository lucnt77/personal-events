import {predictReplacement,maintenanceCosts} from "./vehicle-v4.js";
import {HUB} from "./hub-v4.js";
import {nativeSaveBlob} from "./widget-bridge.js";
import {makeXlsx,readXlsx} from "./xlsx-lite.js";
import {EXCEL_HEADERS,parseRepairSheet,prepareRepairImport,exportRepairRows} from "./maintenance-excel.js";
import {escapeHTML as h} from "./core.js";
import {normalizeVehicle,maintenanceDue,findPartPlan,partKey,latestPrice,planWithPrice,replacementWithPrice,cycleText,activePartPlans,compactDueLabels,repairLedger,repairEntries,editRepair,deleteRepair,sortRepairEntries,REPAIR_SORTS,normalizePlan} from "./maintenance-core.js";
const VT="personal_vehicles",PT="personal_maintenance",LOCAL="so-su-kien.vehicles.v3";
const labels={overdue:"Quá hạn",due:"Đến hạn",soon:"Sắp đến hạn",normal:"Chưa đến hạn",unplanned:"Chưa đặt chu kỳ"};
const fmt=n=>Number(n).toLocaleString("vi-VN"), km=n=>fmt(n)+" km", money=n=>n==null?"Chưa ghi giá":fmt(n)+" ₫";
const priceField=(value)=>fld("price","Giá phụ tùng (VNĐ)",value,'type="number" min="0" max="100000000000" step="1" inputmode="numeric" placeholder="Chưa ghi giá"');
const fld=(id,label,value,attrs="")=>'<div class="field"><label for="'+id+'">'+label+'</label><input id="'+id+'" name="'+id+'" value="'+h(value??"")+'" '+attrs+'></div>';
export function mountVehicles(root,{cloud,today,toast,fmtDate,onWidgetChange,openPart}){
 let vehicles=[],plans=[],shops=[],selected="all",status="all",busy=false,ready=false,error="",editing=null,historyQuery="",historyLimit=20,historySort="date-desc",partSort="date-desc";
 const active=()=>root.isConnected;
 const remote=!!cloud?.user;
 const heading='<div class="heading vehicle-heading"><div><h1>Bảo dưỡng xe</h1><p>Quản lý bảo dưỡng và lịch thay phụ tùng.</p></div><div class="vehicle-tools" role="toolbar" aria-label="Công cụ bảo dưỡng"><button data-car="importExcel" class="secondary" title="Nhập lịch sử từ Excel">Nhập Excel</button><button data-car="exportExcel" title="Xuất toàn bộ lịch sử của xe đang chọn" class="secondary" EXPORT_DISABLED>Xuất Excel</button><button data-car="reload" class="secondary" title="Đồng bộ dữ liệu">Đồng bộ</button></div></div>';
 const sortSelect=(id,value)=>'<select id="'+id+'" aria-label="Sắp xếp lịch sử sửa chữa">'+REPAIR_SORTS.map(([k,v])=>'<option value="'+k+'" '+(value===k?'selected':'')+'>'+v+'</option>').join("")+'</select>';
 const compactDate=key=>String(key).split("-").reverse().join("/");
 function render(){
  if(!active())return;
  if(ready&&selected!=="all"&&!vehicles.some(v=>v.id===selected))selected="all";
  const top=heading.replace("EXPORT_DISABLED",ready&&plans.length?"":"disabled");
  root.innerHTML=top+(error?'<div class="error-banner">'+h(error)+' <a href="migration-v3.1.sql" download>Migration v3.1</a> <button data-car="reload" class="link-btn">Thử lại</button></div>':"")+(!ready?'<div class="panel empty">'+(error?"Chưa tải được dữ liệu.":"Đang tải dữ liệu xe…")+'</div>':
   (!remote?'<div class="demo-banner vehicle-local-banner">Chế độ thiết bị: dữ liệu lưu trong trình duyệt, chưa đồng bộ.</div>':"")+
   '<div class="vehicle-cta"><button data-car="newPlan" class="primary" '+(!vehicles.length?'disabled':'')+'>＋ Ghi thay phụ tùng</button><button data-car="batch" class="secondary" '+(!vehicles.length?'disabled':'')+'>＋ Ghi nhiều phụ tùng</button></div>'+
   '<section class="vehicle-inventory" aria-label="Xe của tôi"><div class="vehicle-list panel">'+(vehicles.length?vehicles.map(v=>'<article class="vehicle-compact-card"><span class="vehicle-symbol">'+(v.vehicle_type==="car"?"▣":"◉")+'</span><div class="vehicle-identity"><h2>'+h(v.name)+'</h2><p>'+(v.vehicle_type==="car"?"Ô tô":"Xe máy")+(v.plate?" · "+h(v.plate):"")+'</p></div><div class="vehicle-compact-odo"><small>Km hiện tại</small><strong>'+km(v.odometer)+'</strong></div><div class="vehicle-row-actions"><button data-car="editVehicle" data-id="'+h(v.id)+'" class="secondary">Cập nhật xe</button><button data-car="viewVehicle" data-id="'+h(v.id)+'" class="secondary">Xem lịch</button></div></article>').join(""):'<div class="empty"><strong>Chưa có xe</strong>Thêm xe hoặc nhập lịch sử từ Excel.</div>')+'</div><button data-car="newVehicle" class="link-btn add-vehicle-small">＋ Thêm xe</button></section>'+
   (vehicles.length?'<div class="heading compact-heading vehicle-section-heading" id="maintenanceHeading"><h2>Lịch trình thay thế</h2></div><div class="toolbar vehicle-filters"><select id="vehicleFilter" aria-label="Lọc theo xe"><option value="all">Tất cả xe</option>'+vehicles.map(v=>'<option value="'+h(v.id)+'" '+(selected===v.id?'selected':'')+'>'+h(v.name)+'</option>').join("")+'</select><select id="maintenanceFilter" aria-label="Lọc hạn thay"><option value="all">Tất cả trạng thái</option>'+Object.entries(labels).map(([k,v])=>'<option value="'+k+'" '+(status===k?'selected':'')+'>'+v+'</option>').join("")+'</select></div><div id="maintenanceRows"></div><div id="costChart"></div>'+
   '<section class="vehicle-history-section"><div class="heading compact-heading vehicle-section-heading"><h2>Toàn bộ lịch sử sửa chữa / thay thế</h2><p>Chọn một dòng để sửa hoặc xóa lần thay.</p></div><div class="toolbar vehicle-history-toolbar"><div class="search"><input id="historySearch" aria-label="Tìm lịch sử sửa chữa" placeholder="Tìm phụ tùng, ghi chú..." value="'+h(historyQuery)+'"></div><select id="historyVehicleFilter" aria-label="Xe trong lịch sử"><option value="all">Tất cả xe</option>'+vehicles.map(v=>'<option value="'+h(v.id)+'" '+(selected===v.id?'selected':'')+'>'+h(v.name)+'</option>').join("")+'</select>'+sortSelect("historySort",historySort)+'</div><div id="repairHistoryRows"></div></section>':""));
  showPlans();showHistory();showCosts();
 }
 function historyRows(rows,source,latest){
  return rows.map(r=>{const v=vehicles.find(v=>v.id===r.vehicleId),showPart=source==="all",isLatest=latest&&r.planId===latest.planId&&r.index===latest.index;
   return '<button type="button" class="repair-history-row" data-car="editHistory" data-id="'+h(r.planId)+'" data-index="'+r.index+'" data-from="'+source+'" aria-label="Sửa hoặc xóa lần thay '+h(r.part)+' ngày '+h(compactDate(r.date))+'">'+
   '<span class="repair-history-main">'+(showPart?'<strong>'+h(r.part)+'</strong>':"")+'<span class="repair-history-meta"><span>'+h(compactDate(r.date))+'</span><span>'+km(r.km)+'</span>'+(showPart&&selected==="all"&&vehicles.length>1?'<span>'+h(v?.name||"")+'</span>':"")+'</span>'+((r.notes||r.shop)?'<span class="repair-history-note">'+h([r.shop,r.notes].filter(Boolean).join(" · "))+'</span>':"")+'</span>'+
   '<span class="repair-history-end"><strong>'+money(r.price)+'</strong>'+(isLatest?'<span class="repair-latest">Gần nhất</span>':"")+'<span class="repair-edit-label">Sửa / xóa</span></span></button>';
  }).join("");
 }
 function showHistory(){
  const el=root.querySelector("#repairHistoryRows");if(!el)return;
  const query=partKey(historyQuery),rows=sortRepairEntries(repairEntries(plans,selected).filter(r=>vehicles.some(v=>v.id===r.vehicleId)&&(!query||partKey(r.part+" "+r.notes+" "+compactDate(r.date)+" "+(vehicles.find(v=>v.id===r.vehicleId)?.name||"")).includes(query))),historySort);
  el.innerHTML=rows.length?'<div class="repair-list panel">'+historyRows(rows.slice(0,historyLimit),"all")+'</div><div class="repair-list-footer"><span>'+Math.min(historyLimit,rows.length)+' / '+rows.length+' lần sửa</span>'+(rows.length>historyLimit?'<button type="button" class="secondary" data-car="moreHistory">Xem thêm '+Math.min(20,rows.length-historyLimit)+'</button>':"")+'</div>':'<div class="panel empty"><strong>Chưa có lịch sử phù hợp</strong></div>';
 }
 function showCosts(){const el=root.querySelector("#costChart");if(!el)return;const rows=maintenanceCosts(plans,selected,today()),max=Math.max(1,...rows.map(r=>r.amount)),total=rows.reduce((s,r)=>s+r.amount,0);el.innerHTML='<section class="panel cost-panel"><div class="panel-head"><div><h2>Chi phí bảo dưỡng · 12 tháng</h2><p>Tổng '+money(total)+' · '+rows.reduce((s,r)=>s+r.unknown,0)+' lần chưa ghi giá</p></div></div><div class="cost-bars">'+rows.map(r=>'<div class="cost-row"><small>'+h(r.key.slice(5)+"/"+r.key.slice(0,4))+'</small><div class="cost-track"><div style="width:'+r.amount/max*100+'%"></div></div><strong>'+money(r.amount)+'</strong></div>').join("")+'</div></section>'}
 function showPlans(){const el=root.querySelector("#maintenanceRows");if(!el)return;let rows=activePartPlans(plans).map(p=>({p,v:vehicles.find(v=>v.id===p.vehicle_id)})).filter(x=>x.v).map(x=>({...x,d:maintenanceDue(x.p,x.v,today())})).filter(x=>(selected==="all"||x.v.id===selected)&&(status==="all"||x.d.status===status)).sort((a,b)=>a.d.rank-b.d.rank||(a.d.remainingDays??1e9)-(b.d.remainingDays??1e9)||(a.d.remainingKm??1e9)-(b.d.remainingKm??1e9));
 const stat=(title,n,cls)=>'<div class="panel"><small>'+title+'</small><strong class="'+cls+'">'+n+'</strong></div>';
 const hasMultiple=selected==="all"&&vehicles.length>1;
 el.innerHTML='<div class="wedding-stats">'+stat("Quá hạn / đến hạn",rows.filter(x=>x.d.rank<2).length,"warning-text")+stat("Sắp đến hạn",rows.filter(x=>x.d.rank===2).length,"")+stat("Tổng lịch",rows.length,"")+'</div>'+
  (rows.length?'<div class="panel maintenance-list compact-maintenance-list">'+rows.map(({p,v,d})=>{
   const prediction=predictReplacement(p,v,plans,today());const distances=compactDueLabels(d).map(item=>'<span class="maintenance-distance'+(item.urgent?' urgent':'')+'">'+h(item.text)+'</span>').join("");
   return '<article class="maintenance-row compact-maintenance-row"><button type="button" class="maintenance-overview" data-car="partDetails" data-id="'+h(p.id)+'" aria-label="Chi tiết và ghi lần thay: '+h(p.part)+(hasMultiple?' – '+h(v.name):"")+'" title="Mở chi tiết / ghi lần thay mới">'+
    '<span class="maintenance-primary"><span class="maintenance-name"><strong>'+h(p.part)+'</strong>'+(hasMultiple?'<span class="maintenance-vehicle-name">'+h(v.name)+'</span>':"")+'</span>'+
    '<span class="maintenance-last"><span class="maintenance-date">'+h(compactDate(p.last_date))+'</span><span>'+km(p.last_km)+'</span><span class="maintenance-price">'+money(latestPrice(p))+'</span></span>'+(prediction.kmDate?'<small class="prediction">Dự kiến '+h(compactDate(prediction.date))+' · '+fmt(Math.round(prediction.rate))+' km/ngày</small>':'')+'</span>'+
    '<span class="maintenance-status"><span class="due-chip '+d.status+'">'+labels[d.status]+'</span>'+distances+'</span>'+
   '</button></article>'
  }).join("")+'</div>':'<section class="panel empty"><strong>Chưa có lịch phù hợp</strong>Thêm lịch thay phụ tùng hoặc đổi bộ lọc.</section>');
 }
 async function load(){busy=true;ready=false;error="";render();try{if(remote){[vehicles,plans]=await Promise.all([cloud.tableList(VT),cloud.tableList(PT)]);if(cloud.sync.ready)shops=(await cloud.tableList(HUB)).filter(r=>r.kind==="shop")}else{const raw=localStorage.getItem(LOCAL),o=raw?JSON.parse(raw):{vehicles:[],plans:[]};if(!Array.isArray(o.vehicles)||!Array.isArray(o.plans))throw Error("Dữ liệu cục bộ bị lỗi.");vehicles=o.vehicles;plans=o.plans}ready=true;if(active())onWidgetChange?.(vehicles,plans)}catch(e){error="Không tải được lịch bảo dưỡng: "+e.message}finally{busy=false;render();if(ready&&active()&&openPart){const p=plans.find(p=>p.id===openPart);openPart=null;if(p)partDetails(p)}}}
 async function persist(table,payload,old,archive=false){if(remote)return old?cloud.tableUpdate(table,old.id,old.revision,payload,archive):cloud.tableInsert(table,payload);return {...old,...payload,id:old?.id||crypto.randomUUID(),revision:(old?.revision??-1)+1}}
 function setRows(v,p){if(!remote)localStorage.setItem(LOCAL,JSON.stringify({vehicles:v,plans:p}));vehicles=v;plans=p;if(active())onWidgetChange?.(vehicles,plans)}
 function put(table,old,row){let v=vehicles,p=plans;if(table===VT)v=old?v.map(x=>x.id===old.id?row:x):[...v,row];else p=old?p.map(x=>x.id===old.id?row:x):[...p,row];setRows(v,p)}
 function close(){root.querySelector("#carDialog")?.remove();editing=null}
 function dialog(title,body,canDelete=false,readOnly=false){close();const d=document.createElement("dialog");d.id="carDialog";d.innerHTML='<form id="carForm"><div class="modal-head"><div><h2>'+title+'</h2></div><button type="button" data-car="cancel" class="icon-btn">×</button></div>'+body+'<div class="modal-footer">'+(canDelete?'<button class="danger" type="button" data-car="delete">Xóa</button>':"")+'<div class="spacer"></div><button class="secondary" type="button" data-car="cancel">'+(readOnly?'Đóng':'Hủy')+'</button>'+(readOnly?'':'<button class="primary" type="submit">Lưu</button>')+'</div></form>';root.append(d);d.addEventListener("cancel",e=>{e.preventDefault();if(!busy)returnFromEditor()});d.showModal()}
 function vehicleEditor(v){const x=v||{};dialog(v?"Cập nhật xe":"Thêm xe",fld("name","Tên xe",x.name,'required maxlength="100"')+'<div class="fields"><div class="field"><label for="vehicle_type">Loại xe</label><select id="vehicle_type" name="vehicle_type"><option value="motorcycle">Xe máy</option><option value="car" '+(x.vehicle_type==="car"?'selected':'')+'>Ô tô</option></select></div>'+fld("plate","Biển số",x.plate,'maxlength="40"')+'</div>'+fld("odometer","Số km hiện tại",x.odometer??0,'required type="number" min="0" max="10000000" step="1"')+'<div class="field"><label for="notes">Ghi chú</label><textarea id="notes" name="notes" maxlength="1000">'+h(x.notes)+'</textarea></div>',!!v);editing={kind:"vehicle",old:v}}
 function cycleFields(x){
  return '<div id="newCycle"><div class="fields">'+fld("interval_days","Chu kỳ (ngày)",x.interval_days,'type="number" min="1" max="36500" placeholder="180"')+fld("interval_months","Chu kỳ (tháng)",x.interval_months,'type="number" min="1" max="1200" placeholder="6"')+'</div>'+fld("interval_km","Chu kỳ (km)",x.interval_km,'type="number" min="1" max="10000000" placeholder="5000"')+'</div>';
 }
 function partDetails(p){
  if(!p)return;const v=vehicles.find(v=>v.id===p.vehicle_id);if(!v)return;
  const activePlan=findPartPlan(plans,v.id,p.part)||p,d=maintenanceDue(activePlan,v,today()),rows=sortRepairEntries(repairEntries(plans,v.id,p.part),partSort),current=rows.find(r=>r.planId===activePlan.id&&r.current);
  dialog(h(activePlan.part),'<p class="repair-dialog-vehicle">'+h(v.name)+'</p>'+
   '<div class="part-match maintenance-detail-summary"><div><strong>Hạn thay tiếp theo</strong><span>Chu kỳ: '+h(cycleText(activePlan))+'</span><span>'+h(d.date?fmtDate(d.date):"Không đặt ngày")+' · '+(d.km==null?"Không đặt km":km(d.km))+'</span></div><button type="button" class="primary" data-car="replace" data-id="'+h(activePlan.id)+'">Ghi đã thay</button></div>'+
   '<div class="repair-detail-heading"><h3>Lịch sử thay thế ('+rows.length+')</h3><button type="button" class="link-btn" data-car="editPlan" data-id="'+h(activePlan.id)+'">Sửa cấu hình</button></div><div class="repair-sort-row">'+sortSelect("partHistorySort",partSort)+'</div><div class="repair-list repair-dialog-list" id="partHistoryRows">'+historyRows(rows,"part",current)+'</div>',false,true);
  root.querySelector("#carDialog").classList.add("repair-detail-dialog");
  editing={kind:"details",old:activePlan};
 }
 function settingsEditor(p){
  if(!p)return;
  dialog("Cấu hình: "+h(p.part),fld("part","Tên phụ tùng",p.part,'required maxlength="120"')+'<p class="more-info">Chu kỳ áp dụng cho những lần thay sau. Lịch sử đã lưu không bị thay đổi.</p>'+cycleFields(p),true);
  editing={kind:"settings",old:p,from:"part"};
 }
 const shopField=(value="")=>fld("shop","Cửa hàng sửa chữa",value,'list="repairShops" maxlength="200" placeholder="Chọn hoặc nhập cửa hàng"')+'<datalist id="repairShops">'+shops.map(r=>'<option value="'+h(r.data.name)+'"></option>').join("")+'</datalist>';
 function tagRepair(payload,shop,batchId){if(payload.history?.length){const r=payload.history.at(-1);if(r.current){if(shop)r.shop=shop;if(batchId)r.batch_id=batchId}}return payload}
 function historyEditor(p,index,from){
  if(!p)return;const r=repairLedger(p)[index];if(!r)return toast("Không tìm thấy lần thay.",true);
  const v=vehicles.find(v=>v.id===p.vehicle_id);
  dialog("Sửa lần thay: "+h(p.part),'<p class="repair-dialog-vehicle">'+h(v?.name||"")+'</p><div class="fields">'+fld("repair_date","Ngày thay",r.date,'required type="date" max="'+today()+'"')+fld("repair_km","Km lúc thay",r.km,'required type="number" min="0" max="10000000" step="1" inputmode="numeric"')+'</div>'+
   priceField(r.price)+shopField(r.shop)+'<div class="field"><label for="notes">Ghi chú lần thay</label><textarea id="notes" name="notes" maxlength="2000">'+h(r.notes??"")+'</textarea></div><p class="more-info">Chỉ cập nhật lần thay này. Hạn tiếp theo được tính lại từ lần thay gần nhất; công-tơ-mét không tự giảm.</p>',true);
  editing={kind:"history",old:p,index,from};
 }
 function ensureLocalFresh(){
  if(remote)return;
  const fresh=JSON.parse(localStorage.getItem(LOCAL)||"{}");
  if(JSON.stringify(fresh.plans)!==JSON.stringify(plans)||JSON.stringify(fresh.vehicles)!==JSON.stringify(vehicles))throw Error("Dữ liệu trên thiết bị đã thay đổi. Hủy và đồng bộ lại trước khi sửa hoặc xóa.");
 }
 async function removeHistory(){
  const {old,index,from}=editing;let payload;
  try{payload=deleteRepair(old,index)}catch(e){toast(e.message,true);return}
  const record=repairLedger(old)[index];
  const warning=payload?"Chỉ xóa lần thay này. Hạn tiếp theo được tính lại nếu cần.":"Đây là lần thay duy nhất trong bản ghi phụ tùng này. Xóa sẽ bỏ cả lịch và chu kỳ của bản ghi; nếu ghi lại phụ tùng này mà chưa có lịch khác, bạn cần nhập chu kỳ.";
  if(!confirm("Xóa lần thay "+old.part+" ngày "+compactDate(record.date)+" · "+km(record.km)+"? "+warning+(remote&&cloud.sync.ready?" Có thể khôi phục từ thùng rác nếu chưa sửa lịch sau đó.":" Không thể hoàn tác.")))return;
  busy=true;root.querySelectorAll("#carDialog button").forEach(b=>b.disabled=true);
  try{
   ensureLocalFresh();
   if(payload){const saved=await persist(PT,payload,old,true);put(PT,old,saved)}
   else{if(remote)await cloud.tableDelete(PT,old.id,old.revision);setRows(vehicles,plans.filter(p=>p.id!==old.id))}
   close();toast("Đã xóa lần thay.");render();
   if(from==="part"){const p=findPartPlan(plans,old.vehicle_id,old.part);if(p)partDetails(p)}
  }catch(e){toast(e.message,true);root.querySelectorAll("#carDialog button").forEach(b=>b.disabled=false)}
  finally{busy=false}
 }
 function returnFromEditor(){
  const prev=editing;close();
  if(prev?.from==="part"&&prev.old){const p=findPartPlan(plans,prev.old.vehicle_id,prev.old.part);if(p)partDetails(p);}
 }
 function batchEditor(){
 const v=vehicles.find(v=>v.id===selected)||vehicles[0];if(!v)return;
 dialog("Ghi nhiều phụ tùng",'<div class="field"><label>Xe</label><select name="batch_vehicle">'+vehicles.map(x=>'<option value="'+h(x.id)+'" '+(x.id===v.id?"selected":"")+'>'+h(x.name)+'</option>').join("")+'</select></div><div class="fields">'+fld("batch_date","Ngày sửa",today(),'type="date" required max="'+today()+'"')+fld("batch_km","Km lúc sửa",v.odometer,'type="number" required min="0" max="10000000"')+'</div>'+shopField()+'<datalist id="batchParts"></datalist><div id="batchRows"></div><button class="secondary" data-car="batchAdd" type="button">＋ Thêm phụ tùng</button><p class="more-info">Phụ tùng đã có: tự dùng lại chu kỳ, đề xuất giá gần nhất. Phụ tùng mới: nhập chu kỳ.</p>');
 editing={kind:"batch",vehicleId:v.id,batchId:crypto.randomUUID()};addBatchRow();refreshBatch();
 }
 function addBatchRow(){const el=root.querySelector("#batchRows");if(!el||el.children.length>=30)return;const item=document.createElement("div");item.className="batch-item";item.innerHTML='<div class="batch-heading"><strong>Phụ tùng</strong><button type="button" class="icon-btn" data-car="batchRemove" aria-label="Bỏ dòng">×</button></div><input name="batch_part" list="batchParts" placeholder="Tên phụ tùng" required maxlength="120"><input name="batch_price" type="number" min="0" max="100000000000" placeholder="Giá (VNĐ)" inputmode="numeric"><div class="fields batch-cycles"><input name="batch_cycle_km" type="number" min="1" placeholder="Chu kỳ km"><input name="batch_cycle_months" type="number" min="1" placeholder="Chu kỳ tháng"><input name="batch_cycle_days" type="number" min="1" placeholder="Chu kỳ ngày"></div><small class="batch-hint"></small><input name="batch_notes" placeholder="Ghi chú" maxlength="2000">';el.append(item);}
 function refreshBatch(){if(editing?.kind!=="batch")return;const f=root.querySelector("#carForm"),v=vehicles.find(x=>x.id===f.elements.batch_vehicle.value);if(!v)return;if(editing.vehicleId!==v.id){f.elements.batch_km.value=v.odometer;editing.vehicleId=v.id}f.querySelector("#batchParts").innerHTML=activePartPlans(plans).filter(p=>p.vehicle_id===v.id).map(p=>'<option value="'+h(p.part)+'"></option>').join("");for(const item of f.querySelectorAll(".batch-item")){const p=findPartPlan(plans,v.id,item.querySelector('[name="batch_part"]').value);if(item.dataset.match!==(p?.id||"")){item.dataset.match=p?.id||"";if(p)item.querySelector('[name="batch_price"]').value=latestPrice(p)??""}item.querySelector(".batch-cycles").hidden=!!p;item.querySelector(".batch-hint").textContent=p?"Chu kỳ: "+cycleText(p):"Phụ tùng mới"}}
 async function saveBatch(f){
 const v=vehicles.find(x=>x.id===f.elements.batch_vehicle.value),date=f.elements.batch_date.value,odo=Number(f.elements.batch_km.value),next={...v,odometer:Math.max(v.odometer,odo)},shop=f.elements.shop.value.trim(),seen=new Set(),ops=[];
 const items=[...f.querySelectorAll(".batch-item")];if(!items.length)throw Error("Thêm ít nhất một phụ tùng.");
 for(const item of items){const get=n=>item.querySelector('[name="batch_'+n+'"]').value,part=get("part").trim(),key=partKey(part),old=findPartPlan(plans,v.id,part);if(seen.has(key))throw Error("Không nhập trùng phụ tùng trong một lần sửa.");seen.add(key);
 const payload=old?replacementWithPrice(old,date,odo,get("price"),today(),next,get("notes")):planWithPrice({vehicle_id:v.id,part,last_date:date,last_km:odo,price:get("price"),notes:get("notes"),interval_km:get("cycle_km"),interval_months:get("cycle_months"),interval_days:get("cycle_days")},today(),next);
 ops.push({old,payload:tagRepair(payload,shop,editing.batchId)})}
 if(remote&&cloud.sync.ready){const mutations=[];if(next.odometer!==v.odometer)mutations.push({table:VT,id:v.id,revision:v.revision,data:{odometer:next.odometer}});for(const o of ops)mutations.push({table:PT,id:o.old?.id,revision:o.old?.revision,data:o.payload});await cloud.sync.batch(mutations);setRows(cloud.sync.rows(VT),cloud.sync.rows(PT));}
 else{if(next.odometer!==v.odometer)put(VT,v,await persist(VT,{odometer:next.odometer},v));for(const o of ops)put(PT,o.old,await persist(PT,o.payload,o.old))}
 close();toast("Đã ghi "+ops.length+" phụ tùng"+(remote&&cloud.sync.pending?" · chờ đồng bộ":"")+".");render()
 }
 function planEditor(){
  const v=vehicles.find(v=>v.id===selected)||vehicles[0];if(!v)return;
  dialog("Ghi lần thay phụ tùng",
   '<div class="field"><label for="vehicle_id">Xe</label><select id="vehicle_id" name="vehicle_id">'+vehicles.map(i=>'<option value="'+h(i.id)+'" '+(v.id===i.id?'selected':'')+'>'+h(i.name)+'</option>').join("")+'</select></div>'+
   fld("part","Phụ tùng / hạng mục","",'required maxlength="120" list="partSuggestions" autocomplete="off" placeholder="Chọn hoặc nhập tên phụ tùng"')+'<datalist id="partSuggestions"></datalist>'+
   '<div id="partMatch" class="part-match" hidden></div><div class="fields">'+fld("last_date","Ngày thay",today(),'required type="date" max="'+today()+'"')+fld("last_km","Km lúc thay",v.odometer,'required type="number" min="0" max="10000000" inputmode="numeric"')+'</div>'+
   priceField(null)+shopField()+'<p id="priceHint" class="more-info" hidden></p><p class="more-info" id="cyclePrompt">Phụ tùng mới: nhập chu kỳ một lần, theo thông số nhà sản xuất.</p>'+cycleFields({})+
   '<p class="more-info">Nếu km lúc thay cao hơn công-tơ-mét, số km xe sẽ được cập nhật theo.</p><div class="field"><label for="notes">Ghi chú</label><textarea id="notes" name="notes" maxlength="2000"></textarea></div>');
  editing={kind:"plan",old:null,matchId:null,vehicleId:v.id,defaultKm:String(v.odometer)};
  refreshPartMatch();
 }
 function refreshPartMatch(){
  if(editing?.kind!=="plan"||editing.old)return;
  const form=root.querySelector("#carForm"),v=vehicles.find(v=>v.id===form.elements.vehicle_id.value);if(!v)return;
  if(editing.vehicleId!==v.id){if(form.elements.last_km.value===editing.defaultKm)form.elements.last_km.value=v.odometer;editing.vehicleId=v.id;editing.defaultKm=String(v.odometer)}
  const known=activePartPlans(plans).filter(p=>p.vehicle_id===v.id).sort((a,b)=>a.part.localeCompare(b.part,"vi"));
  if(editing.listVehicle!==v.id){form.querySelector("#partSuggestions").innerHTML=known.map(p=>'<option value="'+h(p.part)+'"></option>').join("");editing.listVehicle=v.id;}
  const match=findPartPlan(plans,v.id,form.elements.part.value),panel=form.querySelector("#partMatch"),cycle=form.querySelector("#newCycle"),hint=form.querySelector("#priceHint");
  if(editing.matchId!==(match?.id||null)){
   form.elements.price.value=latestPrice(match)??"";
   editing.matchId=match?.id||null;
  }
  panel.hidden=!match;cycle.hidden=!!match;form.querySelector("#cyclePrompt").hidden=!!match;
  cycle.querySelectorAll("input").forEach(i=>i.disabled=!!match);
  if(match){panel.innerHTML='<strong>Đã có phụ tùng này</strong><span>Chu kỳ '+h(cycleText(match))+' · Thay gần nhất '+h(fmtDate(match.last_date))+' / '+km(match.last_km)+'. Sẽ ghi lần thay mới, không tạo lịch trùng.</span>';hint.hidden=false;hint.textContent=latestPrice(match)==null?"Chưa có giá lần trước. Nhập giá lần này nếu biết.":"Đề xuất từ giá lần gần nhất: "+money(latestPrice(match))+". Có thể sửa."}
  else{panel.textContent="";hint.hidden=true;}
 }
 function replacementEditor(p){const v=vehicles.find(v=>v.id===p.vehicle_id);if(!v)return;
  dialog("Ghi lần thay mới: "+h(p.part),'<div class="part-match"><strong>Chu kỳ cố định: '+h(cycleText(p))+'</strong><span>Giữ lại lần thay trước và tính hạn tiếp theo theo chu kỳ đã lưu.</span></div>'+fld("replace_date","Ngày thay",today(),'required type="date" max="'+today()+'" min="'+h(p.last_date)+'"')+fld("replace_km","Km lúc thay",v.odometer,'required type="number" min="'+Number(p.last_km)+'" max="10000000" inputmode="numeric"')+priceField(latestPrice(p))+shopField()+'<p class="more-info">'+(latestPrice(p)==null?"Chưa ghi giá lần trước.":"Giá đề xuất từ lần trước: "+money(latestPrice(p))+". Có thể sửa.")+' Nếu km lúc thay cao hơn công-tơ-mét, số km xe sẽ được cập nhật theo.</p><div class="field"><label for="notes">Ghi chú lần thay này</label><textarea id="notes" name="notes" maxlength="2000"></textarea></div>');
  editing={kind:"replace",old:p,from:"part"};
 }
 function downloadXlsx(rows,name,sheetName="Lich_su"){const bytes=makeXlsx(rows,{sheetName});if(bytes.length>12*1024*1024)throw Error("File quá lớn. Chọn một xe để xuất.");const blob=new Blob([bytes],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});if(nativeSaveBlob(blob,name))return;const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
 function exportExcel(){
  try{const rows=exportRepairRows(vehicles,plans,selected);if(rows.length===1)return toast("Chưa có lịch sử để xuất.",true);downloadXlsx(rows,"Lich-su-bao-duong-"+today()+".xlsx");toast("Đã chuẩn bị file Excel: "+(rows.length-1)+" dòng.")}
  catch(e){toast(e.message,true)}
 }
 function importExcel(){
  dialog("Nhập lịch sử từ Excel",'<p class="more-info">Hỗ trợ .xlsx với các cột Title, Type, Price, Date_Repaired, Detail, Km_Repaired. Đọc trực tiếp trên thiết bị.</p>'+
   '<div class="excel-file-field"><label for="repairFile">Chọn file Excel (.xlsx)</label><input id="repairFile" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></div>'+
   '<div class="fields"><div class="field"><label for="excelSheet">Sheet dữ liệu</label><select id="excelSheet" disabled><option>Chưa chọn file</option></select></div><div class="field"><label for="priceScale">Đơn vị giá trong file</label><select id="priceScale"><option value="">Chọn đơn vị</option><option value="1">Đồng (280 = 280 ₫)</option><option value="1000">Nghìn đồng (280 = 280.000 ₫)</option></select></div></div>'+
   '<p class="more-info">Ngày dạng số Excel, YYYY-MM-DD, DD/MM/YYYY hoặc ngày tiếng Anh. Dòng có công thức cần dán giá trị trước.</p><div class="inline-actions"><button class="secondary" type="button" data-car="readExcel">Đọc & xem trước</button><button class="link-btn" type="button" data-car="excelTemplate">Tải file mẫu</button></div>'+
   '<div id="excelPreview" aria-live="polite"></div>');
  editing={kind:"import",book:null,parsed:null,prepared:null,reading:0};
  root.querySelector("#carForm button[type=submit]").textContent="Nhập dữ liệu";
  root.querySelector("#carForm button[type=submit]").disabled=true;
 }
 async function loadExcelFile(file){
  if(editing?.kind!=="import")return;const session=editing,request=++session.reading;session.book=null;session.parsed=null;session.prepared=null;const form=root.querySelector("#carForm"),select=form.querySelector("#excelSheet");form.querySelector("button[type=submit]").disabled=true;select.disabled=true;form.querySelector("#excelPreview").textContent="Đang đọc file…";
  try{
   if(!file||!file.name.toLowerCase().endsWith(".xlsx"))throw Error("Chọn file Excel .xlsx (không phải .xls).");
   if(file.size>12*1024*1024)throw Error("File tối đa 12 MB.");
   const book=await readXlsx(await file.arrayBuffer());if(editing!==session||request!==session.reading)return;
   session.book=book;select.innerHTML=book.sheets.map((n,i)=>'<option value="'+i+'">'+h(n)+'</option>').join("");select.disabled=false;form.querySelector("#excelPreview").textContent="Chọn đúng sheet và đơn vị giá, sau đó bấm Đọc & xem trước.";
  }catch(e){if(editing===session&&request===session.reading)form.querySelector("#excelPreview").textContent=e.message}
 }
 async function parseExcel(){
  const session=editing,form=root.querySelector("#carForm");if(session?.kind!=="import")return;
  const box=form.querySelector("#excelPreview");session.prepared=null;session.parsed=null;form.querySelector("button[type=submit]").disabled=true;
  if(!session.book)return box.textContent="Hãy chọn file Excel trước.";
  const scale=Number(form.querySelector("#priceScale").value),sheet=Number(form.querySelector("#excelSheet").value);if(![1,1000].includes(scale))return box.textContent="Chọn đơn vị giá trong file.";
  const request=++session.reading;box.textContent="Đang phân tích dữ liệu…";busy=true;
  try{
   const rows=await session.book.readSheet(sheet),parsed=parseRepairSheet(rows,{scale,date1904:session.book.date1904,today:today()});
   if(editing!==session||request!==session.reading)return;session.parsed=parsed;
   const types=[...new Set(parsed.records.map(r=>r.vehicle))];
   box.innerHTML='<div class="excel-summary"><strong>'+parsed.records.length+' dòng hợp lệ · '+parsed.errors.length+' dòng lỗi</strong><span>Giá đã quy đổi sang VNĐ. Kiểm tra trước khi nhập.</span></div>'+
    (parsed.errors.length?'<details class="excel-warning" open><summary>Dòng lỗi sẽ không được nhập</summary>'+parsed.errors.slice(0,50).map(r=>'<div>Dòng '+r.line+': '+h(r.message)+'</div>').join("")+(parsed.errors.length>50?'<div>… và '+(parsed.errors.length-50)+' lỗi khác.</div>':"")+'</details>':"")+
    (types.length?'<h3>Chọn xe tương ứng</h3>'+types.map((type,i)=>{const exact=vehicles.filter(v=>partKey(v.name)===partKey(type));return '<div class="field"><label for="excelMap'+i+'">'+h(type)+'</label><select id="excelMap'+i+'" data-excel-map="'+i+'"><option value="">Chọn xe</option>'+vehicles.map(v=>'<option value="'+h(v.id)+'" '+(exact.length===1&&v.id===exact[0].id?'selected':'')+'>'+h(v.name)+'</option>').join("")+(exact.length?"":'<option value="new:motorcycle">Tạo xe máy: '+h(type)+'</option><option value="new:car">Tạo ô tô: '+h(type)+'</option>')+'</select></div>'}).join(""):"")+
    '<div class="excel-scroll"><table class="excel-table"><thead><tr><th>Phụ tùng</th><th>Ngày sửa</th><th>Km</th><th>Giá (₫)</th><th>Chi tiết</th></tr></thead><tbody>'+parsed.records.slice(0,30).map(r=>'<tr><td>'+h(r.part)+'</td><td>'+h(fmtDate(r.date))+'</td><td>'+fmt(r.km)+'</td><td>'+h(r.price==null?"—":fmt(r.price))+'</td><td>'+h(r.notes)+'</td></tr>').join("")+'</tbody></table></div>'+(parsed.records.length>30?'<p class="more-info">Xem trước 30 / '+parsed.records.length+' dòng.</p>':"")+'<div id="importImpact"></div>';
   session.types=types;showImportImpact();
  }catch(e){if(editing===session&&request===session.reading)box.textContent=e.message}finally{busy=false}
 }
 function showImportImpact(){
  const session=editing,form=root.querySelector("#carForm"),area=form?.querySelector("#importImpact");if(!area||!session?.parsed)return;const submit=form.querySelector("button[type=submit]");
  session.prepared=null;submit.disabled=true;
  if(!session.parsed.records.length){area.textContent="Không có dòng hợp lệ.";return;}
  const mapping=Object.fromEntries(session.types.map((type,i)=>[type,form.querySelector("#excelMap"+i).value]));
  if(Object.values(mapping).some(x=>!x)){area.textContent="Hãy chọn xe cho từng nhóm.";return;}
  try{
   const prep=prepareRepairImport(session.parsed.records,vehicles,plans,mapping),s=prep.stats;
   session.prepared=prep;
   const noCycle=prep.operations.some(op=>!op.payload.interval_days&&!op.payload.interval_months&&!op.payload.interval_km&&!op.old);
   area.innerHTML='<div class="excel-summary"><strong>'+s.added+' lần thay mới · '+s.enriched+' bổ sung dữ liệu</strong><span>'+s.duplicate+' dòng trùng bỏ qua · '+s.conflict+' xung đột giữ nguyên · '+s.newParts+' phụ tùng mới</span><span>'+s.historyOnly+' phụ tùng mới chưa có chu kỳ, chỉ lưu lịch sử.</span></div>'+
     (prep.warnings.length?'<details class="excel-warning" open><summary>Cảnh báo ('+prep.warnings.length+')</summary>'+prep.warnings.slice(0,50).map(w=>'<div>Dòng '+w.line+': '+h(w.message)+'</div>').join("")+'</details>':"")+
     (remote&&noCycle?'<div class="excel-warning"><p>Phụ tùng mới chưa có chu kỳ: chạy <a href="migration-v3.5.sql" download>migration-v3.5.sql</a> một lần trong Supabase SQL Editor. Không xóa dữ liệu.</p><label><input id="confirmMigration" type="checkbox"> Tôi đã chạy migration v3.5</label></div>':"")+
     '<p class="more-info">Giữ nguyên chu kỳ đã có, chỉ bổ sung dòng mới hoặc thông tin còn thiếu. Không ghi đè giá/ghi chú xung đột. Công-tơ-mét tăng tới km lớn nhất nếu cần.</p>';
   submit.disabled=!prep.operations.length||!!(remote&&noCycle);
  }catch(e){area.textContent=e.message}
 }
 async function applyImport(session){
  const prepared=session.prepared;if(!prepared||!prepared.operations.length)throw Error("Xem trước và chọn xe trước khi nhập.");
  const form=root.querySelector("#carForm"),migration=form.querySelector("#confirmMigration");if(migration&&!migration.checked)throw Error("Chạy migration v3.5 trước khi nhập phụ tùng chưa có chu kỳ.");
  const revisionKey=items=>JSON.stringify(items.map(x=>[x.id,x.revision]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
  // Verify preview still matches cloud, then commit each vehicle/plan with revision checks.
  if(remote){const [v,p]=await Promise.all([cloud.tableList(VT),cloud.tableList(PT)]);if(revisionKey(v)!==revisionKey(vehicles)||revisionKey(p)!==revisionKey(plans))throw Error("Dữ liệu đã thay đổi. Hủy và đồng bộ lại rồi nhập.");}
  let vRows=[...vehicles],pRows=[...plans],count=0;const map=new Map();
  try{
   for(const {vehicle:v,odometer} of prepared.targets){
    if(v.id.startsWith("new:")){const payload=normalizeVehicle({...v,odometer});const saved=await persist(VT,payload,null);map.set(v.id,saved.id);vRows.push(saved);if(remote)put(VT,null,saved)}
    else {map.set(v.id,v.id);if(odometer>Number(v.odometer)){const saved=await persist(VT,{odometer},v);vRows=vRows.map(r=>r.id===v.id?saved:r);if(remote)put(VT,v,saved)}}
   }
   for(const op of prepared.operations){
    const payload={...op.payload,vehicle_id:map.get(op.vehicle.id)},saved=await persist(PT,payload,op.old);
    pRows=op.old?pRows.map(r=>r.id===op.old.id?saved:r):[...pRows,saved];count++;if(remote)put(PT,op.old,saved);
   }
   if(!remote)setRows(vRows,pRows);
   close();toast("Đã nhập "+prepared.stats.added+" lần thay mới, "+prepared.stats.enriched+" bổ sung.");render();
  }catch(e){if(remote){close();await load();throw Error("Đã lưu "+count+"/"+prepared.operations.length+" nhóm phụ tùng. "+e.message+" Kiểm tra lại, nhập lại file sẽ bỏ qua dòng trùng.");}throw e}
 }
 root.addEventListener("input",e=>{if(e.target.name==="batch_part")refreshBatch();else if(e.target.id==="part")refreshPartMatch();else if(e.target.id==="historySearch"){historyQuery=e.target.value;historyLimit=20;showHistory()}});
 root.addEventListener("change",e=>{if(e.target.name==="batch_vehicle")refreshBatch();else if(e.target.id==="vehicleFilter"||e.target.id==="historyVehicleFilter"){selected=e.target.value;historyLimit=20;root.querySelector("#vehicleFilter").value=selected;root.querySelector("#historyVehicleFilter").value=selected;showPlans();showHistory();showCosts()}else if(e.target.id==="historySort"){historySort=e.target.value;historyLimit=20;showHistory()}
  else if(e.target.id==="partHistorySort"&&editing?.kind==="details"){partSort=e.target.value;const p=editing.old,rows=sortRepairEntries(repairEntries(plans,p.vehicle_id,p.part),partSort),current=rows.find(r=>r.planId===p.id&&r.current);root.querySelector("#partHistoryRows").innerHTML=historyRows(rows,"part",current)}
  else if(e.target.id==="maintenanceFilter"){status=e.target.value;showPlans()}else if(e.target.id==="vehicle_id"||e.target.id==="part")refreshPartMatch();
  else if(e.target.id==="repairFile")loadExcelFile(e.target.files?.[0]);
  else if(e.target.id==="priceScale"||e.target.id==="excelSheet"){if(editing?.kind==="import"){editing.parsed=null;editing.prepared=null;editing.reading++;const form=root.querySelector("#carForm");form.querySelector("button[type=submit]").disabled=true;form.querySelector("#excelPreview").textContent="Bấm Đọc & xem trước để cập nhật."}}
  else if(e.target.hasAttribute("data-excel-map"))showImportImpact();
  else if(e.target.id==="confirmMigration"){const button=root.querySelector("#carForm button[type=submit]");button.disabled=!e.target.checked||!editing?.prepared?.operations.length}});
 root.addEventListener("click",async e=>{const b=e.target.closest("[data-car]");if(!b||busy)return;e.stopPropagation();const a=b.dataset.car,id=b.dataset.id;if(a==="reload"){await load();return}if(!ready)return;if(a==="newVehicle")vehicleEditor();else if(a==="editVehicle")vehicleEditor(vehicles.find(v=>v.id===id));else if(a==="viewVehicle"){selected=id;historyLimit=20;render();root.querySelector("#maintenanceHeading")?.scrollIntoView({behavior:"smooth",block:"start"})}else if(a==="newPlan")planEditor();else if(a==="batch")batchEditor();else if(a==="batchAdd"){addBatchRow();refreshBatch()}else if(a==="batchRemove")b.closest(".batch-item").remove();else if(a==="importExcel")importExcel();else if(a==="exportExcel")exportExcel();else if(a==="readExcel")await parseExcel();else if(a==="excelTemplate"){try{downloadXlsx([EXCEL_HEADERS,["Dầu máy","XeSH_SaiGon",150000,"2026-10-01","Ví dụ, có thể xóa",10000,null,6,3000]],"Mau-nhap-bao-duong.xlsx");}catch(err){toast(err.message,true)}}else if(a==="partDetails")partDetails(plans.find(p=>p.id===id));else if(a==="editPlan")settingsEditor(plans.find(p=>p.id===id));else if(a==="editHistory")historyEditor(plans.find(p=>p.id===id),Number(b.dataset.index),b.dataset.from);else if(a==="moreHistory"){historyLimit+=20;showHistory()}else if(a==="replace")replacementEditor(plans.find(p=>p.id===id));else if(a==="cancel")returnFromEditor();else if(a==="delete"&&editing?.kind==="history"){await removeHistory()}else if(a==="delete"&&editing?.old){const {kind,old}=editing;if(kind==="vehicle"&&plans.some(p=>p.vehicle_id===old.id))return toast("Hãy xóa các lịch của xe trước.",true);if(!confirm(kind==="vehicle"?"Xóa xe này? Không thể hoàn tác.":"Xóa phụ tùng cùng toàn bộ lịch sử trong bản ghi này? Không thể hoàn tác."))return;busy=true;try{if(remote)await cloud.tableDelete(kind==="vehicle"?VT:PT,old.id,old.revision);setRows(kind==="vehicle"?vehicles.filter(v=>v.id!==old.id):vehicles,kind==="vehicle"?plans:plans.filter(p=>p.id!==old.id));close();toast("Đã xóa.");render()}catch(err){toast(err.message,true)}finally{busy=false}}});
 root.addEventListener("submit",async e=>{
  if(e.target.id!=="carForm")return;e.preventDefault();e.stopPropagation();if(busy||!editing)return;
  let data=Object.fromEntries(new FormData(e.target)),{kind,old,index,from}=editing,odoUpdated=false;busy=true;e.target.querySelectorAll("button").forEach(b=>b.disabled=true);
  try{
   let payload,table,v,nextVehicle,isReplacement=kind==="replace";
   if(kind==="import"){await applyImport(editing);return}if(kind==="batch"){await saveBatch(e.target);return}
   if(kind==="vehicle"){
    table=VT;payload=normalizeVehicle(data);if(plans.some(p=>p.vehicle_id===old?.id&&repairLedger(p).some(r=>Number(r.km)>payload.odometer)))throw Error("Km hiện tại không được nhỏ hơn km đã ghi khi thay phụ tùng.");
   }else{
    table=PT;v=vehicles.find(v=>v.id===(old?.vehicle_id||data.vehicle_id));if(!v)throw Error("Chọn xe.");
    if(kind==="settings"){
     if(partKey(data.part)!==partKey(old.part)&&findPartPlan(plans,v.id,data.part,old.id))throw Error("Tên này đã có lịch thay.");
     const checked=normalizePlan({...old,...data,vehicle_id:v.id},today(),v,{allowHistoryOnly:true});
     payload={part:checked.part,interval_days:checked.interval_days,interval_months:checked.interval_months,interval_km:checked.interval_km};
    }else{
    if(kind==="plan"&&!old){
     old=findPartPlan(plans,v.id,data.part);
     if(remote){const latest=findPartPlan(await cloud.tableList(PT),v.id,data.part);
      if((latest?.id||null)!==(old?.id||null)||(latest?.revision??null)!==(old?.revision??null))throw Error("Phụ tùng đã được thay đổi trên thiết bị khác. Hủy biểu mẫu và đồng bộ lại trước khi lưu.");
     }
     isReplacement=!!old;
    }else if(kind==="plan"&&old&&partKey(data.part)!==partKey(old.part)&&findPartPlan(plans,v.id,data.part,old.id)){
     throw Error("Tên này đã có lịch thay. Hãy dùng Ghi đã thay để cập nhật lịch đó.");
    }
    const enteredKm=kind==="history"?data.repair_km:kind==="replace"?data.replace_km:data.last_km;
    const odo=Number(enteredKm);
    nextVehicle=Number.isInteger(odo)&&odo>Number(v.odometer)&&odo<=10000000?{...v,odometer:odo}:v;
    if(kind==="history"){
     ensureLocalFresh();
     payload=editRepair(old,index,{date:data.repair_date,km:enteredKm,price:data.price,notes:data.notes,shop:data.shop},today(),nextVehicle);
    }else if(isReplacement){
     payload=replacementWithPrice(old,kind==="replace"?data.replace_date:data.last_date,enteredKm,data.price,today(),nextVehicle,data.notes);
     if(payload.notes?.length>2000)throw Error("Ghi chú quá dài.");
    }else payload=planWithPrice({...data,vehicle_id:v.id},today(),nextVehicle,old);
    if(kind!=="history")tagRepair(payload,data.shop);
    // Validate the complete repair before changing the odometer. If the second
    // write fails, the observed odometer is still valid and the repair isn't lost.
    if(nextVehicle!==v){const saved=await persist(VT,{odometer:nextVehicle.odometer},v);put(VT,v,saved);odoUpdated=true;}
    }
   }
   let result=await persist(table,payload,old);put(table,old,result);close();toast(isReplacement?"Đã ghi lần thay mới và tính hạn theo chu kỳ cũ.":kind==="history"?"Đã cập nhật lần thay.":"Đã lưu.");render();if(from==="part"&&result.vehicle_id){partDetails(findPartPlan(plans,result.vehicle_id,result.part));}
  }catch(err){toast((odoUpdated?"Đã cập nhật km xe; chưa lưu được lần thay. ":"")+err.message,true);e.target.querySelectorAll("button").forEach(b=>b.disabled=false)}finally{busy=false}
 });
 load();
}
