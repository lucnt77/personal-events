export const DASHBOARD_OPTIONS=[
 ["total","Tổng sự kiện"],["month","Trong 30 ngày"],["wedding","Thống kê số đám cưới"],
 ["nearest","Sự kiện gần nhất"],["upcoming","Đang diễn ra & sắp tới"],
 ["reminders","Nhắc sự kiện"],["calendar","Lịch âm dương"],["categories","Theo danh mục"]
];
export function dashboardSelection(value){
 const valid=DASHBOARD_OPTIONS.map(([id])=>id);
 if(!Array.isArray(value))return valid;
 return valid.filter(id=>value.includes(id));
}
const prefKey=(owner,project)=>"so-su-kien.dashboard.v3.11:"+String(project||"device")+":"+String(owner||"local");
export function readDashboard(storage,owner,project){
 try{return dashboardSelection(JSON.parse(storage.getItem(prefKey(owner,project))))}catch{return dashboardSelection(null)}
}
export function writeDashboard(storage,owner,project,value){
 const selected=dashboardSelection(value);
 storage.setItem(prefKey(owner,project),JSON.stringify(selected));
 return selected;
}
