// Installable app worker. Network-only: no Supabase responses, passwords,
// sessions, invitation images or private app pages are stored in CacheStorage.
self.addEventListener("install",event=>event.waitUntil(self.skipWaiting()));
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
self.addEventListener("fetch",event=>{
 if(event.request.method!=="GET"||event.request.mode!=="navigate"||!event.request.url.startsWith(self.registration.scope))return;
 event.respondWith(fetch(event.request).catch(()=>new Response(
  '<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sổ Sự Kiện</title><body style="margin:32px;font-family:system-ui;color:#185c4a"><h1>Chưa có kết nối</h1><p>Sổ Sự Kiện cần Internet để mở và đồng bộ dữ liệu. Kết nối lại rồi tải lại trang.</p><p><a href="./">Thử lại</a></p></body></html>',
  {status:503,headers:{"Content-Type":"text/html;charset=utf-8","Cache-Control":"no-store"}}
 )));
});
self.addEventListener("notificationclick",event=>{event.notification.close();event.waitUntil((async()=>{const url=new URL("./#calendar",self.registration.scope).href;for(const client of await self.clients.matchAll({type:"window",includeUncontrolled:true})){if(client.url.startsWith(self.registration.scope)){await client.focus();await client.navigate(url);return}}await self.clients.openWindow(url)})())});
