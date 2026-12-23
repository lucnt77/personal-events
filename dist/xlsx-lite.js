// Minimal, bounded OOXML (.xlsx) reader/writer for tabular maintenance data.
// No executable macros, formulas, relationships to external resources, or network.
const enc=new TextEncoder(),dec=new TextDecoder("utf-8",{fatal:true});
const MB=1024*1024,MAX_FILE=12*MB,MAX_XML=24*MB,MAX_ROWS=5000,MAX_COLS=100;
const crcTable=Uint32Array.from({length:256},(_,i)=>{let x=i;for(let j=0;j<8;j++)x=x&1?0xedb88320^(x>>>1):x>>>1;return x>>>0});
export function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0}
const concat=parts=>{const a=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const p of parts){a.set(p,at);at+=p.length}return a};
const block=n=>new Uint8Array(n);
function view(b){return new DataView(b.buffer,b.byteOffset,b.byteLength)}
function header(n,fn){const b=block(n);fn(view(b));return b}
export function zipStored(files){
 const entries=[],central=[];let offset=0;
 for(const [name,value] of Object.entries(files)){
  const path=enc.encode(name),bytes=typeof value==="string"?enc.encode(value):value,crc=crc32(bytes);
  const local=header(30,v=>{v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint32(14,crc,true);v.setUint32(18,bytes.length,true);v.setUint32(22,bytes.length,true);v.setUint16(26,path.length,true)});
  const dir=header(46,v=>{v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);v.setUint16(6,20,true);v.setUint16(8,0x800,true);v.setUint32(16,crc,true);v.setUint32(20,bytes.length,true);v.setUint32(24,bytes.length,true);v.setUint16(28,path.length,true);v.setUint32(42,offset,true)});
  entries.push(local,path,bytes);central.push(dir,path);offset+=local.length+path.length+bytes.length;
 }
 const c=concat(central),end=header(22,v=>{v.setUint32(0,0x06054b50,true);v.setUint16(8,central.length/2,true);v.setUint16(10,central.length/2,true);v.setUint32(12,c.length,true);v.setUint32(16,offset,true)});
 return concat([...entries,c,end]);
}
export function openZip(input){
 const bytes=input instanceof Uint8Array?input:new Uint8Array(input),v=view(bytes);
 if(bytes.length>MAX_FILE||bytes.length<22)throw Error("File Excel tối đa 12 MB hoặc không hợp lệ.");
 let e=-1;for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(v.getUint32(i,true)===0x06054b50&&i+22+v.getUint16(i+20,true)===bytes.length){e=i;break}
 if(e<0||v.getUint16(e+4,true)||v.getUint16(e+6,true))throw Error("Không đọc được file .xlsx (không hỗ trợ file mã hóa hoặc .xls).");
 const count=v.getUint16(e+10,true),size=v.getUint32(e+12,true),start=v.getUint32(e+16,true);
 if(count>512||start+size>e)throw Error("Cấu trúc file Excel không hợp lệ.");
 const entries=new Map();let at=start;
 for(let i=0;i<count;i++){
  if(at+46>start+size||v.getUint32(at,true)!==0x02014b50)throw Error("File Excel bị lỗi.");
  const flags=v.getUint16(at+8,true),method=v.getUint16(at+10,true),crc=v.getUint32(at+16,true),compressed=v.getUint32(at+20,true),length=v.getUint32(at+24,true),nl=v.getUint16(at+28,true),el=v.getUint16(at+30,true),cl=v.getUint16(at+32,true),off=v.getUint32(at+42,true);
  if(at+46+nl+el+cl>start+size)throw Error("File Excel bị lỗi.");
  const name=dec.decode(bytes.subarray(at+46,at+46+nl));if(entries.has(name))throw Error("File Excel có mục trùng.");
  entries.set(name,{flags,method,crc,compressed,length,off});at+=46+nl+el+cl;
 }
 let total=0;
 return {has:name=>entries.has(name),async read(name){
  const r=entries.get(name);if(!r)throw Error("Thiếu thành phần "+name);
  if((r.flags&1)||![0,8].includes(r.method)||r.length>MAX_XML||(total+=r.length)>40*MB)throw Error("File Excel mã hóa hoặc quá lớn.");
  if(r.off+30>start||v.getUint32(r.off,true)!==0x04034b50)throw Error("File Excel bị lỗi.");
  const a=r.off+30+v.getUint16(r.off+26,true)+v.getUint16(r.off+28,true);if(a+r.compressed>start)throw Error("File Excel bị lỗi.");
  let result=bytes.subarray(a,a+r.compressed);
  if(r.method===8){
   const reader=new Blob([result]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(),parts=[];let length=0;
   try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>r.length||length>MAX_XML){await reader.cancel();throw Error("File Excel giải nén quá lớn.")}parts.push(value)}}finally{reader.releaseLock()}
   result=concat(parts);
  }
  if(result.length!==r.length||crc32(result)!==r.crc)throw Error("File Excel bị lỗi.");
  return dec.decode(result);
 }};
}
const esc=v=>String(v??"").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]));
const col=n=>{let a="";for(n++;n>0;n=Math.floor((n-1)/26))a=String.fromCharCode(65+(n-1)%26)+a;return a};
const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships',pack='http://schemas.openxmlformats.org/package/2006/relationships';
export function makeXlsx(rows,{sheetName="Lich_su",widths=[28,24,16,18,48,17,17,17,17]}={}){
 if(!rows.length||rows.length>MAX_ROWS+1)throw Error("Chỉ xuất tối đa 5.000 dòng mỗi file. Chọn một xe để xuất.");
 let sheet=xml+'<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join("")+'</cols><sheetData>';
 rows.forEach((row,i)=>{sheet+='<row r="'+(i+1)+'">'+row.map((value,j)=>{const ref=col(j)+(i+1),s=i===0?' s="1"':"";return value==null||value===""?'<c r="'+ref+'"'+s+'/>':typeof value==="number"&&Number.isFinite(value)?'<c r="'+ref+'"'+s+'><v>'+value+'</v></c>':'<c r="'+ref+'" t="inlineStr"'+s+'><is><t xml:space="preserve">'+esc(value)+'</t></is></c>'}).join("")+'</row>'});
 sheet+='</sheetData><autoFilter ref="A1:'+col(rows[0].length-1)+rows.length+'"/></worksheet>';
 return zipStored({
  "[Content_Types].xml":xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
  "_rels/.rels":xml+'<Relationships xmlns="'+pack+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  "xl/workbook.xml":xml+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets><sheet name="'+esc(sheetName)+'" sheetId="1" r:id="rId1"/></sheets></workbook>',
  "xl/_rels/workbook.xml.rels":xml+'<Relationships xmlns="'+pack+'"><Relationship Id="rId1" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>',
  "xl/styles.xml":xml+'<styleSheet xmlns="'+ns+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF217460"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
  "xl/worksheets/sheet1.xml":sheet
 });
}
function parseXml(text){if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error("File Excel chứa XML không được hỗ trợ.");const doc=new DOMParser().parseFromString(text,"application/xml");if(doc.getElementsByTagName("parsererror").length)throw Error("XML Excel không hợp lệ.");return doc}
const tags=(el,name)=>Array.from(el.getElementsByTagNameNS("*",name));
const textOf=(node,name)=>tags(node,name)[0]?.textContent??"";
function targetPath(raw){if(!raw||/[:\\?#]|%[0-9a-f]{2}/i.test(raw))throw Error("Đường dẫn sheet không hợp lệ.");const path=raw.startsWith("/")?raw.slice(1):"xl/"+raw;const out=[];for(const p of path.split("/")){if(p===".."){if(!out.length)throw Error("Đường dẫn sheet không hợp lệ.");out.pop()}else if(p&&p!==".")out.push(p)}if(out[0]!=="xl")throw Error("Sheet không hợp lệ.");return out.join("/")}
export async function readXlsx(input){
 const zip=openZip(input),book=parseXml(await zip.read("xl/workbook.xml")),rels=parseXml(await zip.read("xl/_rels/workbook.xml.rels"));
 const relationships=new Map(tags(rels,"Relationship").filter(x=>x.getAttribute("TargetMode")!=="External").map(x=>[x.getAttribute("Id"),x]));
 const sheets=tags(book,"sheet").map(s=>{const id=s.getAttributeNS(rel,"id")||s.getAttribute("r:id"),r=relationships.get(id);return r?.getAttribute("Type")?.endsWith("/worksheet")?{name:s.getAttribute("name"),path:targetPath(r.getAttribute("Target"))}:null}).filter(Boolean);
 const date1904=["1","true"].includes(tags(book,"workbookPr")[0]?.getAttribute("date1904"));
 let shared=[];
 if(zip.has("xl/sharedStrings.xml")){const strings=parseXml(await zip.read("xl/sharedStrings.xml"));shared=tags(strings,"si").map(x=>tags(x,"t").map(t=>t.textContent).join(""));}
 if(!sheets.length)throw Error("Không có sheet dữ liệu.");
 const cache=new Map();
 return {sheets:sheets.map(s=>s.name),date1904,async readSheet(index){
  if(cache.has(index))return cache.get(index);
  const s=sheets[index];if(!s)throw Error("Chọn sheet.");
  const doc=parseXml(await zip.read(s.path)),nodes=tags(doc,"row");if(nodes.length>MAX_ROWS+1)throw Error("Tối đa 5.000 dòng mỗi sheet.");
  const result=nodes.map((r,i)=>{
   const cells=[];let next=0;
   for(const c of Array.from(r.children).filter(x=>x.localName==="c")){
    const addr=c.getAttribute("r"),match=addr?.match(/^([A-Z]+)\d+$/i);let j=match?Array.from(match[1].toUpperCase()).reduce((n,k)=>n*26+k.charCodeAt(0)-64,0)-1:next;next=j+1;if(j>=MAX_COLS||j<0)continue;
    const type=c.getAttribute("t"),raw=textOf(c,"v");if(tags(c,"f").length){cells[j]={formula:true};continue}
    if(type==="inlineStr")cells[j]=tags(c,"t").map(t=>t.textContent).join("");
    else if(type==="s")cells[j]=shared[Number(raw)]??"";
    else if(type==="e"||type==="b")cells[j]={invalid:true};
    else if(type==="str"||type==="d")cells[j]=raw;
    else cells[j]=raw===""?"":Number.isFinite(Number(raw))?Number(raw):raw;
   }
   return {number:Number(r.getAttribute("r"))||i+1,cells};
  });cache.set(index,result);return result;
 }};
}
