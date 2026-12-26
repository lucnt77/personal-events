import {escapeHTML as h} from "./core.js";
import {stopMapURL} from "./travel-core.js";
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v)),TILE=256;
export function world(coords,z){const n=TILE*2**z,lat=clamp(coords.lat,-85.05112878,85.05112878)*Math.PI/180;return {x:(coords.lon+180)/360*n,y:(1-Math.log(Math.tan(lat)+1/Math.cos(lat))/Math.PI)/2*n}}
export function fitMap(places,w,h){
 const base=places.map(s=>world(s.coords,0)),xs=base.map(p=>p.x),ys=base.map(p=>p.y),dx=Math.max(...xs)-Math.min(...xs),dy=Math.max(...ys)-Math.min(...ys);
 const z=clamp(Math.floor(Math.min(Math.log2(Math.max(w-90,50)/Math.max(dx,.00001)),Math.log2(Math.max(h-90,50)/Math.max(dy,.00001)))),2,15);
 return {z,x:(Math.max(...xs)+Math.min(...xs))/2*2**z,y:(Math.max(...ys)+Math.min(...ys))/2*2**z}
}
// Map tiles are requested only after an explicit click, only for the viewport.
// Pins are the user-provided coordinates; the itinerary route is opened in Google Maps.
export function mountTravelMap(container,places){
 const points=places.filter(s=>s.coords&&Number.isFinite(s.coords.lat)&&Number.isFinite(s.coords.lon));
 if(!points.length){container.innerHTML='<div class="empty">Chưa có tọa độ để hiện ghim. Thêm tọa độ từ Google Maps trong chi tiết địa điểm.</div>';return}
 container.innerHTML='<div class="trip-map-consent"><p>Hiện bản đồ OpenStreetMap cho '+points.length+' địa điểm có tọa độ. Khi tải, máy chủ bản đồ nhận yêu cầu ô bản đồ của vùng đang xem.</p><button class="secondary" data-load-map>Tải bản đồ</button></div>';
 container.querySelector("[data-load-map]").onclick=()=>{
 container.innerHTML='<div class="trip-map-viewport" aria-label="Bản đồ tọa độ đã lưu"><div class="trip-tiles"></div><div class="trip-pins"></div><div class="trip-map-controls"><button type="button" data-map-zoom="1" aria-label="Phóng to">+</button><button type="button" data-map-zoom="-1" aria-label="Thu nhỏ">−</button><button type="button" data-map-fit aria-label="Hiện mọi ghim">Tất cả</button></div><a class="trip-map-attribution" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a></div><div class="trip-map-selected" aria-live="polite">Chọn một ghim để xem địa điểm.</div>';
 const view=container.querySelector(".trip-map-viewport"),tiles=container.querySelector(".trip-tiles"),pins=container.querySelector(".trip-pins"),info=container.querySelector(".trip-map-selected");
 let state=fitMap(points,view.clientWidth||320,view.clientHeight||320),drag=null,images=new Map();
 function redraw(){
  const w=view.clientWidth||320,hgt=view.clientHeight||320,n=2**state.z,extent=n*TILE;state.y=clamp(state.y,0,extent);state.x=((state.x%extent)+extent)%extent;
  const left=state.x-w/2,top=state.y-hgt/2,need=new Set();
  for(let x=Math.floor(left/TILE);x<=Math.floor((left+w)/TILE);x++)for(let y=Math.floor(top/TILE);y<=Math.floor((top+hgt)/TILE);y++){if(y<0||y>=n)continue;const key=state.z+":"+x+":"+y;need.add(key);let img=images.get(key);if(!img){img=document.createElement("img");img.alt="";img.draggable=false;img.src="https://tile.openstreetmap.org/"+state.z+"/"+((x%n+n)%n)+"/"+y+".png";tiles.append(img);images.set(key,img)}img.style.left=x*TILE-left+"px";img.style.top=y*TILE-top+"px"}
  for(const [key,img] of images)if(!need.has(key)){img.remove();images.delete(key)}
  pins.innerHTML=points.map((s,i)=>{const p=world(s.coords,state.z);let x=p.x-state.x;if(x>extent/2)x-=extent;if(x<-extent/2)x+=extent;x+=w/2;const y=p.y-top;if(x<0||x>w||y<0||y>hgt)return "";return '<button type="button" class="trip-map-pin '+(s.visited?"visited":"")+'" style="left:'+x+'px;top:'+y+'px" data-map-pin="'+i+'" aria-label="'+h(s.name)+'" title="'+h(s.name)+'">'+(i+1)+'</button>'}).join("");
 }
 view.addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;if(b.hasAttribute("data-map-pin")){const s=points[Number(b.dataset.mapPin)];info.innerHTML='<strong>'+h(s.name)+'</strong><span>'+h(s.address||s.coords.lat+", "+s.coords.lon)+'</span><a class="secondary" href="'+h(stopMapURL(s))+'" target="_blank" rel="noopener noreferrer">Mở Maps</a>';return}if(b.hasAttribute("data-map-fit"))state=fitMap(points,view.clientWidth,view.clientHeight);else if(b.dataset.mapZoom){const z=clamp(state.z+Number(b.dataset.mapZoom),2,18);state={z,x:state.x*2**(z-state.z),y:state.y*2**(z-state.z)}}redraw()});
 view.addEventListener("pointerdown",e=>{if(e.target.closest("button,a"))return;drag={x:e.clientX,y:e.clientY,cx:state.x,cy:state.y};view.setPointerCapture(e.pointerId)});
 view.addEventListener("pointermove",e=>{if(!drag)return;state.x=drag.cx-(e.clientX-drag.x);state.y=drag.cy-(e.clientY-drag.y); /* no tile prefetch during dragging */ tiles.style.transform="translate("+(e.clientX-drag.x)+"px,"+(e.clientY-drag.y)+"px)";pins.style.transform=tiles.style.transform});
 const stop=()=>{if(!drag)return;drag=null;tiles.style.transform="";pins.style.transform="";redraw()};view.addEventListener("pointerup",stop);view.addEventListener("pointercancel",stop);redraw();
 };
}
