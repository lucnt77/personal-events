// Local parsing of recognized invitation text. Only explicit dates and names
// with recognizable wedding context are suggested; uncertain fields stay blank.
import {validDate,safeMap} from "./core.js";
const fold=s=>String(s||"").normalize("NFD").replace(/\p{M}/gu,"").replace(/đ/gi,c=>c==="Đ"?"D":"d").toLowerCase();
const clean=s=>String(s||"").normalize("NFC").replace(/[\t\u00a0 ]+/g," ").trim();
const strip=s=>clean(s).replace(/^[\s:.,;–—|\-]+|[\s:.,;–—|\-]+$/g,"");
const p2=n=>String(n).padStart(2,"0");
const rejectName=/\b(?:ut nam|ut nu|truong nam|truong nu|thu nu|tiec cuoi|thanh hon|vu quy|tan hon|tran trong|kinh moi|han hanh|chung toi|gia dinh|nha hang|trung tam|dia chi|wedding|reception|invitation|bride|groom|co dau|chu re|tan lang|tan nuong|cha me|than moi|moi ban|thu bay|chu nhat|thu hai|thu ba|thu tu|thu nam|thu sau)\b/;
const reception=/\b(?:tiec cuoi|du (?:buoi )?tiec|tiec than mat|dai tiec|tiec mung|tiec ruou|tiec chung vui|tiec thanh hon|reception|wedding party|wedding banquet|don khach|khai tiec)\b/;
const ceremony=/\b(?:le gia tien|le vu quy|le thanh hon|le tan hon|le cuoi|hon le|ruoc dau|ceremony)\b/;
function name(s){s=strip(s).replace(/^[♥♡]+|[♥♡]+$/g,"").trim();if(s.length<2||s.length>58||/^(?:ong|ba|kinh|moi|tai|ngay|luc|le cuoi)\b/.test(fold(s))||rejectName.test(fold(s))||!/^\p{L}[\p{L}\p{M} .’'-]*$/u.test(s))return "";let parts=s.split(/ +/);return parts.length<=7?s:""}
function couple(lines){
 const found={};
 const labels=[["bride",/\b(?:co dau|tan nuong|bride)\b/],["groom",/\b(?:chu re|tan lang|groom)\b/]];
 for(let i=0;i<lines.length;i++)for(const [k,rx] of labels){
  const m=rx.exec(fold(lines[i]));if(!m)continue;
  let n=name(lines[i].slice(m.index+m[0].length));if(!n && !lines[i].slice(m.index+m[0].length).trim().replace(/[:–—-]/g,""))n=name(lines[i+1]);
  if(n&&!found[k])found[k]=n;
 }
 if(found.bride&&found.groom)return found.groom+" & "+found.bride;
 // Common large-name title: full names connected by &, +, heart or "và".
 for(let i=0;i<lines.length;i++){
  const s=lines[i],m=/\s*(?:&|\+|♥|♡|\bvà\b|\band\b)\s*/iu.exec(s);
  if(!m)continue;
  const a=name(s.slice(0,m.index)||lines[i-1]),b=name(s.slice(m.index+m[0].length)||lines[i+1]);
  if(a&&b&&a!==b&&a.split(" ").length>=2&&b.split(" ").length>=2)return a+" & "+b;
 }
 // An isolated "Cô dâu" or "Chú rể" label is safer than guessing the parents.
 return found.groom||found.bride||"";
}
function key(y,m,d){const k=y+"-"+p2(m)+"-"+p2(d);return Number(y)>=1900&&Number(y)<=2100&&validDate(k)?k:""}
function datesOn(s){
 const out=[],f=fold(s);
 const add=(m,y,mo,d)=>{const k=key(y,mo,d);if(!k)return;const after=f.slice(m.index+m[0].length,m.index+m[0].length+28),before=f.slice(Math.max(0,m.index-22),m.index);
  if(/\b(?:am lich|al|lunar)\b/.test(after)||/\b(?:am lich|lunar|tuc)\s*[:(]*\s*$/.test(before))return;
  out.push(k)};
 for(const m of f.matchAll(/\b(?:ngay\s*)?(\d{1,2})\s*thang\s*(\d{1,2})\s*nam\s*(\d{4})\b/g))add(m,m[3],m[2],m[1]);
 for(const m of f.matchAll(/\b(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{4})\b/g))add(m,m[3],m[2],m[1]);
 for(const m of f.matchAll(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g))add(m,m[1],m[2],m[3]);
 const months=["january","february","march","april","may","june","july","august","september","october","november","december"];
 for(const m of f.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(january|february|march|april|may|june|july|august|september|october|november|december)\s*,?\s*(\d{4})\b/g))add(m,m[3],months.indexOf(m[2])+1,m[1]);
 return [...new Set(out)];
}
function score(lines,i){
 // The closest preceding heading determines which section this field belongs to.
 for(let j=i;j>=Math.max(0,i-8);j--){
  const f=fold(lines[j]);if(reception.test(f))return Math.max(7,12-(i-j));
  if(ceremony.test(f))return 1;
 }
 return 0;
}
function choose(items){
 const scores=new Map();for(const {value,rank} of items)if(value)scores.set(value,Math.max(rank,scores.get(value)??-1));
 const vals=[...scores].sort((a,b)=>b[1]-a[1]);
 if(vals.length===1)return vals[0][0];
 if(vals.length>1&&vals[0][1]>=7&&vals[0][1]-vals[1][1]>=2)return vals[0][0];
 return "";
}
function timesOn(s){
 const f=fold(s),out=[];
 for(const m of f.matchAll(/\b(\d{1,2})\s*(?:h|gio|:)\s*(\d{1,2})?\s*(?:phut\b)?\s*(am|pm|sang|chieu|toi)?\b/g)){
  let hh=Number(m[1]),mm=Number(m[2]||0);if((m[3]==="pm"||m[3]==="chieu"||m[3]==="toi")&&hh<12)hh+=12;if((m[3]==="am"||m[3]==="sang")&&hh===12)hh=0;
  if(hh<24&&mm<60)out.push(p2(hh)+":"+p2(mm));
 }
 return [...new Set(out)];
}
function venue(lines){
 const candidates=[],f=lines.map(fold),stop=/\b(?:tran trong|kinh moi|rat han hanh|han hanh duoc|su hien dien|dien thoai|lien he|hotline|tel|ngay\s*\d|luc\s*\d|am lich|tiec cuoi|le thanh hon|le vu quy|dont forget|rsvp)\b/;
 const loc=/\b(?:nha hang|trung tam tiec cuoi|khach san|sanh|hoi truong|tu gia|restaurant|hotel|wedding center|ballroom)\b/;
 const street=/\b(?:duong|pho|hem|ngo|thon|xom|xa|phuong|quan|huyen|thi xa|tinh|thanh pho|tp\.?|village|street|district|road)\b/;
 for(let i=0;i<lines.length;i++){
  let v=lines[i],rx=/^(?:dia chi|dia diem|tai|venue|address|location)\s*[:–—-]?\s+/i,m=rx.exec(f[i]);if(m)v=strip(v.slice(m[0].length));
  else if(/^(?:dia chi|dia diem|tai|venue|address|location)\s*[:–—-]?\s*$/.test(f[i])){v="";m=true;}
  else if(!loc.test(f[i])&&!/^(?:\d+\s*|so\s+\d+\s*)/.test(f[i]))continue;
  else if(!loc.test(f[i])&&!street.test(f[i]))continue;
  if(stop.test(fold(v)))continue;
  if(v && !m && !loc.test(fold(v))&&!street.test(fold(v)))continue;
  let parts=v?[v]:[];for(let j=i+1;j<=Math.min(lines.length-1,i+3);j++){
   const t=f[j];if(stop.test(t)||datesOn(lines[j]).length||timesOn(lines[j]).length)break;
   if(street.test(t)||loc.test(t)||/^(?:dia chi\s*[:–—-]?|so\s+\d|\d+[a-z]?\s+|tp\.?\s)/.test(t)){parts.push(strip(lines[j].replace(/^địa chỉ\s*:\s*/i,"")));continue}
   if(!parts.length){parts.push(lines[j]);continue}break;
  }
  let result=parts.filter(Boolean).join(", ").replace(/,\s*,/g,", ");if(result.length>3&&result.length<=160&&!stop.test(fold(result))){candidates.push({value:result,rank:score(lines,i)+(m?3:0)});i+=parts.length-(v?1:0)}
 }
 return choose(candidates);
}
export function parseInvitation(raw){
 const lines=String(raw||"").normalize("NFC").split(/\r?\n/).map(clean).filter(Boolean).slice(0,180);
 const dateCandidates=[],timeCandidates=[];
 for(let i=0;i<lines.length;i++){
  // OCR often wraps a complete date after "ngày" or "tháng".
  const chunks=[lines[i]];if(i+1<lines.length&&/(?:ngay|thang)\s*\d*\s*$/i.test(fold(lines[i])))chunks.push(lines[i]+" "+lines[i+1]);
  for(const chunk of chunks)for(const d of datesOn(chunk))dateCandidates.push({value:d,rank:score(lines,i)});
  for(const t of timesOn(lines[i]))timeCandidates.push({value:t,rank:score(lines,i)});
 }
 const date=choose(dateCandidates),time=choose(timeCandidates),title=couple(lines);
 let address="";for(const line of lines){for(const m of line.matchAll(/https:\/\/[^\s]+/gi)){try{address=safeMap(m[0].replace(/[.,;)]$/,""));if(address)break}catch{}}if(address)break}
 if(!address)address=venue(lines);
 return {title:title.length<=111?title:"",date,time,address,ambiguousDate:!date&&new Set(dateCandidates.map(x=>x.value)).size>1};
}
