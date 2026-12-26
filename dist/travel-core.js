import {validDate,dayDiff,safeMap} from "./core.js";
export const STOP_TYPES={food:"Ăn uống",sight:"Tham quan / check-in",stay:"Lưu trú",transport:"Di chuyển",shopping:"Mua sắm",activity:"Hoạt động",other:"Khác"};
export const EXPENSE_TYPES={food:"Ăn uống",stay:"Lưu trú",transport:"Di chuyển",ticket:"Vé / tham quan",shopping:"Mua sắm",other:"Khác"};
export const TRIP_LIMITS={members:30,stops:200,expenses:500,transfers:300,checklist:100};
const text=(v,label,max=200,required=true)=>{const s=String(v??"").trim();if((required&&!s)||s.length>max)throw Error(label+(required&&!s?" không được để trống.":" quá dài."));return s};
export const money=n=>Number(n||0).toLocaleString("vi-VN")+" ₫";
export const newId=()=>crypto.randomUUID();
export function amount(v,label="Số tiền",allowZero=false){const n=Number(v);if(v===null||v===undefined||String(v).trim()===""||!Number.isSafeInteger(n)||n<(allowZero?0:1)||n>1000000000000)throw Error(label+" phải là số nguyên VNĐ "+(allowZero?"không âm.":"lớn hơn 0."));return n}
function checkedDate(v,label){const d=String(v??"");if(!validDate(d)||d<"1900-01-01"||d>"2100-12-31")throw Error(label+" không hợp lệ.");return d}
export function tripInfo(input){const start=checkedDate(input.start,"Ngày đi"),end=checkedDate(input.end,"Ngày về");if(end<start)throw Error("Ngày về không thể trước ngày đi.");if(dayDiff(end,start)>365)throw Error("Một chuyến tối đa 366 ngày.");return {name:text(input.name,"Tên chuyến đi",120),destination:text(input.destination,"Nơi đến",240,false),start,end,budget:input.budget===""||input.budget==null?null:amount(input.budget,"Ngân sách",true),notes:text(input.notes,"Ghi chú",2000,false)}}
export function tripDefaults(info,id=newId()){return {...tripInfo(info),schema:1,members:[{id,name:"Tôi"}],stops:[],expenses:[],transfers:[],checklist:[]}}
export function tripStatus(t,today){return today<t.start?"planned":today>t.end?"finished":"active"}
export function tripSize(t){return new TextEncoder().encode(JSON.stringify(t)).length}
export function checkSize(t){for(const [key,max] of Object.entries(TRIP_LIMITS))if(!Array.isArray(t[key])||t[key].length>max)throw Error("Vượt giới hạn "+key+" ("+max+").");if(tripSize(t)>250000)throw Error("Chuyến đi vượt 250 KB. Tạo chuyến mới để tránh đầy bộ nhớ offline.");return t}
export function memberName(input,members,except){const name=text(input,"Tên thành viên",80);if(members.some(m=>m.id!==except&&m.name.toLocaleLowerCase("vi")===name.toLocaleLowerCase("vi")))throw Error("Tên thành viên đã tồn tại.");return name}
function hasMember(t,id){return t.members.some(m=>m.id===id)}
export function memberInUse(t,id){return t.expenses.some(e=>e.payer===id||e.shares.some(s=>s.memberId===id))||t.transfers.some(x=>x.from===id||x.to===id)}
export function parseCoords(v){if(v==null||String(v).trim()==="")return null;const parts=String(v).trim().split(/\s*,\s*/);if(parts.length!==2||parts.some(p=>!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(p)))throw Error("Nhập tọa độ dạng 10.12345, 108.12345.");const [lat,lon]=parts.map(Number);if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>85.05112878||Math.abs(lon)>180)throw Error("Tọa độ vượt phạm vi bản đồ.");return {lat,lon}}
export function coordsFromMap(link){if(!link)return null;try{const u=new URL(safeMap(link));if(/\/maps\/dir(?:\/|$)/.test(u.pathname)||u.searchParams.has("origin")||u.searchParams.has("destination")||["maps.app.goo.gl","goo.gl"].includes(u.hostname))return null;for(const k of ["query","q"]){const q=u.searchParams.get(k);if(q){try{const c=parseCoords(q.replace(/^loc:/i,""));if(c)return c}catch{}}}const pairs=Array.from(decodeURIComponent(u.pathname).matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/g),m=>m[1]+","+m[2]);if(new Set(pairs).size===1)return parseCoords(pairs[0]);}catch{}return null}
export function checkedStop(input,t,id=newId()){
 const date=checkedDate(input.date,"Ngày tham quan");if(date<t.start||date>t.end)throw Error("Ngày hoạt động phải nằm trong chuyến đi.");
 const time=String(input.time||"");if(time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw Error("Giờ không hợp lệ.");
 const category=String(input.category||"other");if(!Object.hasOwn(STOP_TYPES,category))throw Error("Danh mục không hợp lệ.");
 const map=text(input.map,"Liên kết Maps",2048,false);const safe=map?safeMap(map):"",coordinates=parseCoords(input.coords)||coordsFromMap(safe);
 const rating=Number(input.rating||0);if(!Number.isInteger(rating)||rating<0||rating>5)throw Error("Đánh giá từ 1 đến 5.");
 return {id,date,time,name:text(input.name,"Tên địa điểm / hoạt động",150),category,address:text(input.address,"Địa chỉ",360,false),map:safe,coords:coordinates,visited:!!input.visited,notes:text(input.notes,"Ghi chú",2000,false),rating,estimate:input.estimate===""||input.estimate==null?null:amount(input.estimate,"Chi phí dự kiến",true)}
}
export function orderedStops(t){return [...t.stops].sort((a,b)=>a.date.localeCompare(b.date)||(a.time||"99:99").localeCompare(b.time||"99:99")||a.id.localeCompare(b.id))}
export function visitedPlaces(t){return new Set(t.stops.filter(s=>s.visited).map(s=>(s.address?s.name+"|"+s.address:s.coords?s.coords.lat.toFixed(5)+","+s.coords.lon.toFixed(5):s.name+"|"+s.map).trim().toLocaleLowerCase("vi"))).size}
export function splitEqual(total,memberIds){const ids=[...new Set(memberIds)];if(!ids.length)throw Error("Chọn ít nhất một người chịu chi phí.");const n=amount(total);const base=Math.floor(n/ids.length),rem=n%ids.length;return ids.map((memberId,i)=>({memberId,amount:base+(i<rem?1:0)}))}
export function checkedExpense(input,t,id=newId()){
 const total=amount(input.amount),payer=String(input.payer||"");if(!hasMember(t,payer))throw Error("Chọn người trả tiền.");
 const category=String(input.category||"other");if(!Object.hasOwn(EXPENSE_TYPES,category))throw Error("Nhóm chi phí không hợp lệ.");
 const date=checkedDate(input.date,"Ngày chi"); // allow advance/late purchases outside trip dates
 const stopId=String(input.stopId||"");if(stopId&&!t.stops.some(s=>s.id===stopId))throw Error("Hoạt động không tồn tại.");
 const mode=input.mode==="custom"?"custom":"equal";
 let shares;
 if(mode==="custom"){const seen=new Set();shares=(input.shares||[]).map(s=>{if(seen.has(s.memberId)||!hasMember(t,s.memberId))throw Error("Thành viên không hợp lệ.");seen.add(s.memberId);return {memberId:s.memberId,amount:amount(s.amount,"Phần tiền của mỗi người",true)}}).filter(s=>s.amount>0);
 if(!shares.length||shares.reduce((a,s)=>a+s.amount,0)!==total)throw Error("Tổng phần chia phải đúng bằng số tiền đã chi.");}
 else{const ids=[...new Set(input.participants||[])];if(ids.some(i=>!hasMember(t,i)))throw Error("Thành viên không hợp lệ.");shares=splitEqual(total,ids)}
 return {id,title:text(input.title,"Nội dung chi",160),date,category,amount:total,payer,stopId:stopId||null,mode,shares,notes:text(input.notes,"Ghi chú",1500,false)}
}
export function expenseSummary(t){
 const member=t.members.map(m=>({...m,paid:0,share:0,sent:0,received:0,balance:0})),byId=new Map(member.map(m=>[m.id,m])),categories={},total=t.expenses.reduce((sum,e)=>sum+e.amount,0);let planned=0;
 for(const s of t.stops)planned+=s.estimate||0;
 for(const e of t.expenses){if(!byId.has(e.payer)||e.shares.some(s=>!byId.has(s.memberId)))throw Error("Khoản chi tham chiếu thành viên không tồn tại.");const p=byId.get(e.payer);p.paid+=e.amount;categories[e.category]=(categories[e.category]||0)+e.amount;for(const s of e.shares)byId.get(s.memberId).share+=s.amount}
 for(const x of t.transfers){if(!byId.has(x.from)||!byId.has(x.to))throw Error("Chuyển khoản tham chiếu thành viên không tồn tại.");byId.get(x.from).sent+=x.amount;byId.get(x.to).received+=x.amount}
 for(const m of member)m.balance=m.paid-m.share+m.sent-m.received;
 if(member.reduce((s,m)=>s+m.balance,0)!==0)throw Error("Tổng quyết toán không cân bằng. Kiểm tra lại khoản chia.");
 return {total,planned,member,categories,remaining:t.budget==null?null:t.budget-total}
}
export function settlements(member){const debtors=member.filter(m=>m.balance<0).map(m=>({id:m.id,amount:-m.balance})).sort((a,b)=>b.amount-a.amount||a.id.localeCompare(b.id));const creditors=member.filter(m=>m.balance>0).map(m=>({id:m.id,amount:m.balance})).sort((a,b)=>b.amount-a.amount||a.id.localeCompare(b.id));let i=0,j=0,out=[];while(i<debtors.length&&j<creditors.length){const d=debtors[i],c=creditors[j],amt=Math.min(d.amount,c.amount);out.push({from:d.id,to:c.id,amount:amt});d.amount-=amt;c.amount-=amt;if(!d.amount)i++;if(!c.amount)j++}return out}
export function checkedTransfer(input,t,id=newId()){const from=String(input.from||""),to=String(input.to||"");if(from===to||!hasMember(t,from)||!hasMember(t,to))throw Error("Chọn hai thành viên khác nhau.");return {id,from,to,amount:amount(input.amount),date:checkedDate(input.date,"Ngày chuyển"),notes:text(input.notes,"Ghi chú",1000,false)}}
export function stopMapQuery(s){return s.coords?s.coords.lat+","+s.coords.lon:[s.name,s.address].filter(Boolean).join(", ")}
export function stopMapURL(s){if(s.map){try{return safeMap(s.map)}catch{}}return "https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(stopMapQuery(s))}
export function routeLinks(stops,mode="driving"){
 if(!["driving","walking","bicycling","transit"].includes(mode))mode="driving";
 // Max 3 intermediate waypoints on mobile web. Overlap endpoints so no segment is skipped.
 const points=stops.filter(s=>s.address||s.coords).map(s=>({name:s.name,query:stopMapQuery(s)}));let out=[];
 for(let i=0;i<points.length-1;i+=4){const group=points.slice(i,i+5);const p=new URLSearchParams({api:"1",origin:group[0].query,destination:group.at(-1).query,travelmode:mode});if(group.length>2)p.set("waypoints",group.slice(1,-1).map(x=>x.query).join("|"));let url="https://www.google.com/maps/dir/?"+p; // URLs are limited to 2048 characters.
 if(url.length>2048){for(let k=0;k<group.length-1;k++){const a=group[k],b=group[k+1],q=new URLSearchParams({api:"1",origin:a.query,destination:b.query,travelmode:mode});const u="https://www.google.com/maps/dir/?"+q;if(u.length<=2048)out.push({url:u,from:a.name,to:b.name,count:2});else out.push({url:null,from:a.name,to:b.name,count:2});}}else out.push({url,from:group[0].name,to:group.at(-1).name,count:group.length});
 }return out
}
export function copySettlement(t){const s=expenseSummary(t),name=id=>t.members.find(m=>m.id===id)?.name||"?",moves=settlements(s.member);return [t.name+" · "+t.start+" – "+t.end,"Tổng chi: "+money(s.total),"",...s.member.map(m=>m.name+": đã chi "+money(m.paid)+", phần chịu "+money(m.share)+", còn "+(m.balance<0?"trả "+money(-m.balance):m.balance>0?"nhận "+money(m.balance):"0 ₫")),"",...(moves.length?moves.map(x=>name(x.from)+" → "+name(x.to)+": "+money(x.amount)):["Đã cân bằng."])].join("\n")}
export function csvCell(v){let s=String(v??"");if(typeof v==="string"&&/^[\s\u0000-\u001f]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}
export function travelCSV(t){const name=id=>t.members.find(m=>m.id===id)?.name||"?",rows=[["Chuyến đi",t.name],["Nơi đến",t.destination],["Từ",t.start,"Đến",t.end],[],["LỊCH TRÌNH"],["Ngày","Giờ","Địa điểm","Nhóm","Địa chỉ","Google Maps","Đã đến","Ghi chú"],...orderedStops(t).map(s=>[s.date,s.time,s.name,STOP_TYPES[s.category],s.address,stopMapURL(s),s.visited?"Có":"Chưa",s.notes]),[],["CHI PHÍ"],["Ngày","Nội dung","Nhóm","Hoạt động","Người trả","Số tiền (VND)","Phần chia"],...t.expenses.map(e=>[e.date,e.title,EXPENSE_TYPES[e.category],t.stops.find(s=>s.id===e.stopId)?.name||"",name(e.payer),e.amount,e.shares.map(x=>name(x.memberId)+": "+x.amount).join("; ")]),[],["ĐÃ THANH TOÁN"],["Ngày","Người gửi","Người nhận","Số tiền (VND)"],...t.transfers.map(x=>[x.date,name(x.from),name(x.to),x.amount]),[],["QUYẾT TOÁN"],["Tên","Đã chi","Phần chịu","Đã chuyển","Đã nhận","Số dư (nhận +, trả -)"],...expenseSummary(t).member.map(m=>[m.name,m.paid,m.share,m.sent,m.received,m.balance]),[],["Còn cần chuyển"],["Người gửi","Người nhận","Số tiền (VND)"],...settlements(expenseSummary(t).member).map(x=>[name(x.from),name(x.to),x.amount])];return "\uFEFF"+rows.map(row=>row.map(csvCell).join(",")).join("\r\n")}
export function validateTripDates(t,info){if(t.stops.some(s=>s.date<info.start||s.date>info.end))throw Error("Ngày mới không bao gồm toàn bộ hoạt động. Chỉnh ngày hoạt động trước.");return {...t,...info}}
