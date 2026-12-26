// Local import: parse untrusted tabular values; never execute formulas or load links.
import {validDate,dayDiff,safeMap} from "./core.js";
import {checkedStop,checkSize,STOP_TYPES,newId} from "./travel-core.js";
export const MAX_IMPORT=500000,MAX_ROWS=2000,MAX_COLS=100;
export const IMPORT_FIELDS={date:"Ngày / ngày thứ",time:"Giờ",name:"Hoạt động / địa điểm *",category:"Danh mục",address:"Địa chỉ",map:"Link Google Maps",estimate:"Chi phí dự kiến (VNĐ)",notes:"Ghi chú"};
const clean=v=>v==null?"":typeof v==="object"?"[Ô công thức/lỗi]":String(v).trim();
const fold=v=>clean(v).normalize("NFD").replace(/\p{M}/gu,"").replace(/[đĐ]/g,"d").toLowerCase().replace(/[_-]+/g," ").replace(/\s+/g," ").trim();
const aliases={date:["ngay","ngay di","ngay tham quan","date","day","ngay thu","ngay thang","day date"],time:["gio","thoi gian","gio bat dau","khung gio","time","start time"],name:["hoat dong","dia diem","ten dia diem","ten hoat dong","noi dung","lich trinh","ke hoach","activity","place","location","title","name","diem den","diem tham quan"],category:["danh muc","loai","phan loai","category","type","nhom"],address:["dia chi","address","dia chi cu the"],map:["google maps","google map","maps","map","link map","link google maps","link google map","gg map","gg maps","map url","map link"],estimate:["chi phi du kien","du kien","du toan","ngan sach","gia du kien","estimated cost","estimate","budget","chi phi du kien (vnd)"],notes:["ghi chu","chi tiet","mo ta","note","notes","detail","description","luu y"]};
const canonical=v=>fold(v).replace(/\s*\((?:vnđ|vnd|dong|đ)\)\s*$/i,"").trim();
export function sheetLink(input){
 let u;try{u=new URL(String(input).trim())}catch{throw Error("Dán link Google Sheets đầy đủ.")}
 const m=u.pathname.match(/^\/spreadsheets\/d\/([A-Za-z0-9_-]{15,150})(?:\/(?:edit|view|export|preview))?\/?$/);
 if(u.protocol!=="https:"||u.hostname!=="docs.google.com"||u.username||u.password||u.port||!m)throw Error("Chỉ hỗ trợ link https://docs.google.com/spreadsheets/d/…");
 const hash=new URLSearchParams(u.hash.slice(1)),hashGid=hash.get("gid"),queryGid=u.searchParams.get("gid"),gid=hashGid??queryGid??"0";
 if(hashGid!==null&&queryGid!==null&&hashGid!==queryGid)throw Error("Link chứa hai mã tab gid khác nhau.");
 if(!/^\d{1,10}$/.test(gid)||Number(gid)>4294967295)throw Error("Mã tab gid không hợp lệ.");
 return {id:m[1],gid};
}
function parseDelimited(raw,sep){
 const rows=[];let cells=[],value="",quoted=false,closed=false;
 function cell(){if(cells.length>=MAX_COLS)throw Error("Tối đa 100 cột.");cells.push(value);value="";closed=false}
 function row(){cell();if(rows.length>=MAX_ROWS)throw Error("Tối đa 2.000 dòng; hãy chia file.");rows.push({number:rows.length+1,cells});cells=[]}
 for(let i=0;i<raw.length;i++){const c=raw[i];if(quoted){if(c==='"'){if(raw[i+1]==='"'){value+='"';i++}else{quoted=false;closed=true}}else value+=c;continue}
 if(c===sep){cell();continue}if(c==="\r"||c==="\n"){if(c==="\r"&&raw[i+1]==="\n")i++;row();continue}
 if(c==='"'&&value===""&&!closed){quoted=true;continue}if(closed&&c!==" "&&c!=="\t")throw Error("Dấu ngoặc kép không hợp lệ trong bảng.");if(!closed)value+=c;
 }
 if(quoted)throw Error("Ô CSV thiếu dấu ngoặc kép đóng.");
 if(value!==""||cells.length||closed)row();return rows
}
export function parseTable(raw,delimiter=null){
 raw=String(raw??"").replace(/^\uFEFF/,"");if(!raw.trim())throw Error("Không có dữ liệu.");if(raw.length>MAX_IMPORT)throw Error("Bảng quá dài; tối đa 500.000 ký tự.");
 if(delimiter)return parseDelimited(raw,delimiter);
 const candidates=["\t",",",";"].flatMap(sep=>{try{const rows=parseDelimited(raw,sep),widths=rows.filter(r=>r.cells.some(c=>c.trim())).slice(0,50).map(r=>r.cells.length),multi=widths.filter(x=>x>1);return [{rows,score:multi.length*100+(multi.length?Math.min(30,Math.max(...multi)):0)}]}catch{return []}});
 if(!candidates.length)throw Error("Không đọc được bảng CSV/TSV.");
 return candidates.sort((a,b)=>b.score-a.score)[0].rows;
}
export function suggestMapping(rows){
 let best={header:0,columns:{},score:-1};
 for(let i=0;i<Math.min(rows.length,30);i++){
  const norm=rows[i].cells.map(canonical),columns={};
  for(const [k,names] of Object.entries(aliases)){const index=norm.findIndex(n=>names.includes(n));columns[k]=index;}
  const score=Object.values(columns).filter(v=>v>=0).length+(columns.name>=0?4:0);
  if(score>best.score)best={header:i,columns,score};
 }
 return best
}
const dateUTC=(y,m,d)=>{const s=String(y).padStart(4,"0")+"-"+String(m).padStart(2,"0")+"-"+String(d).padStart(2,"0");if(!validDate(s))throw Error("Ngày không hợp lệ: "+s);return s};
const shift=(d,n)=>{const dt=new Date(d+"T00:00:00Z");dt.setUTCDate(dt.getUTCDate()+n);return dt.toISOString().slice(0,10)};
const dateIn=(d,t)=>d>=t.start&&d<=t.end;
export function importDate(v,t,date1904=false){
 if(typeof v==="number"){if(!Number.isFinite(v)||v<1||v>100000)throw Error("Ngày Excel không hợp lệ.");return shift(date1904?"1904-01-01":v<60?"1899-12-31":"1899-12-30",Math.floor(v))}
 const s=clean(v);let m=s.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);if(m)return dateUTC(+m[1],+m[2],+m[3]);
 m=s.match(/\b(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2}|\d{4})(?!\d)/);if(m)return dateUTC(+m[3]+(m[3].length===2?2000:0),+m[2],+m[1]);
 m=s.match(/\b(\d{1,2})[/.\-](\d{1,2})\b/);if(m){const dates=[];for(let y=+t.start.slice(0,4);y<=+t.end.slice(0,4);y++){try{const d=dateUTC(y,+m[2],+m[1]);if(dateIn(d,t))dates.push(d)}catch{}}if(dates.length!==1)throw Error("Ngày thiếu năm không khớp duy nhất với chuyến đi.");return dates[0]}
 m=fold(s).match(/^(?:ngay|day)\s*(?:thu\s*)?(\d{1,3})(?:\b|$)/);if(m&&+m[1]>=1)return shift(t.start,+m[1]-1);
 throw Error("Không đọc được ngày. Dùng DD/MM/YYYY hoặc Ngày 1.");
}
export function importTime(v){
 if(v==null||clean(v)==="")return "";
 if(typeof v==="number"){if(v<0||v>=1||!Number.isFinite(v))throw Error("Giờ Excel không hợp lệ.");let min=Math.round(v*1440);if(min>=1440)throw Error("Giờ Excel không hợp lệ.");return String(Math.floor(min/60)).padStart(2,"0")+":"+String(min%60).padStart(2,"0")}
 const s=fold(v),m=s.match(/^(\d{1,2})\s*(?::|h|gio)\s*(\d{0,2})(?:\s*(am|pm))?(?:\b|\s|$)/);
 if(!m){if(/^(?:sang|trua|chieu|toi|buoi sang|buoi chieu|buoi toi)$/.test(s))return "";throw Error("Không đọc được giờ. Dùng HH:MM.")}
 let h=+m[1],min=+(m[2]||"0");if(m[3]){if(h<1||h>12)throw Error("Giờ không hợp lệ.");h=h%12+(m[3]==="pm"?12:0)}if(h>23||min>59)throw Error("Giờ không hợp lệ.");return String(h).padStart(2,"0")+":"+String(min).padStart(2,"0")
}
export function importEstimate(v){
 if(v==null||clean(v)==="")return null;
 if(typeof v==="number"){if(Number.isSafeInteger(v)&&v>=0&&v<=1e12)return v;throw Error("Chi phí dự kiến phải là số nguyên VNĐ.")}
 let s=clean(v).normalize("NFD").replace(/\p{M}/gu,"").replace(/[đĐ]/g,"d").toLowerCase().replace(/\s*(?:vnd|dong|d|₫)$/,"").trim(),mult=1;
 if(/k$/.test(s)){mult=1000;s=s.slice(0,-1).trim()}
 if(/^(?:\d{1,3})(?:[., ]\d{3})+$/.test(s))s=s.replace(/[., ]/g,"");
 else if(mult===1000&&/^\d+[.,]\d{1,3}$/.test(s))s=s.replace(",",".");
 else if(!/^\d+$/.test(s))throw Error("Chi phí dự kiến phải là VNĐ (ví dụ 150.000 hoặc 150k).");
 const n=Number(s)*mult;if(!Number.isSafeInteger(n)||n<0||n>1e12)throw Error("Chi phí dự kiến không hợp lệ.");return n
}
export function importCategory(v,name=""){
 const s=fold(v);if(Object.hasOwn(STOP_TYPES,s))return s;
 for(const [key,label] of Object.entries(STOP_TYPES))if(s===fold(label))return key;
 const n=s||fold(name);
 if(/\b(?:an|uong|food|cafe|ca phe|restaurant|quan|lunch|breakfast|dinner)\b/.test(n))return "food";
 if(/\b(?:hotel|khach san|luu tru|homestay|resort)\b/.test(n))return "stay";
 if(/\b(?:xe|di chuyen|transport|bay|san bay|tau|bus)\b/.test(n))return "transport";
 if(/\b(?:mua sam|shopping|cho)\b/.test(n))return "shopping";
 if(/\b(?:tham quan|check in|check-in|sight|cong vien|bao tang|thac|ho)\b/.test(n))return "sight";
 return "other"
}
const duplicateKey=s=>[s.date,s.time,fold(s.name)].join("|");
export function prepareImport(rows,t,{columns,header=0,first=header+1,last=rows.length-1,defaultDate="",date1904=false,idFactory=newId}={}){
 if(!columns||!Number.isInteger(columns.name)||columns.name<0)throw Error("Chọn cột Hoạt động / địa điểm.");
 const indexes=Object.keys(IMPORT_FIELDS).map(k=>columns[k]).filter(n=>Number.isInteger(n)&&n>=0);
 if(new Set(indexes).size!==indexes.length)throw Error("Mỗi cột chỉ được gán một trường.");
 if(!Number.isInteger(first)||!Number.isInteger(last)||first<0||last>=rows.length||first>last)throw Error("Phạm vi dòng không hợp lệ.");
 if(defaultDate&&(!validDate(defaultDate)||!dateIn(defaultDate,t)))throw Error("Ngày mặc định ngoài chuyến đi.");
 let current=defaultDate||(t.start===t.end?t.start:"");const seen=new Set(t.stops.map(duplicateKey)),records=[],issues=[];
 const get=(row,k)=>columns[k]>=0?row.cells[columns[k]]??"":"";
 for(let i=Math.max(0,header+1);i<=last;i++){
  const row=rows[i];if(!row||!row.cells.some(v=>clean(v)))continue;
  const rawDate=get(row,"date"),rawName=get(row,"name");
  let dateError=null;
  if(clean(rawDate)){try{current=importDate(rawDate,t,date1904);if(!dateIn(current,t))throw Error("Ngày ngoài khoảng chuyến đi.");}catch(e){dateError=e;current=""}}
  if(i<first)continue;
  if(!clean(rawName)){if(dateError)issues.push({line:row.number,message:dateError.message});continue}
  try{
   if(dateError)throw dateError;
   if(!current)throw Error("Thiếu ngày. Gán cột ngày hoặc chọn ngày mặc định.");
   if(Object.keys(IMPORT_FIELDS).some(k=>typeof get(row,k)==="object"))throw Error("Ô công thức/lỗi. Dán giá trị hoặc tải CSV.");
   const rawTime=get(row,"time"),map=clean(get(row,"map")),note=clean(get(row,"notes"));
   const time=importTime(rawTime),originalTime=clean(rawTime),hasExtra=typeof rawTime==="string"&&originalTime&&originalTime!==time;
   const s=checkedStop({date:current,time,name:clean(rawName),category:importCategory(get(row,"category"),rawName),address:clean(get(row,"address")),map:map?safeMap(map):"",estimate:importEstimate(get(row,"estimate")),notes:[note,hasExtra?"Khung giờ gốc: "+originalTime:""].filter(Boolean).join("\n")},t,idFactory());
   const k=duplicateKey(s);if(seen.has(k)){issues.push({line:row.number,message:"Trùng tên, ngày và giờ với lịch đã có hoặc dòng trước."});continue}seen.add(k);records.push({line:row.number,stop:s});
  }catch(e){issues.push({line:row.number,message:e.message})}
 }
 return {records,issues}
}
export function applyImported(t,records){
 const seen=new Set(t.stops.map(duplicateKey)),ids=new Set(t.stops.map(s=>s.id)),stops=[];
 for(const {stop:s} of records){if(ids.has(s.id)||seen.has(duplicateKey(s)))throw Error("Hoạt động trùng hoặc dữ liệu đã đổi. Kiểm tra lại.");if(!dateIn(s.date,t))throw Error("Ngày ngoài chuyến.");ids.add(s.id);seen.add(duplicateKey(s));stops.push(s)}
 return checkSize({...t,stops:[...t.stops,...stops]})
}
export function tableText(rows,{header=-1,first=0,last=rows.length-1}={}){
 const selected=rows.slice(first,last+1),lines=[...(header>=0&&header<first?[rows[header]]:[]),...selected].map(r=>r.cells.map(v=>clean(v).replace(/\r?\n/g," / ").replace(/\t/g," ")).join("\t"));
 return lines.join("\n")
}
