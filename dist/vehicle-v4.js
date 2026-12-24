import {dayDiff,addDays} from "./core.js";
import {repairEntries,maintenanceDue} from "./maintenance-core.js";
export function dailyKm(plans,vehicle,today){
 // Use only actual distinct dated readings; reject reverse or implausible readings.
 const map=new Map();for(const r of repairEntries(plans,vehicle.id)){if(r.date<=today&&Number.isFinite(Number(r.km)))map.set(r.date,Math.max(map.get(r.date)||0,Number(r.km)))}
 const points=[...map].sort((a,b)=>a[0].localeCompare(b[0]));
 if(points.length<2)return null;
 const latest=points.at(-1),first=points.find(x=>dayDiff(latest[0],x[0])<=365)||points[0],span=dayDiff(latest[0],first[0]),distance=latest[1]-first[1];
 if(span<7||distance<=0||points.some((p,i)=>i>0&&p[1]<points[i-1][1])||distance/span>1000)return null;
 return distance/span
}
export function predictReplacement(plan,vehicle,plans,today){
 const due=maintenanceDue(plan,vehicle,today),rate=dailyKm(plans,vehicle,today);
 const kmDate=due.remainingKm==null||!rate?null:addDays(today,Math.ceil(Math.max(0,due.remainingKm)/rate));
 const date=[due.date,kmDate].filter(Boolean).sort()[0]||null;
 return {date,kmDate,rate,due}
}
export function maintenanceCosts(plans,vehicleId,today,months=12){
 const rows=repairEntries(plans,vehicleId),buckets=[];let y=Number(today.slice(0,4)),m=Number(today.slice(5,7))-1;
 for(let i=months-1;i>=0;i--){const dt=new Date(Date.UTC(y,m-i,1)),key=dt.toISOString().slice(0,7),repairs=rows.filter(r=>r.date.startsWith(key));buckets.push({key,amount:repairs.reduce((s,r)=>s+(r.price??0),0),unknown:repairs.filter(r=>r.price==null).length,count:repairs.length})}return buckets
}
