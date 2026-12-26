import {escapeHTML as h,dayDiff} from "./core.js";
import {HUB} from "./hub-v4.js";
import {transient} from "./sync-v4.js";
import {nativeSaveBlob} from "./widget-bridge.js";
import {STOP_TYPES,EXPENSE_TYPES,TRIP_LIMITS,money,newId,tripInfo,tripDefaults,tripStatus,checkSize,memberName,memberInUse,checkedStop,orderedStops,visitedPlaces,checkedExpense,expenseSummary,settlements,checkedTransfer,stopMapURL,routeLinks,copySettlement,travelCSV,validateTripDates} from "./travel-core.js";
import {mountTravelMap} from "./travel-map.js";

const statusNames={planned:"Sắp đi",active:"Đang đi",finished:"Đã kết thúc"};
const icons={food:"🍜",sight:"📍",stay:"🏨",transport:"🚗",shopping:"🛍",activity:"🎟",other:"•"};
const tabs={timeline:"Lịch trình",map:"Bản đồ",money:"Chi tiêu",settlement:"Quyết toán",prepare:"Chuẩn bị"};
const fmt=d=>d?d.split("-").reverse().join("/"):"";
const recent=new Map();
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

export function mountTravel(root,{cloud,today,toast,onDirty=()=>{},onCalendar=()=>{}}){
 const owner=cloud?.user?.id,scope=cloud?.config?.url+":"+owner;
 const remembered=recent.get(scope)||{};
 let rows=[],active=remembered.active||null,tab=remembered.tab||"timeline",filter="all",q="",day="all",routeMode="driving",busy=false,modal=null;
 const connected=()=>root.isConnected&&cloud?.user?.id===owner;
 const row=()=>rows.find(r=>r.id===active),trip=()=>row()?.data;
 const name=id=>trip()?.members.find(m=>m.id===id)?.name||"Không rõ";
 const remember=()=>recent.set(scope,{active,tab});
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
  root.innerHTML='<div class="trip-detail-head"><div class="trip-back-row">'+action("‹ Tất cả chuyến đi","back")+'<span class="trip-status '+status+'">'+statusNames[status]+'</span></div><div class="trip-head heading"><div><h1>'+h(t.name)+'</h1><p>'+h(t.destination||"Chuyến du lịch")+' · '+fmt(t.start)+' – '+fmt(t.end)+' · '+t.members.length+' người</p></div><div class="trip-actions">'+action("Thêm vào lịch","calendar")+action("Sửa chuyến","edit-trip")+action("Xuất CSV","export")+'</div></div></div>'+infoBanner()+'<div class="trip-stats">'+moneyStat("Đã chi",money(s.total))+moneyStat("Ngân sách",t.budget==null?"Chưa đặt":money(t.budget),s.remaining==null?"":s.remaining<0?"Vượt "+money(-s.remaining):"Còn "+money(s.remaining))+moneyStat("Đã ghé",t.stops.filter(x=>x.visited).length+" / "+t.stops.length,"Điểm dừng")+'</div><nav class="trip-tabs" aria-label="Nội dung chuyến đi">'+Object.entries(tabs).map(([id,label])=>'<button type="button" data-trip-action="tab" data-id="'+id+'" class="'+(tab===id?"active":"")+'" aria-pressed="'+(tab===id)+'">'+label+'</button>').join("")+'</nav><div id="tripTabContent"></div>';
  renderTab();
 }
 function renderTab(){const node=root.querySelector("#tripTabContent");if(!node||!trip())return;const t=trip();if(tab==="timeline")node.innerHTML=timeline(t);else if(tab==="map"){node.innerHTML=mapTab(t);mountTravelMap(node.querySelector("#tripMap"),shownStops(t))}else if(tab==="money")node.innerHTML=expenseTab(t);else if(tab==="settlement")node.innerHTML=settlementTab(t);else node.innerHTML=prepareTab(t)}
 const shownStops=t=>orderedStops(t).filter(s=>day==="all"||s.date===day);
 function daySelect(t){const days=[...new Set(t.stops.map(s=>s.date))].sort();return '<select id="tripDay" aria-label="Chọn ngày">'+opt("all","Tất cả ngày",day==="all")+days.map(d=>opt(d,"Ngày "+(dayDiff(d,t.start)+1)+" · "+fmt(d),day===d)).join("")+'</select>'}
 function timeline(t){
 const list=shownStops(t),days=[...new Set(list.map(s=>s.date))];
 return '<div class="trip-section-head"><div><h2>Lịch trình từng ngày</h2><p>'+t.stops.length+' hoạt động · '+t.stops.filter(s=>s.visited).length+' đã check-in</p></div><div class="trip-actions">'+daySelect(t)+action("＋ Hoạt động","new-stop","","primary")+'</div></div>'+(days.length?days.map(d=>{const entries=list.filter(s=>s.date===d);return '<section class="trip-day"><div class="trip-day-heading"><div><span>Ngày '+(dayDiff(d,t.start)+1)+'</span><strong>'+fmt(d)+'</strong></div><small>'+entries.filter(s=>s.visited).length+'/'+entries.length+' đã ghé</small></div><div class="trip-timeline">'+entries.map(s=>stopCard(s,t)).join("")+'</div></section>'}).join(""):empty("Chưa có hoạt động","Thêm quán ăn, khách sạn, vé tham quan, địa điểm check-in hoặc lịch di chuyển."));
 }
 function stopCard(s,t){
  const es=t.expenses.filter(e=>e.stopId===s.id),total=es.reduce((n,e)=>n+e.amount,0);
  return '<article class="trip-stop"><div class="trip-stop-time">'+h(s.time||"—")+'<span class="trip-stop-dot">'+(icons[s.category]||"•")+'</span></div><div class="panel trip-stop-body"><div class="trip-stop-head"><div><small>'+h(STOP_TYPES[s.category]||"Khác")+'</small><h3>'+h(s.name)+'</h3></div><button type="button" class="trip-checkin '+(s.visited?"checked":"")+'" data-trip-action="visit" data-id="'+h(s.id)+'" aria-pressed="'+s.visited+'">'+(s.visited?"✓ Đã đến":"Check-in")+'</button></div>'+(s.address?'<p class="trip-address">'+h(s.address)+'</p>':"")+(s.notes?'<p class="trip-note">'+h(s.notes)+'</p>':"")+(s.rating?'<p class="trip-rating">'+("★".repeat(s.rating))+("☆".repeat(5-s.rating))+'</p>':"")+'<div class="trip-stop-cost"><div><small>Đã chi tại đây</small><strong>'+money(total)+'</strong></div>'+(s.estimate!=null?'<small>Dự kiến '+money(s.estimate)+'</small>':"")+'</div>'+(es.length?'<div class="trip-mini-expenses">'+es.map(e=>'<button type="button" data-trip-action="edit-expense" data-id="'+h(e.id)+'"><span>'+h(e.title)+' · '+h(name(e.payer))+' trả</span><strong>'+money(e.amount)+'</strong></button>').join("")+'</div>':"")+'<div class="trip-actions">'+mapAnchor(s)+action("＋ Ghi chi","new-expense",s.id)+action("Chi tiết / sửa","edit-stop",s.id)+'</div></div></article>'
 }
 function mapTab(t){
  const list=shownStops(t),route=routeLinks(list,routeMode),missing=list.filter(s=>!s.coords&&!s.address).length;
  return '<div class="trip-section-head"><div><h2>Bản đồ chuyến đi</h2><p>'+list.filter(s=>s.coords).length+' địa điểm có tọa độ · '+list.length+' điểm dừng</p></div>'+daySelect(t)+'</div><section class="panel trip-map-panel" id="tripMap"></section><section class="panel trip-section"><div class="trip-section-head"><div><h2>Chỉ đường theo thứ tự</h2><p>Địa chỉ hoặc tọa độ đã nhập được mở trên Google Maps. Không tự đổi thứ tự.</p></div><select id="tripRouteMode" aria-label="Phương tiện">'+Object.entries({driving:"Ô tô",walking:"Đi bộ",bicycling:"Xe đạp",transit:"Công cộng"}).map(([k,v])=>opt(k,v,k===routeMode)).join("")+'</select></div>'+(missing?'<p class="trip-warning">'+missing+' điểm chưa có địa chỉ/tọa độ: bổ sung để đưa vào tuyến chỉ đường.</p>':"")+(route.length?'<div class="trip-route-links">'+route.map((r,i)=>'<div><span><strong>Chặng '+(i+1)+'</strong><small>'+h(r.from)+' – '+h(r.to)+' · '+r.count+' điểm</small></span>'+(r.url?'<a class="primary" href="'+h(r.url)+'" target="_blank" rel="noopener noreferrer">Chỉ đường</a>':'<small>Địa chỉ quá dài</small>')+'</div>').join("")+'</div>':empty("Chưa đủ 2 địa điểm","Thêm địa chỉ hoặc tọa độ cho ít nhất 2 điểm trong cùng lịch trình."))+'</section><section class="panel trip-section"><h2>Địa điểm đã lưu</h2>'+ (list.length?list.map((s,i)=>'<div class="trip-place-row"><div class="trip-place-number">'+(i+1)+'</div><div><strong>'+h(s.name)+'</strong><small>'+h(s.address||"Chưa nhập địa chỉ")+' · '+(s.visited?"Đã đến":"Chưa đến")+'</small></div>'+mapAnchor(s)+'</div>').join(""):empty("Chưa có địa điểm"))+'</section>'
 }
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
 function render(){if(!connected())return;remember();if(active)detailPage();else listPage()}
 async function load(){
  if(busy||!connected())return;busy=true;root.innerHTML='<div class="panel empty">Đang tải Sổ du lịch…</div>';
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
 function tripEditor(edit=false){
  const t=edit?trip():{start:today(),end:today(),name:"",destination:"",budget:"",notes:""};
  showDialog(edit?"Sửa chuyến đi":"Tạo chuyến đi",field("Tên chuyến đi *",input("name",t.name,'required maxlength="120" placeholder="Ví dụ: Đà Lạt cuối tuần"'))+field("Nơi đến",input("destination",t.destination,'maxlength="240" placeholder="Thành phố, khu vực..."'))+'<div class="fields">'+field("Ngày đi *",dateInput("start",t.start))+field("Ngày về *",dateInput("end",t.end))+'</div>'+field("Ngân sách dự kiến (VNĐ)",numberInput("budget",t.budget))+field("Ghi chú chung",textarea("notes",t.notes)),async fd=>{const data=tripInfo(Object.fromEntries(fd));if(!edit){active=null;tab="timeline";day="all";await saveTrip(tripDefaults(data))}else await saveTrip(validateTripDates(t,data));},edit?async()=>{if(!confirm("Chuyển toàn bộ chuyến đi, lịch trình và chi phí vào thùng rác?"))return false;const old=row();await cloud.tableDelete(HUB,old.id,old.revision);rows=rows.filter(r=>r.id!==old.id);active=null;tab="timeline";toast(cloud.sync.pending?"Đã xóa cục bộ, chờ đồng bộ.":"Đã chuyển vào thùng rác.")}:null);
 }
 function stopEditor(s){
  const t=trip(),base=s||{date:day!=="all"?day:today()<t.start?t.start:today()>t.end?t.end:today(),time:"",category:"food",name:"",address:"",map:"",visited:false,rating:0};
  showDialog(s?"Chi tiết địa điểm":"Thêm hoạt động",field("Tên địa điểm / hoạt động *",input("name",base.name,'required maxlength="150" placeholder="Ví dụ: Quán phở..."'))+'<div class="fields">'+field("Ngày *",dateInput("date",base.date,t.start,t.end))+field("Giờ",input("time",base.time,'type="time"'))+'</div>'+field("Loại hoạt động",select("category",STOP_TYPES,base.category))+field("Địa chỉ chi tiết",input("address",base.address,'maxlength="360" placeholder="Số nhà, đường, phường, tỉnh..."'))+field("Link Google Maps",input("map",base.map,'maxlength="2048" placeholder="Dán liên kết chia sẻ"'))+field("Tọa độ (không bắt buộc)",input("coords",base.coords?base.coords.lat+", "+base.coords.lon:"",'maxlength="60" placeholder="10.12345, 108.12345"'))+'<small class="trip-form-hint">Tọa độ để hiện ghim chính xác. Link dài có tọa độ địa điểm có thể được nhận diện; link rút gọn vẫn mở trực tiếp Maps.</small>'+field("Dự kiến chi (VNĐ)",numberInput("estimate",base.estimate))+'<div class="fields">'+field("Đánh giá",select("rating",{"0":"Chưa đánh giá","1":"1 sao","2":"2 sao","3":"3 sao","4":"4 sao","5":"5 sao"},String(base.rating||0)))+'<label class="trip-inline-check"><input type="checkbox" name="visited"'+checked(base.visited)+'> Đã đến / check-in</label></div>'+field("Ghi chú",textarea("notes",base.notes,"Món nên thử, giờ mở cửa, booking...")),async fd=>{const v=checkedStop({...Object.fromEntries(fd),visited:fd.has("visited")},t,s?.id);const updated={...t,stops:[...t.stops.filter(x=>x.id!==v.id),v]};if(day!=="all"&&day!==v.date)day=v.date;await saveTrip(updated)},s?async()=>{if(!confirm("Xóa hoạt động này? Khoản chi đã ghi vẫn được giữ dưới chi phí chung."))return false;await saveTrip({...t,stops:t.stops.filter(x=>x.id!==s.id),expenses:t.expenses.map(e=>e.stopId===s.id?{...e,stopId:null}:e)},true)}:null)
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
   if(a==="calendar")return onCalendar(t);
   if(a==="edit-trip")return tripEditor(true);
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
 root.addEventListener("change",e=>{if(e.target.id==="tripFilter"){filter=e.target.value;listPage()}else if(e.target.id==="tripDay"){day=e.target.value;renderTab()}else if(e.target.id==="tripRouteMode"){routeMode=e.target.value;renderTab()}});
 root.addEventListener("input",e=>{if(e.target.id==="tripSearch"){q=e.target.value;const list=rows.filter(r=>(filter==="all"||tripStatus(r.data,today())===filter)&&(!q||(r.data.name+" "+r.data.destination+" "+r.data.stops.map(s=>s.name+" "+s.address).join(" ")).toLocaleLowerCase("vi").includes(q.toLocaleLowerCase("vi")))).sort((a,b)=>b.data.start.localeCompare(a.data.start));root.querySelector("#tripCards").innerHTML=listCards(list)}});
 load();
}
