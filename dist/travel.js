import {escapeHTML as h,dayDiff} from "./core.js";
import {HUB} from "./hub-v4.js";
import {transient} from "./sync-v4.js";
import {nativeSaveBlob} from "./widget-bridge.js";
import {STOP_TYPES,EXPENSE_TYPES,TRIP_LIMITS,money,newId,tripInfo,tripDefaults,tripStatus,checkSize,memberName,memberInUse,checkedStop,orderedStops,visitedPlaces,checkedExpense,expenseSummary,settlements,checkedTransfer,stopMapURL,routeLinks,copySettlement,travelCSV,validateTripDates} from "./travel-core.js";
import {ROUTE_MODES,dayStops,routeSignature,scheduleLegs,kmText,durationText,coordinateOK,applyOrderPlan,orderPlan} from "./travel-route-core.js";
import {makeRouteState,mountRoutePlanner,routeLegMarkup} from "./travel-route-ui.js";
import {AI_MODES,AI_MAX_PROMPT,planContext,proposal,applyProposal,parsePlanJSON,copyPrompt} from "./travel-ai-core.js";
import {requestTravelPlan} from "./travel-ai.js";
import {openGooglePicker} from "./travel-google-ui.js";
import {openImportDialog} from "./travel-import-ui.js";

const statusNames={planned:"Sắp đi",active:"Đang đi",finished:"Đã kết thúc"};
const icons={food:"🍜",sight:"📍",stay:"🏨",transport:"🚗",shopping:"🛍",activity:"🎟",other:"•"};
const tabs={timeline:"Lịch trình",map:"Bản đồ",money:"Chi tiêu",settlement:"Quyết toán",prepare:"Chuẩn bị"};
const fmt=d=>d?d.split("-").reverse().join("/"):"";
const recent=new Map();
let routeSession={scope:null,cache:new Map(),mode:"driving",buffer:10};
export function clearTravelRouteCache(){routeSession.cache.clear();routeSession={scope:null,cache:new Map(),mode:"driving",buffer:10}}
const checked=(o)=>o?" checked":"";
const selected=(o)=>o?" selected":"";
const action=(label,key,id="",cls="secondary")=>'<button type="button" class="'+cls+'" data-trip-action="'+key+'"'+(id?' data-id="'+h(id)+'"':'')+'>'+h(label)+'</button>';
const opt=(v,label,isSelected)=>'<option value="'+h(v)+'"'+selected(isSelected)+'>'+h(label)+'</option>';
const field=(label,html)=>'<div class="field"><label>'+h(label)+html+'</label></div>';
const input=(name,value="",attrs="")=>'<input name="'+name+'" value="'+h(value??"")+'" '+attrs+'>';
const textarea=(name,value="",placeholder="")=>'<textarea name="'+name+'" rows="3" maxlength="2000" placeholder="'+h(placeholder)+'">'+h(value??"")+'</textarea>';
const select=(name,values,v)=>'<select name="'+name+'">'+Object.entries(values).map(([id,label])=>opt(id,label,id===v)).join("")+'</select>';
const dateInput=(name,value,min,max)=>input(name,value,'type="date" required'+(min?' min="'+h(min)+'"':'')+(max?' max="'+h(max)+'"':''));
const numberInput=(name,value,required=false)=>input(name,value,'type="number" inputmode="numeric" min="0" max="1000000000000" step="1" '+(required?"required":""));
const mapAnchor=s=>'<a class="secondary trip-map-link" href="'+h(stopMapURL(s))+'" target="_blank" rel="noopener noreferrer">Mở Google Maps</a>';
const empty=(title,sub="")=>'<div class="empty"><strong>'+h(title)+'</strong>'+h(sub)+'</div>';
const moneyStat=(label,value,sub="")=>'<div class="trip-stat"><small>'+h(label)+'</small><strong>'+h(value)+'</strong>'+(sub?'<span>'+h(sub)+'</span>':'')+'</div>';
export async function travelReady(cloud){
 if(!cloud?.user||!cloud.sync.ready)return false;
 const cached=!!cloud.sync.scope().travelReady;
 // Don't retry a network probe while wholly offline; a known migration is enough.
 if(cloud.sync.offline&&cached)return true;
 try{const result=await cloud.request("/rest/v1/rpc/ssk_travel_ready",{method:"POST",auth:true,body:{}});if(result!==true)throw Error("Chưa bật module du lịch.");
 cloud.sync.patch(x=>x.travelReady=true);return true
 }catch(e){if(transient(e)&&cached)return true;if(e.status===404||e.code==="PGRST202"||/schema cache|does not exist|could not find the function/i.test(e.message)){cloud.sync.patch(x=>x.travelReady=false);return false}throw e}
}

