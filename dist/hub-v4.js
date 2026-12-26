import {escapeHTML as h,validDate,dayDiff,addDays} from "./core.js";
import {addMonths} from "./maintenance-core.js";
import {zipStored} from "./xlsx-lite.js";
import {nativeSaveBlob,nativeWidget,nativePost} from "./widget-bridge.js";
export const HUB="personal_hub_records",TRASH="personal_trash";
export const SECTIONS={assets:["asset","Tài sản & bảo hành"],debts:["debt","Sổ công nợ"],expenses:["expense","Chi phí định kỳ"],shops:["shop","Cửa hàng sửa chữa"]};
const money=n=>Number(n||0).toLocaleString("vi-VN")+" ₫";
const fields={
 asset:[["name","Tên tài sản","text",true],["category","Nhóm tài sản"],["purchase","Ngày mua","date"],["price","Giá mua","number"],["due","Hết hạn bảo hành","date"],["serial","Serial / mã tài sản"],["vendor","Nơi mua"],["notes","Ghi chú"]],
 debt:[["name","Người / đơn vị","text",true],["direction","Loại công nợ","select",true,[["receivable","Cho vay / cần thu"],["payable","Đi vay / cần trả"]]],["price","Số tiền gốc","number",true],["paid","Đã thanh toán","number"],["purchase","Ngày phát sinh","date",true],["due","Hạn thanh toán","date"],["notes","Ghi chú"]],
 expense:[["name","Tên khoản chi","text",true],["category","Nhóm chi phí"],["price","Số tiền mỗi kỳ","number",true],["due","Ngày đến hạn tiếp theo","date",true],["cycle","Chu kỳ","select",true,[["month","Hàng tháng"],["quarter","Hàng quý"],["year","Hàng năm"],["week","Hàng tuần"]]],["notes","Ghi chú"]],
 shop:[["name","Tên cửa hàng","text",true],["phone","Điện thoại","tel"],["address","Địa chỉ"],["map","Google Maps / địa chỉ"],["notes","Ghi chú"]]
};
export function nextExpense(date,cycle){return cycle==="week"?addDays(date,7):addMonths(date,cycle==="year"?12:cycle==="quarter"?3:1)}
export function checkedHub(kind,input){
 const d={};for(const [key,label,type="text",required,options] of fields[kind]){
  const raw=String(input[key]??"").trim();if(required&&!raw)throw Error("Nhập "+label+".");
  if(type==="number"){if(raw!==""&&(!Number.isSafeInteger(Number(raw))||Number(raw)<0||Number(raw)>1000000000000))throw Error(label+" không hợp lệ.");d[key]=raw===""?null:Number(raw)}
  else if(type==="date"){if(raw&&!validDate(raw))throw Error(label+" không hợp lệ.");d[key]=raw||null}
  else{if(raw.length>2000||options&&!options.some(x=>x[0]===raw))throw Error(label+" không hợp lệ.");d[key]=raw}
 }
 if(kind==="debt"&&(d.paid||0)>d.price)throw Error("Đã thanh toán không được lớn hơn số tiền gốc.");
 if(kind==="asset"&&d.purchase&&d.due&&d.due<d.purchase)throw Error("Hạn bảo hành trước ngày mua.");
 return d
}
export function dueText(date,today){if(!date)return "Chưa đặt hạn";const n=dayDiff(date,today);return n<0?"Quá "+(-n)+" ngày":n===0?"Hôm nay":"Còn "+n+" ngày"}
function mapURL(value){if(!value)return "";try{const u=new URL(value);if(u.protocol==="https:"&&["maps.google.com","www.google.com","maps.app.goo.gl","goo.gl"].includes(u.hostname))return u.href}catch{}return "https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(value)}
export function mountHub(root,{view,cloud,today,toast}){
 const section=SECTIONS[view];let rows=[],busy=false,editing=null;
 const connected=()=>root.isConnected;
 if(!cloud?.user||!cloud.sync.ready){root.innerHTML='<section class="panel settings-card"><h2>'+h(section?.[1]||"Thùng rác")+'</h2><p>Đăng nhập và chạy migration v4.0 trong Supabase SQL Editor để sử dụng.</p><a class="secondary" href="migration-v4.0.sql" download>Tải migration v4.0</a></section>';return}
 const kind=section?.[0];
 function render(){
 if(!connected())return;
 if(view==="trash"){root.innerHTML='<div class="heading"><div><h1>Thùng rác</h1><p>Khôi phục bản ghi đã xóa. Không tự xóa vĩnh viễn.</p></div><button class="secondary" data-hub="reload">Đồng bộ</button></div><section class="panel">'+(rows.length?rows.map(r=>'<div class="hub-row"><div><strong>'+h(r.snapshot?.title||r.snapshot?.part||r.snapshot?.name||r.snapshot?.data?.name||r.source_table==="personal_vault_records"&&"Mật khẩu đã mã hóa"||"Bản ghi")+'</strong><small>'+h(r.deleted_at?.slice(0,10))+(r.after_revision!=null?(r.snapshot?.kind==="trip"?" · Phiên bản chuyến đi trước khi xóa":" · Lịch sử sửa chữa"):"")+'</small></div><button class="secondary" data-hub="restore" data-id="'+h(r.id)+'">Khôi phục</button></div>').join(""):'<div class="empty">Thùng rác trống.</div>')+'</section>';return}
 const list=rows.filter(r=>r.kind===kind).sort((a,b)=>(a.data.due||"9999").localeCompare(b.data.due||"9999")||String(a.data.name).localeCompare(String(b.data.name),"vi"));
 const summary=kind==="debt"?'<div class="wedding-stats">'+["receivable","payable"].map(dir=>'<div class="panel"><small>'+(dir==="receivable"?"Cần thu":"Cần trả")+'</small><strong>'+money(list.filter(r=>r.data.direction===dir).reduce((s,r)=>s+r.data.price-(r.data.paid||0),0))+'</strong></div>').join("")+'</div>':kind==="expense"?'<div class="wedding-stats"><div class="panel"><small>Chi phí dự kiến / tháng (quy đổi)</small><strong>'+money(Math.round(list.reduce((s,r)=>s+r.data.price*(r.data.cycle==="year"?1/12:r.data.cycle==="quarter"?1/3:r.data.cycle==="week"?52/12:1),0)))+'</strong></div></div>':"";
 root.innerHTML='<div class="heading"><h1>'+h(section[1])+'</h1><button class="primary" data-hub="new">＋ Thêm mới</button></div>'+summary+'<section class="panel">'+(list.length?list.map(r=>{const d=r.data;return '<article class="hub-row"><div><strong>'+h(d.name)+'</strong><small>'+h(kind==="shop"?[d.phone,d.address].filter(Boolean).join(" · "):kind==="debt"?(d.direction==="receivable"?"Cần thu ":"Cần trả ")+money(d.price-(d.paid||0)):kind==="asset"?[d.category,money(d.price),d.serial].filter(Boolean).join(" · "):money(d.price)+" / "+({month:"tháng",quarter:"quý",year:"năm",week:"tuần"}[d.cycle]||""))+'</small>'+(d.due?'<small>'+h(d.due)+' · '+h(kind==="debt"&&d.paid===d.price?"Đã tất toán":dueText(d.due,today()))+'</small>':"")+(d.notes?'<small>'+h(d.notes)+'</small>':"")+'</div><div class="hub-actions">'+(kind==="shop"&&(d.map||d.address)?'<a class="secondary" href="'+h(mapURL(d.map||d.address))+'" target="_blank" rel="noopener">Bản đồ</a>':"")+(kind==="expense"?'<button class="secondary" data-hub="paid" data-id="'+h(r.id)+'">Đã trả kỳ này</button>':"")+'<button class="secondary" data-hub="edit" data-id="'+h(r.id)+'">Chi tiết</button></div></article>'}).join(""):'<div class="empty">Chưa có bản ghi.</div>')+'</section>';
 }
 async function load(){busy=true;root.innerHTML='<div class="panel empty">Đang tải…</div>';try{rows=await cloud.tableList(view==="trash"?TRASH:HUB);render()}catch(e){root.innerHTML='<div class="error-banner">'+h(e.message)+' <button data-hub="reload">Thử lại</button></div>'}finally{busy=false}}
 function editor(r){editing=r;const d=document.createElement("dialog");d.className="hub-dialog";d.innerHTML='<form id="hubForm"><div class="modal-head"><h2>'+h(r?"Chỉnh sửa":"Thêm mới")+'</h2><button type="button" class="icon-btn" data-hub="close">×</button></div>'+fields[kind].map(([key,label,type="text",required,opts])=>'<div class="field"><label>'+h(label)+'</label>'+(opts?'<select name="'+key+'">'+opts.map(([v,l])=>'<option value="'+v+'" '+(r?.data[key]===v?"selected":"")+'>'+h(l)+'</option>').join("")+'</select>':key==="notes"?'<textarea name="'+key+'" maxlength="2000">'+h(r?.data[key]||"")+'</textarea>':'<input name="'+key+'" type="'+type+'" '+(required?"required":"")+' '+(type==="number"?'min="0" max="1000000000000" step="1" inputmode="numeric"':'maxlength="2000"')+' value="'+h(r?.data[key]??"")+'">')+'</div>').join("")+'<div class="modal-footer">'+(r?'<button type="button" class="danger" data-hub="delete">Xóa</button>':"")+'<div class="spacer"></div><button type="submit" class="primary">Lưu</button></div></form>';root.append(d);d.showModal();d.addEventListener("close",()=>d.remove(),{once:true})}
 function put(r){rows=[...rows.filter(x=>x.id!==r.id),r]}
 root.addEventListener("click",async e=>{const b=e.target.closest("[data-hub]");if(!b||busy)return;const a=b.dataset.hub,r=rows.find(x=>x.id===b.dataset.id);try{
 if(a==="reload")return await load();if(a==="new")return editor(null);if(a==="edit")return editor(r);if(a==="close")return b.closest("dialog").close();
 busy=true;if(a==="restore"&&r&&confirm("Khôi phục bản ghi này?")){await cloud.sync.restore(r);rows=rows.filter(x=>x.id!==r.id);toast("Đã khôi phục.");render()}
 else if(a==="delete"&&editing&&confirm("Chuyển vào thùng rác?")){await cloud.tableDelete(HUB,editing.id,editing.revision);rows=rows.filter(x=>x.id!==editing.id);toast("Đã chuyển vào thùng rác.");render()}
 else if(a==="paid"&&r&&confirm("Ghi đã thanh toán "+money(r.data.price)+" và chuyển sang kỳ tiếp theo?")){const data={...r.data,payments:[...(r.data.payments||[]),{date:today(),due:r.data.due,price:r.data.price}],due:nextExpense(r.data.due,r.data.cycle)};put(await cloud.tableUpdate(HUB,r.id,r.revision,{data}));toast("Đã ghi thanh toán.");render()}
 }catch(err){toast(err.message,true)}finally{busy=false}});
 root.addEventListener("submit",async e=>{if(e.target.id!=="hubForm")return;e.preventDefault();if(busy)return;busy=true;try{const data={...editing?.data,...checkedHub(kind,Object.fromEntries(new FormData(e.target)))};put(editing?await cloud.tableUpdate(HUB,editing.id,editing.revision,{data}):await cloud.tableInsert(HUB,{kind,data}));toast(cloud.sync.pending?"Đã lưu trên thiết bị, chờ đồng bộ.":"Đã lưu.");render()}catch(err){toast(err.message,true)}finally{busy=false}});
 load()
}
export function v4Settings(cloud){
 const ready=!!cloud?.user&&cloud.sync.ready;
 return '<section class="panel settings-card"><h2>v4.1 · Đồng bộ & sao lưu</h2>'+(!ready?'<p>Chạy migration bổ sung v4.0 để bật tính năng mới. Dữ liệu v3.11 không bị xóa.</p><a class="secondary" href="migration-v4.0.sql" download>Migration v4.0</a> <button class="secondary" data-action="copy-v4-sql">Sao chép SQL</button>':'<p>'+h(cloud.sync.offline?"Offline · ":"")+cloud.sync.pending+' thay đổi chờ đồng bộ.</p>'+(cloud.sync.error?'<div class="error-banner">'+h(cloud.sync.error)+' · Không ghi đè dữ liệu máy chủ.</div>':"")+'<div class="settings-buttons"><button class="primary" data-action="backup-v4">Sao lưu toàn bộ ZIP</button><button class="secondary" data-go="trash">Thùng rác</button><button class="secondary" data-action="sync">Đồng bộ ngay</button>'+(cloud.sync.pending?'<button class="danger" data-action="discard-v4">Bỏ thay đổi chờ</button>':"")+'</div><p>ZIP gồm dữ liệu, ảnh thiệp, mật khẩu đã mã hóa và thùng rác. Không có khóa ký APK, phiên đăng nhập hay master password. Giữ ZIP riêng tư.</p><p>Offline dùng bộ nhớ riêng theo tài khoản; mật khẩu và ảnh cần Internet. Không đăng xuất khi còn thay đổi chờ.</p>')+'</section><section class="panel settings-card"><h2>Sổ du lịch v4.1</h2><p>Chạy migration v4.1 sau v4.0 để thêm chuyến đi, giữ nguyên dữ liệu hiện tại.</p><div class="settings-buttons"><a class="secondary" href="migration-v4.1.sql" download>Migration v4.1</a><button class="secondary" data-action="copy-v41-sql">Sao chép SQL</button><button class="secondary" data-go="travel">Mở Sổ du lịch</button></div></section>'+(nativeWidget()?'<section class="panel settings-card"><h2>Bảo mật & thông báo Android</h2><p>Khóa ứng dụng bằng sinh trắc học hoặc mã khóa màn hình; kho mật khẩu vẫn cần master password.</p><button class="secondary" data-action="biometric-v4">Thiết lập khóa ứng dụng</button><button class="secondary" data-action="reminders-v4">Bật / tắt thông báo nền</button><p>Thông báo nền có thể trễ do chế độ tiết kiệm pin Android.</p></section>':"")
}
export async function backupV4(cloud,today){
 if(!cloud.sync.ready)throw Error("Cần migration v4.0.");
 const tables=["personal_events","personal_vehicles","personal_maintenance",HUB,TRASH,"personal_vault_profiles","personal_vault_records"];
 await cloud.sync.flush();if(cloud.sync.pending||cloud.sync.offline)throw Error("Cần đồng bộ thành công trước khi sao lưu đầy đủ.");
 const data={},files={},enc=new TextEncoder();
 for(const table of tables){data[table]=table==="personal_events"?await cloud.rawList():await cloud.rawTableList(table);files["data/"+table+".json"]=enc.encode(JSON.stringify(data[table],null,2))}
 if(cloud.sync.pending||cloud.sync.offline)throw Error("Đồng bộ thay đổi trước khi xuất.");
 const paths=new Set([...data.personal_events,...data.personal_trash.filter(r=>r.source_table==="personal_events").map(r=>r.snapshot)].map(e=>e.invitation_path).filter(Boolean));
 let size=0;for(const path of paths){const blob=await cloud.downloadInvitation(path);size+=blob.size;if(size>100*1024*1024)throw Error("Ảnh thiệp vượt 100 MB; sao lưu riêng theo từng đợt.");files["invitations/"+path.split("/").pop()]=new Uint8Array(await blob.arrayBuffer())}
 files["preferences.json"]=enc.encode(JSON.stringify({dashboard:data.personal_hub_records.find(r=>r.kind==="dashboard")?.data.order??null},null,2));
 files["manifest.json"]=enc.encode(JSON.stringify({version:"4.3.0",created_at:new Date().toISOString(),owner:cloud.user.id,tables:Object.fromEntries(tables.map(t=>[t,data[t].length])),images:paths.size,files:Object.keys(files)},null,2));
 const bytes=zipStored(files);const blob=new Blob([bytes],{type:"application/zip"});const name="SoSuKien-backup-"+today+".zip";
 if(nativeWidget()){if(blob.size>16*1024*1024)throw Error("ZIP lớn hơn 16 MB. Mở website trên máy tính để sao lưu.");if(nativeSaveBlob(blob,name))return}
 const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
}
