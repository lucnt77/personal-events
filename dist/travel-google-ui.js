import {escapeHTML as h} from "./core.js";
import {orderedStops} from "./travel-core.js";
import {GOOGLE_MODES,googlePoint,googlePlan} from "./travel-google-core.js";
import {nativeWidget} from "./widget-bridge.js";
const fmt=d=>d.split("-").reverse().join("/");
const link=(href,label,cls="primary")=>'<a class="'+cls+'" href="'+h(href)+'" target="'+(nativeWidget()?"_self":"_blank")+'" rel="noopener noreferrer">'+h(label)+' ↗</a>';
export function openGooglePicker(root,{trip,initialDay="all",onClose=()=>{}}){
 const list=orderedStops(trip),dates=[...new Set(list.map(s=>s.date))];
 let day=dates.includes(initialDay)?initialDay:"all",mode="driving";
 const ids=new Set(day==="all"?[]:list.filter(s=>s.date===day).map(s=>s.id));
 const d=document.createElement("dialog");d.className="trip-dialog trip-google-dialog";d.setAttribute("aria-labelledby","tripGoogleTitle");
 d.innerHTML='<div class="modal-head"><div><h2 id="tripGoogleTitle">Mở trên Google Maps</h2><small>Chọn các điểm muốn xem theo thứ tự lịch trình.</small></div><button class="icon-btn" type="button" data-g-close aria-label="Đóng">×</button></div><div class="trip-google-filters"><label>Ngày<select data-g-day><option value="all">Tất cả ngày</option>'+dates.map(x=>'<option value="'+h(x)+'">'+fmt(x)+'</option>').join("")+'</select></label><label>Phương tiện<select data-g-mode>'+Object.entries(GOOGLE_MODES).map(([k,v])=>'<option value="'+h(k)+'">'+h(v)+'</option>').join("")+'</select></label></div><div class="trip-google-select"><strong data-g-count aria-live="polite">0 điểm</strong><div><button type="button" class="secondary" data-g-all>Chọn tất cả</button><button type="button" class="secondary" data-g-clear>Bỏ tất cả</button></div></div><div class="trip-google-list" data-g-list></div><div class="trip-google-result" data-g-result></div>';
 const $=s=>d.querySelector(s),visible=()=>list.filter(s=>day==="all"||s.date===day);
 function renderList(){
  let prev="";$("[data-g-list]").innerHTML=visible().map(s=>{const p=googlePoint(s,trip.destination),heading=prev!==s.date?'<div class="trip-google-day">'+fmt(s.date)+'</div>':"";prev=s.date;
   return heading+'<label class="trip-google-row"><input type="checkbox" data-g-id="'+h(s.id)+'"'+(ids.has(s.id)?" checked":"")+'><span class="trip-google-time">'+h(s.time||"—")+'</span><span class="trip-google-name"><strong>'+h(s.name)+'</strong><small>'+h(s.address||p.source)+'</small></span><span class="trip-google-source '+(p.exact?"exact":"")+'">'+h(p.exact?"Vị trí":"Tìm tên")+'</span></label>'
  }).join("")||'<p class="trip-note">Chưa có địa điểm.</p>';
 }
 function update(){
  const plan=googlePlan(trip,ids,mode),n=plan.points.length;let count=n+" điểm đã chọn";if(day!=="all")count+=" · "+visible().filter(s=>ids.has(s.id)).length+" trong ngày";$("[data-g-count]").textContent=count;
  let html="";
  if(!n)html='<p class="trip-note">Chọn ít nhất một địa điểm để mở Maps.</p><button type="button" class="primary" disabled>Mở Google Maps</button>';
  else{
   const uncertain=plan.points.filter(p=>!p.exact).length;
   if(n>1&&uncertain)html+='<p class="trip-google-warning">'+uncertain+' điểm sẽ tìm theo tên/địa chỉ. Kiểm tra đúng vị trí trên Maps.</p>';
   if(n===1)html+=plan.combined?link(plan.combined,"Mở địa điểm trên Google Maps"):'<p class="trip-google-warning">Liên kết quá dài. Hãy rút gọn tên hoặc địa chỉ.</p>';
   else {
    if(plan.combined)html+=link(plan.combined,n<=5?"Mở tuyến Google Maps":"Mở cả "+n+" điểm trên Maps");
    if(n>5||plan.legs.length>1||!plan.combined){
     html+='<p class="trip-note">Mở từng chặng để tránh bỏ điểm trên trình duyệt điện thoại (tối đa 5 điểm/chặng).</p><div class="trip-google-legs">'+plan.legs.map((l,i)=>'<div><span><strong>Chặng '+(i+1)+' · Điểm '+(l.from+1)+'–'+(l.to+1)+'</strong><small>'+h(plan.points[l.from].name)+' → '+h(plan.points[l.to].name)+'</small></span>'+(l.url?link(l.url,"Mở","secondary"):'<small>Link quá dài; hãy sửa địa chỉ.</small>')+'</div>').join("")+'</div>';
    }
    if(plan.shortlist)html+=link(plan.shortlist,"Xem danh sách ghim địa điểm","secondary");
   }
   if(n>1)html+='<details class="trip-google-order"><summary>Thứ tự '+n+' điểm đã chọn</summary><ol>'+plan.points.map(p=>'<li>'+h(p.name)+' <small>'+h(fmt(p.date)+" "+(p.time||""))+'</small></li>').join("")+'</ol></details>';
  }
  $("[data-g-result]").innerHTML=html;
 }
 $("[data-g-day]").value=day;
 d.addEventListener("change",e=>{const target=e.target;if(target.matches("[data-g-day]")){day=target.value;renderList()}else if(target.matches("[data-g-mode]"))mode=target.value;else if(target.matches("[data-g-id]")){if(target.checked)ids.add(target.dataset.gId);else ids.delete(target.dataset.gId)}else return;update()});
 d.addEventListener("click",e=>{if(e.target.closest("[data-g-close]"))d.close();else if(e.target.closest("[data-g-all]")){for(const s of visible())ids.add(s.id);renderList();update()}else if(e.target.closest("[data-g-clear]")){ids.clear();renderList();update()}});
 d.addEventListener("close",()=>{onClose(d);d.remove()},{once:true});
 root.append(d);renderList();update();d.showModal();return d;
}