export function mountTravel(root,{cloud,today,toast,onDirty=()=>{},onCalendar=()=>{},routeRequestImpl}={}){
 const owner=cloud?.user?.id,scope=cloud?.config?.url+":"+owner;
 const remembered=recent.get(scope)||{};
 if(routeSession.scope!==scope)routeSession={scope,cache:new Map(),mode:"driving",buffer:10};
 let rows=[],active=remembered.active||null,tab=remembered.tab||"timeline",filter="all",q="",day=remembered.day||"all",routeMode=routeSession.mode,routeBuffer=routeSession.buffer,busy=false,modal=null,cleanupRoute=()=>{};
 const routeCache=routeSession.cache;
 const connected=()=>root.isConnected&&cloud?.user?.id===owner;
 const row=()=>rows.find(r=>r.id===active),trip=()=>row()?.data;
 const name=id=>trip()?.members.find(m=>m.id===id)?.name||"Không rõ";
 const remember=()=>recent.set(scope,{active,tab,day});
 const infoBanner=()=>cloud.sync.error?'<div class="error-banner">Chưa đồng bộ: '+h(cloud.sync.error)+' — giữ dữ liệu cục bộ, không ghi đè máy chủ. Vào Cài đặt để xử lý.</div>':cloud.sync.offline||cloud.sync.pending?'<div class="demo-banner"><span>'+(cloud.sync.offline?"Đang offline":"Chờ đồng bộ")+' · '+cloud.sync.pending+' thay đổi chờ</span></div>':"";
 if(!owner||!cloud.sync.ready){root.innerHTML='<section class="panel settings-card"><h2>Sổ du lịch</h2><p>Đăng nhập và hoàn thành migration v4.0 trước khi bật module du lịch.</p><a class="secondary" href="migration-v4.0.sql" download>Migration v4.0</a> <a class="secondary" href="migration-v4.1.sql" download>Migration v4.1</a></section>';return}
 function listPage(){
  const n=rows.length,visited=rows.reduce((s,r)=>s+visitedPlaces(r.data),0),stops=rows.reduce((s,r)=>s+r.data.stops.length,0);
  const list=rows.filter(r=>(filter==="all"||tripStatus(r.data,today())===filter)&&(!q||(r.data.name+" "+r.data.destination+" "+r.data.stops.map(s=>s.name+" "+s.address).join(" ")).toLocaleLowerCase("vi").includes(q.toLocaleLowerCase("vi")))).sort((a,b)=>b.data.start.localeCompare(a.data.start));
  root.innerHTML='<div class="trip-head heading"><div><h1>Sổ du lịch</h1><p>Lên lịch, lưu những địa điểm đã đến và chia chi phí chuyến đi.</p></div>'+action("＋ Chuyến đi mới","new","","primary")+'</div>'+infoBanner()+'<div class="trip-stats trips-overview">'+moneyStat("Chuyến đi",n)+moneyStat("Hoạt động / điểm dừng",stops)+moneyStat("Nơi đã ghé",visited,"Theo từng chuyến")+'</div><div class="toolbar trip-list-toolbar"><div class="search"><input id="tripSearch" value="'+h(q)+'" placeholder="Tìm chuyến đi hoặc địa điểm" aria-label="Tìm chuyến đi"></div><select id="tripFilter" aria-label="Lọc chuyến đi">'+opt("all","Tất cả chuyến",filter==="all")+Object.entries(statusNames).map(([k,v])=>opt(k,v,filter===k)).join("")+'</select>'+action("Đồng bộ","reload")+'</div><div id="tripCards" class="trip-grid">'+listCards(list)+'</div>';
 }
 function listCards(list){
  return list.length?list.map(r=>{const t=r.data,s=expenseSummary(t),status=tripStatus(t,today()),v=t.stops.filter(x=>x.visited).length;return '<button type="button" class="panel trip-card" data-trip-action="open" data-id="'+h(r.id)+'"><div class="trip-card-top"><span class="trip-card-icon">⌖</span><span class="trip-status '+status+'">'+statusNames[status]+'</span></div><h2>'+h(t.name)+'</h2><p class="trip-card-destination">'+h(t.destination||"Chưa đặt nơi đến")+'</p><p class="trip-card-date">'+fmt(t.start)+' – '+fmt(t.end)+' · '+(dayDiff(t.end,t.start)+1)+' ngày</p><div class="trip-card-count"><span>'+t.members.length+' người</span><span>'+t.stops.length+' hoạt động</span><span>'+v+' đã ghé</span></div><div class="trip-card-foot"><div><small>Tổng đã chi</small><strong>'+money(s.total)+'</strong></div><span class="trip-open">Chi tiết</span></div></button>'}).join(""):'<section class="panel trip-empty">'+empty(rows.length?"Không tìm thấy chuyến đi":"Chưa có chuyến đi",rows.length?"Thử thay đổi bộ lọc.":"Tạo chuyến đi đầu tiên để bắt đầu lập lịch và ghi chi phí.")+(rows.length?"":action("＋ Tạo chuyến đi","new","","primary"))+'</section>';
 }
 function detailPage(){
  const r=row();if(!r){active=null;return listPage()}const t=r.data,s=expenseSummary(t),status=tripStatus(t,today());
  root.innerHTML='<div class="trip-detail-head"><div class="trip-back-row">'+action("‹ Tất cả chuyến đi","back")+'<span class="trip-status '+status+'">'+statusNames[status]+'</span></div><div class="trip-head heading"><div><h1>'+h(t.name)+'</h1><p>'+h(t.destination||"Chuyến du lịch")+' · '+fmt(t.start)+' – '+fmt(t.end)+' · '+t.members.length+' người</p></div><div class="trip-actions">'+action("Thêm vào lịch","calendar")+action("Sửa chuyến","edit-trip")+action("Xuất CSV","export")+'</div></div></div>'+infoBanner()+'<div class="trip-stats trip-detail-stats">'+moneyStat("Đã chi",money(s.total))+moneyStat("Ngân sách",t.budget==null?"Chưa đặt":money(t.budget),s.remaining==null?"":s.remaining<0?"Vượt "+money(-s.remaining):"Còn "+money(s.remaining))+moneyStat("Đã ghé",t.stops.filter(x=>x.visited).length+" / "+t.stops.length,"Điểm dừng")+'</div><nav class="trip-tabs" aria-label="Nội dung chuyến đi">'+Object.entries(tabs).map(([id,label])=>'<button type="button" data-trip-action="tab" data-id="'+id+'" class="'+(tab===id?"active":"")+'" aria-pressed="'+(tab===id)+'">'+label+'</button>').join("")+'</nav><div id="tripTabContent"></div>';
  renderTab();
 }
 function routeKey(t,d,mode=routeMode){return (row()?.id||"")+":"+d+":"+routeSignature(dayStops(t,d),t.destination,mode)}
 function routeFor(t,d,create=false){const key=routeKey(t,d);let state=routeCache.get(key);if(!state&&create){state=makeRouteState(dayStops(t,d));routeCache.set(key,state);if(routeCache.size>24)routeCache.delete(routeCache.keys().next().value)}return state}
 function renderTab(){
  cleanupRoute();cleanupRoute=()=>{};
  const node=root.querySelector("#tripTabContent");if(!node||!trip())return;const t=trip();
  if(tab==="timeline")node.innerHTML=timeline(t);
  else if(tab==="map"){
   const dates=[...new Set(orderedStops(t).map(s=>s.date))];
   if(day==="all"||!dates.includes(day))day=dates.find(d=>d>=today())||dates[0]||t.start;
   const stops=dayStops(t,day),state=routeFor(t,day,true),base=row(),snapshot=JSON.stringify(t),mapDate=day,mode=routeMode;
   node.innerHTML=mapTab(t);
   const current=()=>connected()&&row()?.id===base.id&&Number(row()?.revision)===Number(base.revision)&&JSON.stringify(trip())===snapshot;
   async function saveRouteChange(next,retain=false){
    if(busy||!current()){toast("Lịch trình đã thay đổi. Hãy mở lại bản đồ.",true);return}
    busy=true;onDirty(true);
    try{await saveTrip(next,true);if(retain){const key=routeKey(next,mapDate,mode);routeCache.set(key,state)}else{tab="timeline"}render()}catch(e){toast(e.message,true)}finally{busy=false;onDirty(false)}
   }
   cleanupRoute=mountRoutePlanner(node.querySelector("#tripRoutePlanner"),{trip:t,date:mapDate,stops,mode,buffer:routeBuffer,state,cloud,request:routeRequestImpl,onEdit:s=>stopEditor(s),onMode:m=>{if(!Object.hasOwn(ROUTE_MODES,m))return;routeSession.mode=routeMode=m;renderTab()},onBuffer:b=>{routeSession.buffer=routeBuffer=b;renderTab()},onUpdated:()=>{},onSaveCoords:places=>{
    const map=new Map(places.filter(s=>coordinateOK(s.coords)).map(s=>[s.id,s.coords]));
    if(!map.size)return;const next={...t,stops:t.stops.map(s=>map.has(s.id)?{...s,coords:map.get(s.id)}:s)};
    if(confirm("Lưu các tọa độ đã chọn vào lịch trình? Không thay đổi giờ hoặc chi phí."))saveRouteChange(next,true)
   },onApplyOrder:(proposal,plan)=>{
    if(!plan||!current())return;const preview=plan.map(c=>c.stop.name+": "+c.stop.time+" → "+c.time).join("\n");
    if(confirm("Đổi các mốc giờ theo thứ tự đề xuất? Kiểm tra lịch đặt chỗ trước khi áp dụng.\n\n"+preview)){
     try{saveRouteChange(applyOrderPlan(t,stops,proposal.order))}catch(e){toast(e.message,true)}
    }
   }});
  }else if(tab==="money")node.innerHTML=expenseTab(t);else if(tab==="settlement")node.innerHTML=settlementTab(t);else node.innerHTML=prepareTab(t)
 }
 const shownStops=t=>orderedStops(t).filter(s=>day==="all"||s.date===day);
 function daySelect(t,allowAll=true){const days=[...new Set(t.stops.map(s=>s.date))].sort();return '<select id="tripDay" aria-label="Chọn ngày">'+(allowAll?opt("all","Tất cả ngày",day==="all"):"")+(!allowAll&&!days.length?opt(t.start,fmt(t.start),true):"")+days.map(d=>opt(d,"Ngày "+(dayDiff(d,t.start)+1)+" · "+fmt(d),day===d)).join("")+'</select>'}
 function timeline(t){
  const list=shownStops(t),days=[...new Set(list.map(s=>s.date))];
  return '<div class="trip-section-head trip-timeline-toolbar"><div><h2>Lịch trình</h2><p>'+list.length+' hoạt động · '+list.filter(s=>s.visited).length+' đã đến</p></div><div class="trip-actions">'+daySelect(t)+action("📍 Chọn điểm · Maps","google-pick","","primary")+action("＋ Hoạt động","new-stop")+action("Nhập lịch","smart-import")+action("✦ AI","ai-plan")+'</div></div>'+(days.length?days.map(d=>{
   const entries=list.filter(s=>s.date===d),state=routeFor(t,d),route=state?.route,legs=route?scheduleLegs(entries,route.legs,routeBuffer):[],total=route?route.legs.reduce((a,l)=>({meters:a.meters+l.meters,seconds:a.seconds+l.seconds}),{meters:0,seconds:0}):null;
   return '<section class="trip-day trip-day-compact"><div class="trip-day-heading"><div><span>Ngày '+(dayDiff(d,t.start)+1)+'</span><strong>'+fmt(d)+'</strong></div><div class="trip-day-controls">'+(total?'<small>'+h(kmText(total.meters))+' · '+h(durationText(total.seconds))+'</small>':'<small>'+entries.length+' điểm</small>')+action("Google Maps","google-pick",d)+action(total?"Xem tuyến":"Tính tuyến","route-day",d)+'</div></div><div class="panel trip-compact-list">'+entries.map((s,i)=>(i&&legs[i-1]?routeLegMarkup(legs[i-1]):"")+stopCard(s,t,i)).join("")+'</div></section>'
  }).join(""):empty("Chưa có hoạt động","Thêm quán ăn, khách sạn, vé tham quan, địa điểm check-in hoặc lịch di chuyển."));
 }
 function stopCard(s,t,i){
  const es=t.expenses.filter(e=>e.stopId===s.id),total=es.reduce((n,e)=>n+e.amount,0);
  const meta=[s.address||STOP_TYPES[s.category],es.length?"Đã chi "+money(total):s.estimate!=null?"Dự kiến "+money(s.estimate):""].filter(Boolean).join(" · ");
  return '<article class="trip-compact-stop"><div class="trip-compact-row"><div class="trip-compact-time"><strong>'+h(s.time||"—")+'</strong><small>'+String(i+1)+'</small></div><button type="button" class="trip-compact-name" data-trip-action="edit-stop" data-id="'+h(s.id)+'"><strong><span aria-hidden="true">'+(icons[s.category]||"•")+'</span> '+h(s.name)+'</strong><small>'+h(meta)+'</small></button><button type="button" class="trip-compact-check '+(s.visited?"visited":"")+'" data-trip-action="visit" data-id="'+h(s.id)+'" aria-label="'+(s.visited?"Bỏ check-in ":"Check-in ")+h(s.name)+'" aria-pressed="'+s.visited+'" title="'+(s.visited?"Đã đến":"Check-in")+'">'+(s.visited?"✓":"○")+'</button><button type="button" class="trip-compact-more" data-trip-action="expand-stop" aria-expanded="false" aria-label="Thêm chi tiết '+h(s.name)+'">⋯</button></div><div class="trip-compact-extra" hidden>'+ (s.address?'<p>'+h(s.address)+'</p>':"")+(s.notes?'<p class="trip-note">'+h(s.notes)+'</p>':"")+(s.rating?'<p class="trip-rating">'+("★".repeat(s.rating))+("☆".repeat(5-s.rating))+'</p>':"")+(es.length?'<div class="trip-mini-expenses">'+es.map(e=>'<button type="button" data-trip-action="edit-expense" data-id="'+h(e.id)+'"><span>'+h(e.title)+' · '+h(name(e.payer))+' trả</span><strong>'+money(e.amount)+'</strong></button>').join("")+'</div>':'')+'<div class="trip-actions">'+mapAnchor(s)+action("＋ Ghi chi","new-expense",s.id)+action("Chi tiết / sửa","edit-stop",s.id)+'</div></div></article>'
 }
 function mapTab(t){return '<div class="trip-section-head"><div><h2>Bản đồ chuyến đi</h2><p>Chọn điểm để mở trực tiếp Google Maps.</p></div><div class="trip-actions">'+daySelect(t,false)+action("📍 Chọn điểm · Maps","google-pick","","primary")+action("Lịch trình","tab","timeline")+'</div></div><div class="trip-map-secondary-title"><h3>Tính tuyến trong ứng dụng</h3><small>Tùy chọn · cần cấu hình API bản đồ</small></div><div id="tripRoutePlanner"></div>'}
 function expenseTab(t){
  const s=expenseSummary(t),byCat=Object.entries(s.categories).sort((a,b)=>b[1]-a[1]),expenses=[...t.expenses].sort((a,b)=>b.date.localeCompare(a.date));
  return '<div class="trip-section-head"><div><h2>Nhật ký chi tiêu</h2><p>'+expenses.length+' khoản chi · tính bằng VNĐ</p></div>'+action("＋ Khoản chi","new-expense","","primary")+'</div><section class="panel trip-section"><h2>Chi phí theo nhóm</h2>'+ (byCat.length?'<div class="trip-cost-categories">'+byCat.map(([k,v])=>'<div><div><span>'+h(EXPENSE_TYPES[k]||"Khác")+'</span><strong>'+money(v)+'</strong></div><div class="trip-bar"><span style="width:'+Math.min(100,Math.round(v/s.total*100))+'%"></span></div></div>').join("")+'</div>':empty("Chưa có chi phí"))+(s.planned?'<p class="trip-note">Tổng dự kiến tại các điểm: '+money(s.planned)+' (không tính vào tiền thực chi).</p>':"")+'</section><section class="panel trip-section"><h2>Các khoản đã chi</h2>'+(expenses.length?expenses.map(e=>'<button type="button" class="trip-expense-row" data-trip-action="edit-expense" data-id="'+h(e.id)+'"><div><strong>'+h(e.title)+'</strong><small>'+fmt(e.date)+' · '+h(EXPENSE_TYPES[e.category])+' · '+h(name(e.payer))+' trả</small><small>'+h(e.stopId?t.stops.find(s=>s.id===e.stopId)?.name||"":"Chi phí chung")+' · Chia '+e.shares.length+' người</small></div><strong>'+money(e.amount)+'</strong></button>').join(""):empty("Chưa ghi khoản chi","Thêm một khoản chi chung hoặc chi ngay tại một hoạt động."))+'</section>'
 }
 function settlementTab(t){
  const s=expenseSummary(t),moves=settlements(s.member);
  return '<div class="trip-section-head"><div><h2>Quyết toán chuyến đi</h2><p>Đã chi trừ phần chịu, sau khi tính các khoản đã hoàn trả.</p></div><div class="trip-actions">'+action("Sao chép","copy")+action("＋ Ghi chuyển tiền","new-transfer","","primary")+'</div></div><section class="panel trip-section"><h2>Chi tiết từng thành viên</h2><div class="trip-members">'+s.member.map(m=>'<div class="trip-member"><span class="trip-member-avatar">'+h(m.name.slice(0,1).toUpperCase())+'</span><div><strong>'+h(m.name)+'</strong><small>Đã chi '+money(m.paid)+' · Phần chịu '+money(m.share)+'</small>'+(m.sent||m.received?'<small>Đã chuyển '+money(m.sent)+' · Đã nhận '+money(m.received)+'</small>':"")+'</div><div class="trip-balance '+(m.balance<0?"negative":m.balance>0?"positive":"")+'"><small>'+(m.balance<0?"Cần trả":m.balance>0?"Cần nhận":"Đã cân bằng")+'</small><strong>'+money(Math.abs(m.balance))+'</strong></div></div>').join("")+'</div></section><section class="panel trip-section"><h2>Đề xuất chuyển tiền</h2>'+(moves.length?moves.map((x,i)=>'<div class="trip-settle-row"><div><strong>'+h(name(x.from))+' <span class="trip-settle-arrow">→</span> '+h(name(x.to))+'</strong><small>'+money(x.amount)+'</small></div>'+action("Ghi đã chuyển","suggest-transfer",String(i))+'</div>').join(""):empty("Đã cân bằng","Không còn khoản cần chuyển giữa các thành viên theo sổ chi tiêu."))+'</section><section class="panel trip-section"><h2>Lịch sử chuyển tiền</h2>'+(t.transfers.length?[...t.transfers].sort((a,b)=>b.date.localeCompare(a.date)).map(x=>'<div class="trip-settle-row"><div><strong>'+h(name(x.from))+' → '+h(name(x.to))+'</strong><small>'+fmt(x.date)+' · '+money(x.amount)+'</small></div>'+action("Sửa","edit-transfer",x.id)+'</div>').join(""):empty("Chưa ghi chuyển tiền"))+'</section>'
 }
 function prepareTab(t){
  const done=t.checklist.filter(x=>x.done).length;
  return '<section class="panel trip-section"><div class="trip-section-head"><h2>Thành viên ('+t.members.length+')</h2>'+action("＋ Thêm người","new-member","","primary")+'</div>'+t.members.map(m=>'<div class="trip-place-row"><span class="trip-member-avatar">'+h(m.name.slice(0,1).toUpperCase())+'</span><div><strong>'+h(m.name)+'</strong><small>'+ (memberInUse(t,m.id)?"Đã có giao dịch":"Chưa ghi giao dịch")+'</small></div>'+action("Sửa","edit-member",m.id)+'</div>').join("")+'</section><section class="panel trip-section"><div class="trip-section-head"><div><h2>Checklist chuẩn bị</h2><p>'+done+'/'+t.checklist.length+' hoàn thành</p></div>'+action("＋ Thêm việc","new-check","","primary")+'</div>'+(t.checklist.length?'<div class="trip-checklist">'+t.checklist.map(x=>'<div><button class="trip-check-label '+(x.done?"done":"")+'" type="button" data-trip-action="toggle-check" data-id="'+h(x.id)+'" aria-pressed="'+x.done+'"><span>'+ (x.done?"✓":"○")+'</span> '+h(x.label)+'</button>'+action("Sửa","edit-check",x.id)+'</div>').join("")+'</div>':empty("Chưa có việc cần chuẩn bị","Thêm vé, đặt phòng, giấy tờ, sạc dự phòng hoặc hành lý."))+'</section>'+(t.notes?'<section class="panel trip-section"><h2>Ghi chú chung</h2><p class="trip-note">'+h(t.notes)+'</p></section>':"")
 }
 function render(){cleanupRoute();cleanupRoute=()=>{};if(!connected())return;remember();if(active)detailPage();else listPage()}
 async function load(){
  if(busy||!connected())return;cleanupRoute();cleanupRoute=()=>{};busy=true;root.innerHTML='<div class="panel empty">Đang tải Sổ du lịch…</div>';
  try{if(!await travelReady(cloud)){root.innerHTML='<section class="panel settings-card"><h2>Bật Sổ du lịch v4.1</h2><p>Chạy SQL bổ sung một lần trong Supabase SQL Editor. Dữ liệu v4.0 được giữ nguyên.</p><div class="settings-buttons"><a class="primary" href="migration-v4.1.sql" download>Tải migration v4.1</a>'+action("Kiểm tra lại","reload")+'</div></section>';return}
   rows=(await cloud.tableList(HUB)).filter(r=>r.kind==="trip");if(!connected())return;if(active&&!row())active=null;render()
  }catch(e){if(connected())root.innerHTML='<div class="error-banner">'+h(e.message)+'</div>'+action("Thử lại","reload")}finally{busy=false}
 }
 function showDialog(title,body,handler,deleteHandler=null){
  if(modal?.open||busy)return;
  const d=document.createElement("dialog");d.className="trip-dialog";d.innerHTML='<form id="tripEditor"><div class="modal-head"><h2>'+h(title)+'</h2><button type="button" class="icon-btn" data-editor-close aria-label="Đóng">×</button></div><div class="trip-editor-body">'+body+'</div><div class="trip-editor-error error-banner" hidden role="alert"></div><div class="modal-footer">'+(deleteHandler?'<button type="button" class="danger" data-editor-delete>Xóa</button>':"")+'<div class="spacer"></div><button type="button" class="secondary" data-editor-close>Hủy</button><button type="submit" class="primary">Lưu</button></div></form>';
  root.append(d);modal=d;d.showModal();d.addEventListener("close",()=>{if(modal===d)modal=null;d.remove()},{once:true});d.addEventListener("cancel",e=>{if(busy)e.preventDefault()});
  const execute=async fn=>{if(busy)return;busy=true;onDirty(true);d.querySelectorAll("button").forEach(b=>b.disabled=true);const err=d.querySelector(".trip-editor-error");err.hidden=true;
   try{const saved=await fn();if(saved===false)return;d.close();if(connected())render()}catch(e){if(d.isConnected){err.textContent=e.message;err.hidden=false;err.scrollIntoView({block:"nearest"})}else toast(e.message,true)}finally{busy=false;onDirty(false);d.querySelectorAll("button").forEach(b=>b.disabled=false)}};
  d.querySelectorAll("[data-editor-close]").forEach(b=>b.onclick=()=>{if(!busy)d.close()});
  if(deleteHandler)d.querySelector("[data-editor-delete]").onclick=()=>execute(deleteHandler);
  d.querySelector("form").addEventListener("submit",e=>{e.preventDefault();const fd=new FormData(e.target);execute(()=>handler(fd,e.target))});return d;
 }
 async function saveTrip(data,archive=false){
  checkSize(data);const old=row();if(!connected())throw Error("Phiên làm việc đã thay đổi.");
  const saved=old?await cloud.tableUpdate(HUB,old.id,old.revision,{data},archive):await cloud.tableInsert(HUB,{kind:"trip",data});
  if(!connected())return;rows=[...rows.filter(r=>r.id!==saved.id),saved];active=saved.id;remember();toast(cloud.sync.error?"Đã lưu cục bộ, đồng bộ bị dừng: "+cloud.sync.error:cloud.sync.pending?"Đã lưu trên thiết bị, chờ đồng bộ.":"Đã lưu chuyến đi.");
 }
 function importEditor(){
  if(modal?.open||busy||!row())return;const original=row(),base=structuredClone(original.data),snapshot=JSON.stringify(base);
  modal=openImportDialog(root,{trip:base,cloud,isCurrent:()=>connected()&&row()?.id===original.id&&Number(row()?.revision)===Number(original.revision)&&JSON.stringify(trip())===snapshot,onSave:async next=>{busy=true;onDirty(true);try{await saveTrip(next,true)}finally{busy=false;onDirty(false)}},onSaved:()=>{day="all";tab="timeline";if(connected())render()},onAI:text=>aiEditor(text),onClose:d=>{if(modal===d)modal=null}});
 }
 function aiEditor(prefill=""){
  if(modal?.open||busy||!row())return;
  const baseRow=row(),base=structuredClone(baseRow.data),initialDay=day==="all"?null:day,baseJson=JSON.stringify(base);
  const d=document.createElement("dialog");d.className="trip-dialog trip-ai-dialog";
  d.innerHTML='<div class="modal-head"><div><h2>AI lập lịch du lịch</h2><small>'+h(base.destination||base.name)+'</small></div><button type="button" class="icon-btn" data-ai-close aria-label="Đóng">×</button></div><div class="trip-editor-body"><div class="trip-ai-intro"><p>Tạo sườn, lên lịch chi tiết, dán lịch trình hoặc chỉnh sửa bằng tiếng Việt.</p></div><div class="field"><label>Nhiệm vụ <select name="mode">'+Object.entries(AI_MODES).map(([k,v])=>opt(k,v,k===(base.stops.length?"edit":"outline"))).join("")+'</select></label></div><div class="fields">'+field("Từ ngày",dateInput("start",initialDay||base.start,base.start,base.end))+field("Đến ngày",dateInput("end",initialDay||base.end,base.start,base.end))+'</div><div class="field"><label>Yêu cầu / bản thảo<textarea name="prompt" rows="5" maxlength="'+AI_MAX_PROMPT+'" placeholder="Ví dụ: Hãy sửa lịch trình ngày 30/12/2026 buổi sáng đi chơi công viên thành đi ăn sáng."></textarea></label><div class="trip-ai-examples"><button type="button" class="secondary" data-ai-example="outline">Tạo sườn</button><button type="button" class="secondary" data-ai-example="detail">Lịch chi tiết</button><button type="button" class="secondary" data-ai-example="import">Dán bản thảo</button></div></div><label class="trip-ai-consent"><input type="checkbox" name="consent"> Tôi đồng ý gửi yêu cầu, nơi đến, ngày và danh sách hoạt động trong phạm vi chọn qua Supabase đến Groq. Không gửi thông tin chi phí, thành viên, mật khẩu hay ghi chú đã lưu.</label><div class="trip-ai-buttons"><button type="button" class="primary" data-ai-generate>✦ Yêu cầu AI</button><button type="button" class="secondary" data-ai-copy>Sao chép prompt</button></div><details class="trip-ai-manual"><summary>Nhập JSON từ ChatGPT / AI khác</summary><p>Dùng nút Sao chép prompt, gửi cho AI bạn chọn, rồi dán nguyên JSON kết quả vào đây. Dùng chế độ và ngày giống lúc sao chép.</p><textarea name="delivery" rows="4" maxlength="120000" placeholder="Dán JSON kết quả tại đây"></textarea><button type="button" data-ai-import class="secondary">Đọc bản thảo JSON</button><div data-ai-prompt hidden><label>Prompt để sao chép thủ công<textarea name="copied" readonly rows="4"></textarea></label></div></details><p class="trip-ai-status" role="status" aria-live="polite"></p><div class="error-banner" data-ai-error hidden role="alert"></div><section data-ai-preview hidden></section><p class="trip-form-hint">AI không tra cứu trực tiếp bản đồ hoặc giờ mở cửa. Xác minh địa điểm, giờ và địa chỉ trước khi lưu.</p><a href="HUONG-DAN-AI-v4.2.txt" class="trip-ai-help" target="_blank" rel="noopener">Hướng dẫn bật AI và quyền riêng tư</a></div><div class="modal-footer"><button class="secondary" data-ai-close type="button">Đóng</button><button class="primary" data-ai-apply type="button" disabled>Lưu thay đổi đã chọn</button></div>';
  root.append(d);modal=d;d.showModal();
  const $=sel=>d.querySelector(sel),mode=$('[name="mode"]'),start=$('[name="start"]'),end=$('[name="end"]'),prompt=$('[name="prompt"]'),consent=$('[name="consent"]'),preview=$('[data-ai-preview]'),err=$('[data-ai-error]'),status=$('.trip-ai-status'),apply=$('[data-ai-apply]'),generate=$('[data-ai-generate]');
  let current=null,controller=null,running=false,applying=false;
  const alive=()=>connected()&&d.isConnected&&d.open;
  const showError=e=>{if(!alive())return;err.textContent=e.message||String(e);err.hidden=false;status.textContent=""};
  const clearError=()=>{err.hidden=true;err.textContent=""};
  const invalidate=()=>{current=null;preview.hidden=true;preview.innerHTML="";apply.disabled=true;status.textContent="";clearError()};
  const requestContext=()=>planContext(base,mode.value,prompt.value,start.value,end.value);
  const stillCurrent=()=>{const now=row();return alive()&&now?.id===baseRow.id&&Number(now.revision)===Number(baseRow.revision)&&JSON.stringify(now.data)===baseJson};
  const stopSummary=s=>'<div><strong>'+h(fmt(s.date)+' · '+(s.time||"Chưa đặt giờ")+' · '+s.name)+'</strong><small>'+h(STOP_TYPES[s.category]||"Khác")+(s.address?' · '+h(s.address):' · Chưa có địa chỉ')+'</small>'+(s.notes?'<small>'+h(s.notes)+'</small>':'')+(s.estimate!=null?'<small>Dự kiến (đã lưu): '+money(s.estimate)+'</small>':'')+'</div>';
  function setRunning(v){running=v;generate.disabled=v;generate.textContent=v?"Đang phân tích…":"✦ Yêu cầu AI";for(const el of [mode,start,end,prompt,$('[data-ai-copy]'),$('[data-ai-import]'),$('[name="delivery"]'),...d.querySelectorAll('[data-ai-example]')])el.disabled=v;apply.disabled=v||!current?.changes.length}
  function showPlan(result,ctx){
   if(!stillCurrent())throw Error("Lịch trình đã đổi. Đóng và mở lại AI để lấy dữ liệu mới.");
   current=proposal(result,base,ctx);preview.hidden=false;status.textContent="";
   const changes=current.changes;preview.innerHTML='<h3>Xem trước '+changes.length+' thay đổi</h3>'+(current.message?'<p class="trip-note">'+h(current.message)+'</p>':'')+(changes.length?'<div class="trip-ai-review-top"><small>Chỉ lưu mục được chọn. Các thay đổi có thể khôi phục từ Thùng rác.</small><button type="button" class="secondary" data-ai-all>Chọn / bỏ tất cả</button></div><div class="trip-ai-review">'+changes.map((c,i)=>'<article class="trip-ai-change '+c.action+'"><label><input type="checkbox" name="include" value="'+i+'" checked><strong>'+({add:"Thêm",update:"Sửa",remove:"Xóa"}[c.action])+'</strong></label>'+(c.before?'<div class="trip-ai-before"><small>Trước</small>'+stopSummary(c.before)+'</div>':'')+(c.after?'<div class="trip-ai-after"><small>'+(c.before?"Sau":"Hoạt động mới")+'</small>'+stopSummary(c.after)+'</div>':'')+(c.before&&c.after&&(c.before.name!==c.after.name||c.before.address!==c.after.address)?'<small>Đổi địa điểm: ghim/link Maps cũ được bỏ. Chi phí dự kiến cũ (nếu có) được giữ.</small>':'')+'</article>').join("")+'</div>':'<p>Không có thay đổi để lưu. Hãy bổ sung yêu cầu hoặc thu hẹp phạm vi.</p>');
   const count=()=>{const n=preview.querySelectorAll('[name="include"]:checked').length;apply.disabled=running||!n;apply.textContent=n?"Lưu "+n+" thay đổi":"Lưu thay đổi đã chọn"};
   preview.onchange=count;const all=preview.querySelector('[data-ai-all]');if(all)all.onclick=()=>{const boxes=[...preview.querySelectorAll('[name="include"]')],next=boxes.some(x=>!x.checked);boxes.forEach(x=>x.checked=next);count()};count();preview.scrollIntoView({block:"nearest"});
  }
  d.querySelectorAll('[data-ai-close]').forEach(b=>b.onclick=()=>{if(!applying)d.close()});
  d.addEventListener("cancel",e=>{if(applying)e.preventDefault()});
  d.addEventListener("close",()=>{controller?.abort();if(modal===d)modal=null;d.remove()},{once:true});
  const placeholders={outline:"Ví dụ: Đà Lạt 3 ngày 2 đêm, ưu tiên quán cà phê đẹp và ẩm thực địa phương, đi ít điểm.",detail:"Ví dụ: Lập lịch từng ngày có khung giờ, ăn sáng, tham quan, nghỉ trưa, ăn tối, di chuyển hợp lý.",import:"Dán nguyên văn lịch trình đã có (ngày, giờ, địa điểm, ghi chú).",edit:"Ví dụ: Hãy sửa lịch trình ngày 30/12/2026 buổi sáng đi chơi công viên thành đi ăn sáng."};
  mode.addEventListener("change",()=>{prompt.placeholder=placeholders[mode.value];invalidate()});prompt.placeholder=placeholders[mode.value];if(mode.value==="outline"&&base.destination)prompt.value="Hãy tạo sườn lịch trình cho "+base.destination+". Ưu tiên ăn uống, tham quan và thời gian nghỉ hợp lý.";
  if(prefill){mode.value="import";prompt.placeholder=placeholders.import;prompt.value=prefill;start.value=base.start;end.value=base.end;}
  for(const el of [start,end,prompt])el.addEventListener("input",invalidate);
  d.querySelectorAll("[data-ai-example]").forEach(b=>b.onclick=()=>{mode.value=b.dataset.aiExample;prompt.placeholder=placeholders[mode.value];if(mode.value==="outline"||mode.value==="detail")prompt.value=(mode.value==="outline"?"Hãy tạo sườn lịch trình ":"Hãy viết lịch trình chi tiết theo giờ ")+(base.destination?"cho "+base.destination+".":"cho chuyến đi này.")+" Sắp xếp thời gian hợp lý, có ăn uống, tham quan và nghỉ ngơi.";else prompt.value="";invalidate();prompt.focus()});
  generate.onclick=async()=>{
   if(running||applying)return;invalidate();
   try{const ctx=requestContext();if(!consent.checked)throw Error("Chọn đồng ý gửi dữ liệu cho Groq trước khi dùng AI.");if(cloud.sync.offline||navigator.onLine===false)throw Error("AI cần Internet. Bạn vẫn có thể nhập JSON đã chuẩn bị.");controller=new AbortController();setRunning(true);status.textContent="Đang gửi yêu cầu, có thể mất khoảng một phút…";
    const result=await requestTravelPlan(ctx.payload,cloud,{signal:controller.signal});if(alive())showPlan(result,ctx)
   }catch(e){if(e.name!=="AbortError")showError(e)}finally{if(alive())setRunning(false);controller=null}
  };
  $('[data-ai-copy]').onclick=async()=>{if(running||applying)return;clearError();try{const ctx=requestContext(),str=copyPrompt(ctx);try{await navigator.clipboard.writeText(str);status.textContent="Đã sao chép prompt. Dán vào AI bạn chọn, rồi nhập JSON kết quả."}catch{const manual=$('.trip-ai-manual');manual.open=true;$('[data-ai-prompt]').hidden=false;$('[name="copied"]').value=str;$('[name="copied"]').select();status.textContent="Sao chép prompt trong ô bên dưới."}}catch(e){showError(e)}};
  $('[data-ai-import]').onclick=()=>{if(running||applying)return;invalidate();try{showPlan(parsePlanJSON($('[name="delivery"]').value),requestContext())}catch(e){showError(e)}};
  apply.onclick=async()=>{
   if(!current||running||applying)return;clearError();
   try{if(!stillCurrent())throw Error("Lịch trình đã đổi. Đóng và mở lại AI.");const selected=[...preview.querySelectorAll('[name="include"]:checked')].map(el=>current.changes[Number(el.value)]);if(!selected.length)return;
    const next=applyProposal(trip(),selected);applying=true;busy=true;onDirty(true);d.querySelectorAll("button,input,select,textarea").forEach(el=>el.disabled=true);
    await saveTrip(next,true);day="all";tab="timeline";d.close();if(connected())render();
   }catch(e){showError(e)}finally{if(applying){applying=false;busy=false;onDirty(false);if(alive()){d.querySelectorAll("button,input,select,textarea").forEach(el=>el.disabled=false);apply.disabled=!current?.changes.length}}}
  };
 }
 function tripEditor(edit=false){
  const t=edit?trip():{start:today(),end:today(),name:"",destination:"",budget:"",notes:""};
  showDialog(edit?"Sửa chuyến đi":"Tạo chuyến đi",field("Tên chuyến đi *",input("name",t.name,'required maxlength="120" placeholder="Ví dụ: Đà Lạt cuối tuần"'))+field("Nơi đến",input("destination",t.destination,'maxlength="240" placeholder="Thành phố, khu vực..."'))+'<div class="fields">'+field("Ngày đi *",dateInput("start",t.start))+field("Ngày về *",dateInput("end",t.end))+'</div>'+field("Ngân sách dự kiến (VNĐ)",numberInput("budget",t.budget))+field("Ghi chú chung",textarea("notes",t.notes)),async fd=>{const data=tripInfo(Object.fromEntries(fd));if(!edit){active=null;tab="timeline";day="all";await saveTrip(tripDefaults(data))}else await saveTrip(validateTripDates(t,data));},edit?async()=>{if(!confirm("Chuyển toàn bộ chuyến đi, lịch trình và chi phí vào thùng rác?"))return false;const old=row();await cloud.tableDelete(HUB,old.id,old.revision);rows=rows.filter(r=>r.id!==old.id);active=null;tab="timeline";toast(cloud.sync.pending?"Đã xóa cục bộ, chờ đồng bộ.":"Đã chuyển vào thùng rác.")}:null);
 }
 function stopEditor(s){
  const t=trip(),base=s||{date:day!=="all"?day:today()<t.start?t.start:today()>t.end?t.end:today(),time:"",category:"food",name:"",address:"",map:"",visited:false,rating:0};
  showDialog(s?"Chi tiết địa điểm":"Thêm hoạt động",field("Tên địa điểm / hoạt động *",input("name",base.name,'required maxlength="150" placeholder="Ví dụ: Quán phở..."'))+'<div class="fields">'+field("Ngày *",dateInput("date",base.date,t.start,t.end))+field("Giờ",input("time",base.time,'type="time"'))+'</div>'+field("Loại hoạt động",select("category",STOP_TYPES,base.category))+field("Địa chỉ chi tiết",input("address",base.address,'maxlength="360" placeholder="Số nhà, đường, phường, tỉnh..."'))+field("Link Google Maps",input("map",base.map,'maxlength="2048" placeholder="Dán liên kết chia sẻ"'))+field("Tọa độ (không bắt buộc)",input("coords",base.coords?base.coords.lat+", "+base.coords.lon:"",'maxlength="60" placeholder="10.12345, 108.12345"'))+'<small class="trip-form-hint">Dán link chia sẻ Maps. Link có tọa độ ghim được nhận diện ngay; link rút gọn được tra cứu trong tab Bản đồ. Đổi link sẽ bỏ tọa độ cũ nếu bạn không nhập tọa độ mới.</small>'+field("Dự kiến chi (VNĐ)",numberInput("estimate",base.estimate))+'<div class="fields">'+field("Đánh giá",select("rating",{"0":"Chưa đánh giá","1":"1 sao","2":"2 sao","3":"3 sao","4":"4 sao","5":"5 sao"},String(base.rating||0)))+'<label class="trip-inline-check"><input type="checkbox" name="visited"'+checked(base.visited)+'> Đã đến / check-in</label></div>'+field("Ghi chú",textarea("notes",base.notes,"Món nên thử, giờ mở cửa, booking...")),async fd=>{const fields=Object.fromEntries(fd);if(s&&s.map!==fields.map&&fields.coords===(s.coords?s.coords.lat+", "+s.coords.lon:""))fields.coords="";const v=checkedStop({...fields,visited:fd.has("visited")},t,s?.id);const updated={...t,stops:[...t.stops.filter(x=>x.id!==v.id),v]};if(day!=="all"&&day!==v.date)day=v.date;await saveTrip(updated)},s?async()=>{if(!confirm("Xóa hoạt động này? Khoản chi đã ghi vẫn được giữ dưới chi phí chung."))return false;await saveTrip({...t,stops:t.stops.filter(x=>x.id!==s.id),expenses:t.expenses.map(e=>e.stopId===s.id?{...e,stopId:null}:e)},true)}:null)
 }
 function expenseEditor(exp,stopId=""){
  const t=trip(),stop=t.stops.find(s=>s.id===stopId),e=exp||{title:stop?stop.name:"",date:stop?.date||today(),category:stop&&Object.hasOwn(EXPENSE_TYPES,stop.category)?stop.category:"food",amount:"",payer:t.members[0].id,stopId:stopId||"",mode:"equal",shares:t.members.map(m=>({memberId:m.id,amount:0}))};
  const splitMembers=t.members.map(m=>{const share=e.shares.find(s=>s.memberId===m.id);return '<div class="trip-split-row"><label><input type="checkbox" name="participant" value="'+h(m.id)+'"'+checked(!!share)+'> '+h(m.name)+'</label><input class="trip-custom-amount" type="number" name="share_'+h(m.id)+'" min="0" step="1" max="1000000000000" inputmode="numeric" value="'+h(share?.amount??0)+'" aria-label="Phần tiền của '+h(m.name)+'"></div>'}).join("");
  const d=showDialog(exp?"Sửa khoản chi":"Ghi khoản chi",field("Nội dung *",input("title",e.title,'required maxlength="160" placeholder="Ví dụ: Bữa tối"'))+'<div class="fields">'+field("Số tiền (VNĐ) *",numberInput("amount",e.amount,true))+field("Ngày trả *",dateInput("date",e.date))+'</div>'+field("Người trả",'<select name="payer">'+t.members.map(m=>opt(m.id,m.name,m.id===e.payer)).join("")+'</select>')+field("Nhóm chi",select("category",EXPENSE_TYPES,e.category))+field("Gắn với hoạt động",'<select name="stopId">'+opt("","Chi phí chung",!e.stopId)+orderedStops(t).map(s=>opt(s.id,fmt(s.date)+" · "+s.name,s.id===e.stopId)).join("")+'</select>')+field("Cách chia",select("mode",{equal:"Chia đều người được chọn",custom:"Nhập số tiền riêng từng người"},e.mode||"equal"))+'<div class="trip-split-box"><div class="trip-section-head"><strong>Ai chịu chi phí?</strong><button type="button" class="link-btn" data-select-all>Tất cả</button></div>'+splitMembers+'<p class="trip-split-preview" aria-live="polite"></p></div>'+field("Ghi chú",textarea("notes",e.notes)),async(fd)=>{const obj=Object.fromEntries(fd),v=checkedExpense({...obj,participants:fd.getAll("participant"),shares:t.members.map(m=>({memberId:m.id,amount:fd.get("share_"+m.id)||0}))},t,exp?.id);await saveTrip({...t,expenses:[...t.expenses.filter(x=>x.id!==v.id),v]})},exp?async()=>{if(!confirm("Xóa khoản chi này và tính lại quyết toán?"))return false;await saveTrip({...t,expenses:t.expenses.filter(x=>x.id!==exp.id)},true)}:null);
  if(!d)return;
  const f=d.querySelector("form"),update=()=>{const custom=f.elements.mode.value==="custom",total=Number(f.elements.amount.value||0);d.querySelectorAll('[name="participant"]').forEach(el=>{el.disabled=custom;el.hidden=custom});d.querySelectorAll(".trip-custom-amount").forEach(el=>{el.hidden=!custom;el.disabled=!custom});d.querySelector("[data-select-all]").hidden=custom;
  const n=[...d.querySelectorAll('[name="participant"]:checked')].length,partsum=[...d.querySelectorAll(".trip-custom-amount")].reduce((sum,x)=>sum+Number(x.value||0),0);
  d.querySelector(".trip-split-preview").textContent=custom?"Đã chia "+money(partsum)+" / "+money(total)+(partsum===total?" · Khớp":" · Còn lệch "+money(Math.abs(total-partsum))):n?"Chia "+n+" người · khoảng "+money(Math.floor(total/n))+"/người":"Chọn người chịu chi phí.";};
  f.addEventListener("input",update);f.addEventListener("change",update);d.querySelector("[data-select-all]").onclick=()=>{d.querySelectorAll('[name="participant"]').forEach(x=>x.checked=true);update()};update()
 }
 function transferEditor(x,suggest){
  const t=trip(),v=x||{from:suggest?.from||t.members[0]?.id,to:suggest?.to||t.members[1]?.id,amount:suggest?.amount||"",date:today()};
  if(t.members.length<2){toast("Thêm ít nhất hai thành viên trước.",true);return}
  const options=id=>t.members.map(m=>opt(m.id,m.name,m.id===id)).join("");
  showDialog(x?"Sửa giao dịch":"Ghi đã chuyển tiền",field("Người chuyển",'<select name="from">'+options(v.from)+'</select>')+field("Người nhận",'<select name="to">'+options(v.to)+'</select>')+'<div class="fields">'+field("Số tiền (VNĐ) *",numberInput("amount",v.amount,true))+field("Ngày chuyển",dateInput("date",v.date))+'</div>'+field("Ghi chú",textarea("notes",v.notes))+'<p class="trip-form-hint">Chỉ ghi khi tiền thực sự đã chuyển. Đây không phải khoản chi mới.</p>',async fd=>{const tx=checkedTransfer(Object.fromEntries(fd),t,x?.id);await saveTrip({...t,transfers:[...t.transfers.filter(y=>y.id!==tx.id),tx]})},x?async()=>{if(!confirm("Xóa ghi nhận chuyển tiền?"))return false;await saveTrip({...t,transfers:t.transfers.filter(y=>y.id!==x.id)},true)}:null)
 }
 function memberEditor(m){
  const t=trip();showDialog(m?"Sửa thành viên":"Thêm thành viên",field("Tên thành viên *",input("name",m?.name||"",'required maxlength="80" placeholder="Tên hoặc biệt danh"')),async fd=>{const id=m?.id||newId(),person={id,name:memberName(fd.get("name"),t.members,m?.id)};await saveTrip({...t,members:m?t.members.map(x=>x.id===id?person:x):[...t.members,person]})},m?async()=>{if(t.members.length===1)throw Error("Chuyến đi phải có ít nhất một thành viên.");if(memberInUse(t,m.id))throw Error("Không thể xóa người đã có khoản chi hoặc chuyển tiền. Sửa giao dịch trước.");if(!confirm("Xóa thành viên?"))return false;await saveTrip({...t,members:t.members.filter(x=>x.id!==m.id)},true)}:null)
 }
 function checkEditor(x){const t=trip();showDialog(x?"Sửa việc":"Thêm việc cần chuẩn bị",field("Nội dung *",input("label",x?.label||"",'required maxlength="160" placeholder="Ví dụ: Đặt khách sạn"')),async fd=>{const label=String(fd.get("label")||"").trim();if(!label||label.length>160)throw Error("Nhập tên việc.");const item={id:x?.id||newId(),label,done:x?.done||false};await saveTrip({...t,checklist:x?t.checklist.map(y=>y.id===x.id?item:y):[...t.checklist,item]})},x?async()=>{if(!confirm("Xóa việc này?"))return false;await saveTrip({...t,checklist:t.checklist.filter(y=>y.id!==x.id)},true)}:null)}
 async function quickSave(data){if(busy)return;busy=true;onDirty(true);try{await saveTrip(data);render()}catch(e){toast(e.message,true)}finally{busy=false;onDirty(false)}}
 async function share(){const text=copySettlement(trip());try{await navigator.clipboard.writeText(text);toast("Đã sao chép bảng quyết toán.")}catch{const d=showDialog("Bảng quyết toán",'<textarea rows="12" readonly>'+h(text)+'</textarea>',async()=>true);if(d)d.querySelector("button[type=submit]").textContent="Đóng"}}
 function exportCSV(){const blob=new Blob([travelCSV(trip())],{type:"text/csv;charset=utf-8"}),filename="SoDuLich-"+trip().start+".csv";if(nativeSaveBlob(blob,filename))return;const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000)}
 root.addEventListener("click",async e=>{
  const b=e.target.closest("[data-trip-action]");if(!b||busy||!connected())return;const a=b.dataset.tripAction,id=b.dataset.id,t=trip();
  try{if(a==="reload")return await load();if(a==="new")return tripEditor();if(a==="open"){active=id;tab="timeline";day="all";remember();render();window.scrollTo({top:0,behavior:"instant"});return}if(a==="back"){active=null;render();window.scrollTo({top:0,behavior:"instant"});return}if(!t)return;
   if(a==="tab"){tab=id;remember();render();return}
   if(a==="google-pick"){if(modal?.open)return;modal=openGooglePicker(root,{trip:t,initialDay:id||day,onClose:d=>{if(modal===d)modal=null}});return}
   if(a==="route-day"){day=id;tab="map";remember();render();return}
   if(a==="expand-stop"){const extra=b.closest(".trip-compact-stop")?.querySelector(".trip-compact-extra");if(extra){extra.hidden=!extra.hidden;b.setAttribute("aria-expanded",String(!extra.hidden))}return}
   if(a==="calendar")return onCalendar(t);
   if(a==="edit-trip")return tripEditor(true);
   if(a==="ai-plan")return aiEditor();
   if(a==="smart-import")return importEditor();
   if(a==="new-stop")return stopEditor(null);
   if(a==="edit-stop")return stopEditor(t.stops.find(s=>s.id===id));
   if(a==="visit")return quickSave({...t,stops:t.stops.map(s=>s.id===id?{...s,visited:!s.visited}:s)});
   if(a==="new-expense")return expenseEditor(null,id||"");
   if(a==="edit-expense")return expenseEditor(t.expenses.find(x=>x.id===id));
   if(a==="new-transfer")return transferEditor(null);
   if(a==="edit-transfer")return transferEditor(t.transfers.find(x=>x.id===id));
   if(a==="suggest-transfer")return transferEditor(null,settlements(expenseSummary(t).member)[Number(id)]);
   if(a==="new-member")return memberEditor(null);
   if(a==="edit-member")return memberEditor(t.members.find(m=>m.id===id));
   if(a==="new-check")return checkEditor(null);
   if(a==="edit-check")return checkEditor(t.checklist.find(x=>x.id===id));
   if(a==="toggle-check")return quickSave({...t,checklist:t.checklist.map(x=>x.id===id?{...x,done:!x.done}:x)});
   if(a==="copy")return share();
   if(a==="export")return exportCSV()
  }catch(err){toast(err.message,true)}
 });
 root.addEventListener("change",e=>{if(e.target.id==="tripFilter"){filter=e.target.value;listPage()}else if(e.target.id==="tripDay"){day=e.target.value;remember();renderTab()}else if(e.target.id==="tripRouteMode"){routeMode=e.target.value;renderTab()}});
 root.addEventListener("input",e=>{if(e.target.id==="tripSearch"){q=e.target.value;const list=rows.filter(r=>(filter==="all"||tripStatus(r.data,today())===filter)&&(!q||(r.data.name+" "+r.data.destination+" "+r.data.stops.map(s=>s.name+" "+s.address).join(" ")).toLocaleLowerCase("vi").includes(q.toLocaleLowerCase("vi")))).sort((a,b)=>b.data.start.localeCompare(a.data.start));root.querySelector("#tripCards").innerHTML=listCards(list)}});
 load();
 return ()=>{cleanupRoute();cleanupRoute=()=>{}};
}
