// OCR runs within this origin using bundled, pinned Tesseract.js workers and
// language models. No cloud OCR request and no photo upload during recognition.
let enginePromise;
const asset=name=>new URL("./ocr/"+name,import.meta.url).href;
const readEngine=()=>enginePromise??=import("./ocr/tesseract.esm.min.js").catch(e=>{enginePromise=null;throw e});
export async function prepareInvitation(file){
 if(!file||!file.size||file.size>40_000_000||!file.type.startsWith("image/")&&!/\.(heic|heif|jpg|jpeg|png|webp)$/i.test(file.name||""))throw Error("Chọn ảnh hợp lệ, tối đa 40 MB.");
 // Decode and reduce large phone-camera photos, retaining the full visible card.
 let bitmap,url;
 try{
  if("createImageBitmap" in window)try{bitmap=await createImageBitmap(file,{imageOrientation:"from-image"})}catch{}
  if(!bitmap){url=URL.createObjectURL(file);bitmap=new Image();bitmap.src=url;await bitmap.decode();}
  const w=bitmap.width,h=bitmap.height;if(!w||!h||w*h>80_000_000)throw Error("Kích thước ảnh không hỗ trợ.");
  const scale=Math.min(1,2500/Math.max(w,h)),canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
  const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  // Re-encode photos to avoid metadata and oversized uploads; original content preserved.
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("Không thể xử lý ảnh.")),"image/jpeg",0.9));
  if(blob.size>6_000_000)throw Error("Ảnh quá lớn. Chọn ảnh nhỏ hơn.");
  return new File([blob],"thiep-cuoi.jpg",{type:"image/jpeg"});
 }catch(e){throw Error("Không đọc được ảnh. Hãy chọn JPEG, PNG hoặc WebP rõ nét.")}
 finally{bitmap?.close?.();if(url)URL.revokeObjectURL(url)}
}
export async function recognizeInvitation(file,{signal,onProgress=()=>{}}={}){
 let worker,aborted=false,timer;
 const stop=()=>{aborted=true;worker?.terminate().catch(()=>{})};
 const abortError=()=>new DOMException("Đã dừng nhận diện","AbortError");
 if(signal?.aborted)throw abortError();
 signal?.addEventListener("abort",stop,{once:true});
 const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{stop();reject(Error("Nhận diện quá lâu. Hãy thử ảnh rõ và nhỏ hơn."))},120000);signal?.addEventListener("abort",()=>reject(abortError()),{once:true})});
 const task=(async()=>{
  try{
   const {createWorker,PSM}=(await readEngine()).default;if(aborted)throw abortError();
   worker=await createWorker(["vie","eng"],1,{
    workerPath:asset("worker.min.js"),workerBlobURL:false,corePath:asset(""),langPath:asset("lang"),cacheMethod:"none",
    logger:m=>{if(!aborted)onProgress(m.status==="recognizing text"?Math.round(40+m.progress*60):Math.round(5+m.progress*30))},
    errorHandler:()=>{}
   });
   if(aborted)throw abortError();
   await worker.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT});
   let result=await worker.recognize(file);
   if(aborted)throw abortError();
   // For compact cards, the single-block fallback often restores full lines.
   if((result.data.text||"").trim().length<25){
    await worker.setParameters({tessedit_pageseg_mode:PSM.AUTO});
    result=await worker.recognize(file);
   }
   return {text:result.data.text||"",confidence:result.data.confidence};
  }finally{await worker?.terminate().catch(()=>{})}
 })();
 try{return await Promise.race([task,timeout])}finally{clearTimeout(timer);signal?.removeEventListener("abort",stop)}
}
