import {escapeHTML as h} from "./core.js";
import {parseCoords,stopMapURL,routeLinks} from "./travel-core.js";
import {ROUTE_LIMIT,ROUTE_MODES,coordinateOK,knownLocation,lookupParams,scheduleLegs,clock,durationText,kmText,suggestOrder,detourWarnings,lockedStop,orderPlan} from "./travel-route-core.js";
import {routeRequest} from "./travel-route-api.js";
import {mountTravelMap} from "./travel-map.js";
const options=Object.entries(ROUTE_MODES);
export const makeRouteState=stops=>({locations:stops.map(s=>{const k=knownLocation(s);return {choice:k?.coords||null,source:k?.source||"",candidates:[],query:"",searched:false,error:""}}),route:null,matrix:null,matrixError:"",consent:false,status:"",error:"",busy:false,tiles:false});
const points=state=>state.locations.map(l=>[l.choice.lon,l.choice.lat]);
const coordsOf=a=>Array.isArray(a)&&a.length===2?{lat:a[1],lon:a[0]}:null;
const empty=v=>v==null?"":String(v);
export function routeLegMarkup(leg){
 if(!leg)return "";
 const warn=leg.conflict||leg.tooEarly;
 return '<div class="trip-leg-compact '+(warn?"conflict":"")+'"><span class="trip-leg-icon" aria-hidden="true">↳</span><strong>'+h(kmText(leg.meters))+' · '+h(durationText(leg.seconds))+'</strong>'+(leg.departure!==null?'<span>Xuất phát '+h(clock(leg.departure))+'</span>':'<span>Chưa đặt giờ đến</span>')+(warn?'<span class="trip-leg-alert">⚠ '+(leg.tooEarly?"Cần đi hôm trước":"Không đủ thời gian")+'</span>':'')+'</div>'
}
export function mountRoutePlanner(root,{trip,date,stops,mode,buffer,state,cloud,onEdit,onSaveCoords,onApplyOrder,onBuffer,onMode,onUpdated,request=routeRequest}){
 let controller=null,dead=false,cleanupMap=()=>{};
 const alive=()=>!dead&&root.isConnected;
 const resolved=()=>state.locations.every(l=>coordinateOK(l.choice));
 const hasRoute=()=>state.route&&state.route.legs.length===stops.length-1;
 const routesForDisplay=()=>stops.map((s,i)=>({...s,coords:state.locations[i]?.choice,routeIndex:i+1}));
 const fixed=()=>stops.flatMap((s,i)=>lockedStop(s,trip)?[i]:[]);
 const suggestion=()=>state.matrix?suggestOrder(state.matrix,fixed()):null;
 function updateMap(){
  cleanupMap();const map=root.querySelector("[data-route-map]");if(!map)return;
  cleanupMap=mountTravelMap(map,routesForDisplay(),{geometry:hasRoute()?state.route.geometry:[],loadTiles:state.tiles||hasRoute(),onTiles:()=>state.tiles=true})||(()=>{});
 }
 function draw(){
  if(!alive())return;
  const locations=state.locations,n=locations.filter(l=>coordinateOK(l.choice)).length,has=hasRoute(),legs=has?scheduleLegs(stops,state.route.legs,buffer):[],proposal=suggestion(),detours=state.matrix?detourWarnings(state.matrix):[],plan=proposal?orderPlan(trip,stops,proposal.order):null,changed=locations.some((l,i)=>coordinateOK(l.choice)&&JSON.stringify(l.choice)!==JSON.stringify(stops[i].coords));
  const total=has?state.route.legs.reduce((s,l)=>({meters:s.meters+l.meters,seconds:s.seconds+l.seconds}),{meters:0,seconds:0}):null;
  const distance=total?'<div class="trip-route-summary"><div><small>Tổng quãng đường</small><strong>'+h(kmText(total.meters))+'</strong></div><div><small>Thời gian chạy</small><strong>'+h(durationText(total.seconds))+'</strong></div><div><small>Cảnh báo lịch</small><strong class="'+(legs.some(l=>l.conflict||l.tooEarly)?"warning-text":"")+'">'+legs.filter(l=>l.conflict||l.tooEarly).length+'</strong></div></div>':"";
  root.innerHTML='<section class="panel trip-route-config"><div class="trip-route-config-row"><label>Phương tiện<select data-route-mode '+(state.busy?"disabled":"")+'>'+options.map(([k,v])=>'<option value="'+k+'"'+(k===mode?" selected":"")+'>'+h(v)+'</option>').join("")+'</select></label><label title="Cộng thêm vào mỗi chặng">Dự phòng<select data-route-buffer '+(state.busy?"disabled":"")+'>'+[0,5,10,15,20,30,45,60].map(v=>'<option value="'+v+'"'+(v===buffer?" selected":"")+'>'+v+' phút</option>').join("")+'</select></label><div class="trip-route-config-actions"><button type="button" class="primary" data-route-run '+(state.busy||stops.length<2||stops.length>ROUTE_LIMIT?"disabled":"")+'>'+(state.busy?"Đang tính…":has?"Tính lại tuyến":n===stops.length?"Tính tuyến đường":"Tìm vị trí & tính tuyến")+'</button>'+(state.busy?'<button type="button" class="secondary" data-route-cancel>Hủy</button>':'')+'</div></div><label class="trip-route-consent"><input type="checkbox" data-route-consent '+(state.consent?"checked":"")+(state.busy?" disabled":"")+'> Tôi đồng ý gửi tên/địa chỉ các điểm công cộng, link Google Maps rút gọn và tọa độ qua Supabase tới dịch vụ Google/HeiGIT để tìm tuyến. Không dùng địa chỉ nhà riêng hoặc GPS cá nhân.</label><div class="trip-route-info"><span>Ước tính theo mạng đường, không có giao thông trực tiếp; xe máy dùng tuyến ô tô tham khảo.</span> <a href="HUONG-DAN-BAN-DO-v4.4.txt" target="_blank" rel="noopener">Thiết lập API</a></div><div class="trip-route-state" role="status">'+h(state.status||"")+'</div>'+(state.error?'<div class="error-banner" role="alert">'+h(state.error)+'</div>':"")+(stops.length<2?'<p class="trip-form-hint">Cần ít nhất 2 hoạt động trong ngày để tính chặng.</p>':stops.length>ROUTE_LIMIT?'<p class="trip-warning">Tối đa '+ROUTE_LIMIT+' điểm/ngày để tính online. Bạn vẫn có thể mở Maps từng chặng.</p>':'')+'</section>'+distance+'<div class="panel trip-map-panel" data-route-map></div><section class="panel trip-route-points"><div class="trip-route-points-head"><h3>Thứ tự di chuyển</h3><span>'+n+'/'+stops.length+' có vị trí</span></div>'+(!stops.length?'<p>Chưa có hoạt động ngày này.</p>':stops.map((s,i)=>{
    const l=locations[i],leg=i?legs[i-1]:null,chosen=coordinateOK(l.choice),candidateList=l.candidates?.length;
    const source=chosen?h(l.source||"Đã chọn"):l.error?h(l.error):l.searched?"Chưa có vị trí phù hợp":"Chưa xác định vị trí";
    const manual='<details class="trip-route-manual"><summary>'+ (candidateList&&!chosen?"Chọn kết quả hoặc nhập tọa độ":"Đổi tọa độ / tìm lại")+'</summary>'+(candidateList?'<label>Kết quả tìm kiếm<select data-route-candidate="'+i+'" '+(state.busy?"disabled":"")+'><option value="">Chọn địa điểm đúng…</option>'+l.candidates.map((c,j)=>'<option value="'+j+'">'+h(c.label)+'</option>').join("")+'</select></label>':'')+'<div class="trip-route-manual-row"><input aria-label="Tọa độ '+h(s.name)+'" data-route-coord="'+i+'" placeholder="11.94, 108.45" value="'+h(chosen?l.choice.lat+", "+l.choice.lon:"")+'" '+(state.busy?"disabled":"")+'><button class="secondary" type="button" data-route-manual="'+i+'" '+(state.busy?"disabled":"")+'>Dùng</button></div><div class="trip-route-manual-row"><input data-route-query="'+i+'" aria-label="Tìm vị trí '+h(s.name)+'" placeholder="Tên địa điểm, tỉnh" value="'+h(l.query||lookupParams(s,trip.destination).query)+'" '+(state.busy?"disabled":"")+'><button class="secondary" data-route-search="'+i+'" type="button" '+(state.busy?"disabled":"")+'>Tìm</button></div></details>';
    return (leg?routeLegMarkup(leg):"")+'<article class="trip-route-point"><div class="trip-point-number">'+(i+1)+'</div><div class="trip-route-point-main"><div class="trip-route-point-name"><strong>'+h(s.time||"—")+' · '+h(s.name)+'</strong><span class="'+(chosen?"trip-route-ok":"trip-route-missing")+'">'+(chosen?"✓":"?")+'</span></div><small>'+source+'</small>'+(!chosen||candidateList?'<div class="trip-route-manual-needed">'+manual+'</div>':manual)+'</div><div class="trip-route-point-actions"><a href="'+h(stopMapURL(chosen?{...s,coords:l.choice}:s))+'" target="_blank" rel="noopener noreferrer" title="Mở Google Maps">Maps</a><button type="button" data-route-edit="'+i+'" class="secondary" '+(state.busy?"disabled":"")+'>Sửa</button></div></article>'
   }).join(""))+(changed?'<button class="secondary trip-save-coords" data-route-save '+(state.busy?"disabled":"")+'>Lưu tọa độ đã chọn vào chuyến đi</button>':'')+'</section>'+(has?'<section class="panel trip-route-opt"><div class="trip-route-points-head"><h3>Kiểm tra đi vòng / ngược đường</h3>'+(stops.length>=3?'<button type="button" class="secondary" data-route-opt '+(state.busy?"disabled":"")+'>'+(state.matrix?"Kiểm tra lại":"So sánh tuyến")+'</button>':'')+'</div>'+(stops.length<3?'<p>Cần ít nhất 3 điểm để kiểm tra đi vòng.</p>':state.matrixError?'<p class="trip-warning">'+h(state.matrixError)+'</p>':proposal?'<div class="trip-route-saving"><strong>Có thể tiết kiệm khoảng '+h(durationText(proposal.savings))+'</strong><small>Ước tính ma trận: '+h(durationText(proposal.original))+' → '+h(durationText(proposal.optimized))+' · Giữ điểm đầu/cuối và các mục đã check-in/chi phí.</small></div><div class="trip-order-seq">'+proposal.order.map((i,k)=>'<div><span class="trip-point-number">'+(k+1)+'</span><span>'+h(stops[i].name)+'</span>'+(plan?'<small>'+h(stops[k].time)+'</small>':'')+'</div>').join("")+'</div><p class="trip-form-hint">Gợi ý đổi thứ tự, không đảm bảo tối ưu tuyệt đối. Kiểm tra giờ mở cửa, đặt chỗ trước khi đổi giờ.</p>'+(plan?'<button type="button" class="primary" data-route-apply '+(state.busy?"disabled":"")+'>Áp dụng thứ tự & giờ mới</button>':'<p class="trip-form-hint">Chỉnh giờ từng hoạt động để áp dụng; cần mọi giờ khác nhau và không sửa mục đã khóa.</p>'):state.matrix?'<p>'+(stops.length<4?'Cần ít nhất 4 điểm để đổi thứ tự mà vẫn giữ điểm đầu/cuối.':'Chưa tìm được thứ tự tiết kiệm từ 5 phút và 10% với các điểm cố định.')+'</p>':'<p>Tính ma trận thời gian thực tế để phát hiện đi vòng. Không tự đổi lịch của bạn.</p>')+(detours.length?'<div class="trip-detours"><strong>Điểm có thể nằm ngoài tuyến giữa hai điểm bên cạnh</strong>'+detours.map(d=>'<p>⚠ '+h(stops[d.index].name)+' · vòng thêm khoảng '+h(durationText(d.extra))+' so với đi thẳng '+h(stops[d.index-1].name)+' → '+h(stops[d.index+1].name)+'</p>').join("")+'<small>Đây là cảnh báo tham khảo; có thể là điểm ghé có chủ đích.</small></div>':'')+'</section>':'')+'<details class="panel trip-route-links-compact"><summary>Mở tuyến trong Google Maps</summary>'+stops.slice(1).flatMap((s,i)=>routeLinks([routesForDisplay()[i],routesForDisplay()[i+1]].map(x=>({...x,address:x.address||x.name})),mode)).map(r=>'<div class="trip-route-link-row"><span>'+h(r.from)+' → '+h(r.to)+'</span>'+(r.url?'<a href="'+h(r.url)+'" target="_blank" rel="noopener noreferrer">Chỉ đường</a>':'')+'</div>').join("")+'<p class="trip-form-hint">Chỉ dùng khi kiểm tra vị trí; Google Maps có thể tính khác HeiGIT.</p></details><p class="trip-route-attribution"><a href="https://openrouteservice.org/" target="_blank" rel="noopener">© openrouteservice by HeiGIT</a> | <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a> (kết quả tuyến)</p>';
  const $=s=>root.querySelector(s);
  $("[data-route-mode]").onchange=e=>onMode(e.target.value);
  $("[data-route-buffer]").onchange=e=>onBuffer(Number(e.target.value));
  $("[data-route-consent]").onchange=e=>state.consent=e.target.checked;
  $("[data-route-run]").onclick=()=>run();
  if($("[data-route-cancel]"))$("[data-route-cancel]").onclick=()=>controller?.abort();
  root.querySelectorAll("[data-route-edit]").forEach(b=>b.onclick=()=>onEdit(stops[Number(b.dataset.routeEdit)]));
  root.querySelectorAll("[data-route-candidate]").forEach(el=>el.onchange=()=>{const i=Number(el.dataset.routeCandidate);if(el.value==="")return;const c=locations[i].candidates[Number(el.value)];if(c)setChoice(i,c.coords,c.label)});
  root.querySelectorAll("[data-route-manual]").forEach(b=>b.onclick=()=>{const i=Number(b.dataset.routeManual);try{const c=parseCoords($('[data-route-coord="'+i+'"]').value);if(!c)throw Error("Nhập tọa độ trước.");setChoice(i,c,"Tọa độ bạn chọn")}catch(e){state.error=e.message;draw()}});
  root.querySelectorAll("[data-route-search]").forEach(b=>b.onclick=()=>{const i=Number(b.dataset.routeSearch),query=$('[data-route-query="'+i+'"]').value.trim();if(!query){state.error="Nhập tên hoặc địa chỉ công cộng.";draw();return}run({single:i,query})});
  if($("[data-route-save]"))$("[data-route-save]").onclick=()=>onSaveCoords(routesForDisplay());
  if($("[data-route-opt]"))$("[data-route-opt]").onclick=()=>run({matrixOnly:true});
  if($("[data-route-apply]"))$("[data-route-apply]").onclick=()=>onApplyOrder(proposal,plan);
  updateMap()
 }
 function setChoice(i,c,source){if(state.busy||!coordinateOK(c))return;const l=state.locations[i];l.choice=c;l.source=source;l.error="";state.route=null;state.matrix=null;state.matrixError="";state.error="";state.status="Đã chọn vị trí. Tính lại tuyến để cập nhật giờ.";onUpdated();draw()}
 function validateRoute(data){if(!Array.isArray(data.legs)||data.legs.length!==stops.length-1||data.legs.some(l=>!l||!Number.isFinite(l.meters)||l.meters<0||!Number.isFinite(l.seconds)||l.seconds<0)||!Array.isArray(data.geometry)||data.geometry.length>10000||data.geometry.some(a=>!coordinateOK(coordsOf(a)))||data.geometry.length<2&&points(state).some((p,i,all)=>i&&p.some((v,j)=>v!==all[0][j])))throw Error("Kết quả tuyến không hợp lệ.");return {legs:data.legs,geometry:data.geometry.map(coordsOf)}}
 async function resolve(i,query=null){
  const l=state.locations[i],p=query===null?lookupParams(stops[i],trip.destination):{link:"",query:query.slice(0,500),context:""};
  l.query=p.query;l.error="";l.searched=true;
  const data=await request(cloud,{action:"resolve",...p},{signal:controller.signal});
  if(controller.signal.aborted||!alive())throw new DOMException("Aborted","AbortError");
  const found=(Array.isArray(data.candidates)?data.candidates:[]).slice(0,4).map(c=>({coords:coordsOf(c.coords),label:empty(c.label).slice(0,300)})).filter(c=>coordinateOK(c.coords)&&c.label);
  l.candidates=found;
  if(data.source==="map"&&found.length===1){l.choice=found[0].coords;l.source=found[0].label;l.candidates=[]}
  else if(!found.length)l.error="Không tìm thấy. Nhập tọa độ hoặc chỉnh tên."
 }
 async function compare(){
  if(stops.length<3)return;
  try{const data=await request(cloud,{action:"matrix",mode,points:points(state)},{signal:controller.signal});if(!Array.isArray(data.matrix)||data.matrix.length!==stops.length||data.matrix.some(r=>!Array.isArray(r)||r.length!==stops.length||r.some(x=>x!==null&&(!Number.isFinite(x)||x<0))))throw Error("Ma trận không hợp lệ.");
   if(!controller.signal.aborted){state.matrix=data.matrix;state.matrixError=""}
  }catch(e){if(e.name==="AbortError"||dead)throw e;state.matrixError=e.message;state.matrix=null}
 }
 async function run({single=null,query=null,matrixOnly=false}={}){
  if(state.busy||dead)return;
  state.error="";
  if(!state.consent){state.error="Chọn đồng ý gửi địa điểm công cộng trước khi tra cứu.";draw();return}
  if(single===null&&(stops.length<2||stops.length>ROUTE_LIMIT)){state.error="Chọn ngày có 2–"+ROUTE_LIMIT+" điểm.";draw();return}
  if(cloud?.sync?.offline||navigator.onLine===false){state.error="Cần Internet để tra tuyến. Tuyến đã tính trong phiên vẫn xem được.";draw();return}
  controller=new AbortController();state.busy=true;state.status="Đang xử lý…";draw();
  try{
   if(single!==null){await resolve(single,query);state.status=state.locations[single].candidates.length?"Chọn đúng địa điểm trong kết quả.":"Đã tìm xong vị trí.";return}
   if(!matrixOnly){
    for(let i=0;i<stops.length;i++)if(!coordinateOK(state.locations[i].choice)&&!state.locations[i].candidates.length){
     state.status="Tìm địa điểm "+(i+1)+"/"+stops.length+"…";const status=root.querySelector(".trip-route-state");if(status)status.textContent=state.status;
     await resolve(i);
    }
    if(!resolved()){state.status="Chọn hoặc nhập tọa độ cho các điểm chưa xác định, rồi bấm Tính tuyến đường.";return}
    state.status="Đang lấy đường đi thực tế…";const status=root.querySelector(".trip-route-state");if(status)status.textContent=state.status;
    const data=await request(cloud,{action:"route",mode,points:points(state)},{signal:controller.signal});
    if(controller.signal.aborted||!alive())throw new DOMException("Aborted","AbortError");
    const result=validateRoute(data);state.route=result;state.matrix=null;state.matrixError="";state.tiles=true;onUpdated()
   }
   if(stops.length>=3){state.status="Đang so sánh thứ tự điểm…";const status=root.querySelector(".trip-route-state");if(status)status.textContent=state.status;await compare()}
   state.status="Đã tính tuyến theo thứ tự lịch hiện tại."
  }catch(e){if(dead)return;if(e.name==="AbortError"){state.status="Đã dừng tra cứu."}else{state.error=e.message;state.status=""}}
  finally{controller=null;if(!dead){state.busy=false;if(alive())draw()}}
 }
 draw();
 return ()=>{dead=true;if(controller){state.busy=false;state.status="Đã dừng tra cứu.";controller.abort()}cleanupMap()}
}
