import {escapeHTML as h} from "./core.js";
import {stopMapURL} from "./travel-core.js";
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v)),TILE=256;
export function world(coords,z){const n=TILE*2**z,lat=clamp(coords.lat,-85.05112878,85.05112878)*Math.PI/180;return {x:(coords.lon+180)/360*n,y:(1-Math.log(Math.tan(lat)+1/Math.cos(lat))/Math.PI)/2*n}}
export function fitMap(places,w,h){
 const base=places.map(s=>world(s.coords,0)),xs=base.map(p=>p.x),ys=base.map(p=>p.y),dx=Math.max(...xs)-Math.min(...xs),dy=Math.max(...ys)-Math.min(...ys);
 const z=clamp(Math.floor(Math.min(Math.log2(Math.max(w-90,50)/Math.max(dx,.00001)),Math.log2(Math.max(h-90,50)/Math.max(dy,.00001)))),2,15);
 return {z,x:(Math.max(...xs)+Math.min(...xs))/2*2**z,y:(Math.max(...ys)+Math.min(...ys))/2*2**z}
}
const valid=c=>c&&Number.isFinite(c.lat)&&Number.isFinite(c.lon)&&Math.abs(c.lat)<=85.05112878&&Math.abs(c.lon)<=180;
// Pins and provider road geometry can be rendered locally; map tile network access only on consent.
export function mountTravelMap(container,places,{geometry=[],loadTiles=false,onTiles=()=>{}}={}){
 const points=places.filter(s=>valid(s.coords)),path=geometry.filter(valid),fitPoints=[...points,...path.map(coords=>({coords}))];
 if(!points.length){container.innerHTML='<div class="empty">Chưa có vị trí để vẽ bản đồ. Tìm địa điểm hoặc nhập tọa độ từ Google Maps.</div>';return}
 container.innerHTML='<div class="trip-map-viewport" aria-label="Bản đồ các điểm theo thứ tự lịch trình"><div class="trip-tiles"></div><svg class="trip-route-layer" aria-hidden="true"></svg><div class="trip-pins"></div><div class="trip-map-controls"><button type="button" data-map-zoom="1" aria-label="Phóng to">+</button><button type="button" data-map-zoom="-1" aria-label="Thu nhỏ">−</button><button type="button" data-map-fit aria-label="Hiện mọi ghim">Tất cả</button><button type="button" data-load-map '+(loadTiles?"hidden":"")+'>Tải nền bản đồ</button></div><a class="trip-map-attribution" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a><span class="trip-map-legend">'+(path.length?"Tuyến theo đường · ghim đánh số":"Chỉ vị trí ghim · chưa tính tuyến")+'</span></div><div class="trip-map-selected" aria-live="polite">Chọn một ghim để xem địa điểm. '+(!loadTiles?"Tải nền bản đồ gửi yêu cầu ô bản đồ của vùng xem.":"")+'</div>';
 const view=container.querySelector(".trip-map-viewport"),tiles=container.querySelector(".trip-tiles"),pins=container.querySelector(".trip-pins"),layer=container.querySelector(".trip-route-layer"),info=container.querySelector(".trip-map-selected");
 let state=fitMap(fitPoints,view.clientWidth||320,view.clientHeight||320),drag=null,images=new Map(),enabled=loadTiles;
 function redraw(){
  if(!view.isConnected)return;
  const w=view.clientWidth||320,hgt=view.clientHeight||320,n=2**state.z,extent=n*TILE;state.y=clamp(state.y,0,extent);state.x=((state.x%extent)+extent)%extent;
  const left=state.x-w/2,top=state.y-hgt/2,need=new Set();
  if(enabled)for(let x=Math.floor(left/TILE);x<=Math.floor((left+w)/TILE);x++)for(let y=Math.floor(top/TILE);y<=Math.floor((top+hgt)/TILE);y++){if(y<0||y>=n)continue;const key=state.z+":"+x+":"+y;need.add(key);let img=images.get(key);if(!img){img=document.createElement("img");img.alt="";img.draggable=false;img.src="https://tile.openstreetmap.org/"+state.z+"/"+((x%n+n)%n)+"/"+y+".png";tiles.append(img);images.set(key,img)}img.style.left=x*TILE-left+"px";img.style.top=y*TILE-top+"px"}
  for(const [key,img] of images)if(!need.has(key)){img.remove();images.delete(key)}
  const screen=c=>{const p=world(c,state.z);let x=p.x-state.x;if(x>extent/2)x-=extent;if(x<-extent/2)x+=extent;return{x:x+w/2,y:p.y-top}};
  layer.setAttribute("viewBox","0 0 "+w+" "+hgt);layer.setAttribute("width",w);layer.setAttribute("height",hgt);
  if(path.length>1){
   const pp=path.map(screen),poly=pp.map(p=>p.x.toFixed(2)+","+p.y.toFixed(2)).join(" ");
   let arrows="",travel=0;
   for(let i=1;i<pp.length;i++){const a=pp[i-1],b=pp[i],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);if(d<1)continue;travel+=d;if(travel<85)continue;travel=0;const x=b.x,y=b.y;if(x<10||x>w-10||y<10||y>hgt-10)continue;const ang=Math.atan2(dy,dx)*180/Math.PI;arrows+='<path d="M -5 -4 L 1 0 L -5 4" transform="translate('+x.toFixed(2)+' '+y.toFixed(2)+') rotate('+ang.toFixed(2)+')" stroke="white" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'}
   layer.innerHTML='<polyline points="'+poly+'" fill="none" stroke="#fff" stroke-width="8" stroke-linejoin="round" stroke-linecap="round" opacity=".92"/><polyline points="'+poly+'" fill="none" stroke="#2463ce" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>'+arrows
  }else layer.innerHTML="";
  pins.innerHTML=points.map((s,i)=>{const {x,y}=screen(s.coords);if(x<0||x>w||y<0||y>hgt)return "";return '<button type="button" class="trip-map-pin '+(s.visited?"visited":"")+'" style="left:'+x+'px;top:'+y+'px" data-map-pin="'+i+'" aria-label="'+h(s.name)+'" title="'+h(s.name)+'">'+(s.routeIndex||i+1)+'</button>'}).join("");
 }
 view.addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;if(b.hasAttribute("data-load-map")){enabled=true;b.hidden=true;onTiles();redraw();return}if(b.hasAttribute("data-map-pin")){const s=points[Number(b.dataset.mapPin)];info.innerHTML='<strong>'+h((s.routeIndex||Number(b.dataset.mapPin)+1)+". "+s.name)+'</strong><span>'+h(s.address||s.coords.lat+", "+s.coords.lon)+'</span><a class="secondary" href="'+h(stopMapURL(s))+'" target="_blank" rel="noopener noreferrer">Mở Maps</a>';return}if(b.hasAttribute("data-map-fit"))state=fitMap(fitPoints,view.clientWidth,view.clientHeight);else if(b.dataset.mapZoom){const z=clamp(state.z+Number(b.dataset.mapZoom),2,18);state={z,x:state.x*2**(z-state.z),y:state.y*2**(z-state.z)}}redraw()});
 view.addEventListener("pointerdown",e=>{if(e.target.closest("button,a"))return;drag={x:e.clientX,y:e.clientY,cx:state.x,cy:state.y};view.setPointerCapture(e.pointerId)});
 view.addEventListener("pointermove",e=>{if(!drag)return;state.x=drag.cx-(e.clientX-drag.x);state.y=drag.cy-(e.clientY-drag.y);tiles.style.transform="translate("+(e.clientX-drag.x)+"px,"+(e.clientY-drag.y)+"px)";pins.style.transform=tiles.style.transform;layer.style.transform=tiles.style.transform});
 const stop=()=>{if(!drag)return;drag=null;tiles.style.transform="";pins.style.transform="";layer.style.transform="";redraw()};view.addEventListener("pointerup",stop);view.addEventListener("pointercancel",stop);
 const observer=typeof ResizeObserver==="function"?new ResizeObserver(()=>redraw()):null;observer?.observe(view);redraw();return ()=>observer?.disconnect()
}
