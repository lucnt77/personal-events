// All HTML modal dialogs, including dynamically created vehicle/vault dialogs,
// share the cancel path (and its busy guards). Never close on an inside click.
export function topDialog(doc=document){
 const open=Array.from(doc.querySelectorAll("dialog[open]"));
 return open.at(-1)||null;
}
export function cancelDialog(dialog){
 if(!dialog?.open)return false;
 if(typeof dialog.requestClose==="function")dialog.requestClose();
 else if(dialog.dispatchEvent(new Event("cancel",{cancelable:true}))&&dialog.open)dialog.close();
 return true;
}
export function outsideDialog(event,dialog){
 if(event.target!==dialog)return false;
 const r=dialog.getBoundingClientRect();
 return event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom;
}
export function installDialogDismiss(doc=document){
 let started=null;
 doc.addEventListener("pointerdown",e=>{
  const d=topDialog(doc);
  started=e.isPrimary!==false&&e.button===0&&d&&outsideDialog(e,d)?{dialog:d,id:e.pointerId}:null;
 },true);
 doc.addEventListener("pointercancel",()=>{started=null},true);
 doc.addEventListener("click",e=>{
  const previous=started;started=null;
  if(previous&&topDialog(doc)===previous.dialog&&outsideDialog(e,previous.dialog)){
   e.preventDefault();
   e.stopImmediatePropagation();
   cancelDialog(previous.dialog);
  }
 },true);
}
