import {parseTable,MAX_IMPORT} from "./travel-import-core.js";
import {readXlsx,openZip} from "./xlsx-lite.js";
import {prepareInvitation,recognizeInvitation} from "./invitation-ocr.js";
const limit=(v,max=MAX_IMPORT)=>{if(v.length>max)throw Error("Tài liệu quá dài; hãy chia nhỏ.");if(!v.trim())throw Error("Không tìm thấy văn bản trong tài liệu.");return v};
export function docxText(xml){
 if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error("XML tài liệu không được hỗ trợ.");
 // Word main document only, no external relationships, macros or embedded files.
 const doc=new DOMParser().parseFromString(xml,"application/xml");if(doc.getElementsByTagName("parsererror").length)throw Error("Word XML không hợp lệ.");
 const ns="http://schemas.openxmlformats.org/wordprocessingml/2006/main",body=doc.getElementsByTagNameNS(ns,"body")[0];
 if(!body)throw Error("Không tìm thấy nội dung Word.");
 const texts=el=>Array.from(el.getElementsByTagNameNS(ns,"t")).map(n=>n.textContent).join("");
 const out=[];for(const node of body.children){
  if(node.localName==="p")out.push(texts(node));
  else if(node.localName==="tbl"){for(const tr of Array.from(node.children).filter(n=>n.localName==="tr"))out.push(Array.from(tr.children).filter(n=>n.localName==="tc").map(tc=>Array.from(tc.children).filter(n=>n.localName==="p").map(texts).join(" / ")).join("\t"))}
 }
 return limit(out.join("\n"))
}
export async function pdfText(file,{signal,onProgress=()=>{}}={}){
 if(file.size>12*1024*1024)throw Error("PDF tối đa 12 MB.");
 const pdf=await import("./pdf/pdf.min.mjs");
 pdf.GlobalWorkerOptions.workerSrc=new URL("./pdf/pdf.worker.min.mjs",import.meta.url).href;
 const task=pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,enableXfa:false,disableFontFace:true,useSystemFonts:false,useWasm:false,cMapUrl:new URL("./pdf/cmaps/",import.meta.url).href,cMapPacked:true,standardFontDataUrl:new URL("./pdf/standard_fonts/",import.meta.url).href});
 const abort=()=>task.destroy().catch(()=>{});signal?.addEventListener("abort",abort,{once:true});if(signal?.aborted)abort();
 try{const doc=await task.promise;if(doc.numPages>30)throw Error("PDF tối đa 30 trang mỗi lần nhập.");let out="";
  for(let page=1;page<=doc.numPages;page++){if(signal?.aborted)throw new DOMException("Aborted","AbortError");const p=await doc.getPage(page),content=await p.getTextContent();out+="\nTrang "+page+"\n"+content.items.filter(x=>typeof x.str==="string").map(x=>x.str+(x.hasEOL?"\n":" ")).join("")+"\n";if(out.length>MAX_IMPORT)throw Error("PDF quá dài.");p.cleanup();onProgress(Math.round(page/doc.numPages*100))}
  // No text = scanned PDF: do not pretend page numbers are content.
  if(!out.replace(/Trang \d+/g,"").trim())throw Error("PDF ảnh scan không có lớp chữ. Hãy chụp/xuất từng trang thành ảnh rồi chọn ảnh để OCR.");
  return limit(out);
 }finally{signal?.removeEventListener("abort",abort);await task.destroy().catch(()=>{})}
}
export async function readImportFile(file,{signal,onProgress=()=>{}}={}){
 if(!file||!file.size)throw Error("Chọn file lịch trình.");
 const ext=file.name.split(".").at(-1).toLowerCase();
 if(["jpg","jpeg","png","webp"].includes(ext)){if(file.size>40e6)throw Error("Ảnh tối đa 40 MB.");const image=await prepareInvitation(file),r=await recognizeInvitation(image,{signal,onProgress});return {kind:"text",text:limit(r.text),label:file.name+" · OCR (kiểm tra lại chữ)"}}
 if(file.size>12*1024*1024)throw Error("File tối đa 12 MB.");
 if(ext==="xlsx"){const book=await readXlsx(await file.arrayBuffer());return {kind:"workbook",book,label:file.name}}
 if(ext==="docx"){const zip=openZip(await file.arrayBuffer());return {kind:"text",text:docxText(await zip.read("word/document.xml")),label:file.name}}
 if(ext==="pdf"){return {kind:"text",text:await pdfText(file,{signal,onProgress}),label:file.name}}
 if(["csv","tsv","txt","md"].includes(ext)){
  if(file.size>1e6)throw Error("File văn bản tối đa 1 MB.");
  const raw=limit(new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer()));
  if(ext==="csv"||ext==="tsv")return {kind:"table",rows:parseTable(raw,ext==="tsv"?"\t":null),label:file.name};
  return {kind:"text",text:raw,label:file.name}
 }
 throw Error("Chọn .xlsx, .csv, .tsv, .docx, .pdf, .txt, .md, .jpg, .png hoặc .webp. File .xls/.doc cũ cần lưu lại dạng mới.")
}
