import {orderedStops} from "./travel-core.js";
// Derive display-only indexes; no mutations to Supabase data or trip schema.
export function itineraryIndex(trip){
 const groups=new Map(),expenses=new Map(),stops=new Map();
 for(const s of orderedStops(trip)){stops.set(s.id,s);if(!groups.has(s.date))groups.set(s.date,[]);groups.get(s.date).push(s)}
 for(const e of trip.expenses){if(!e.stopId)continue;let entry=expenses.get(e.stopId);if(!entry){entry={total:0,items:[]};expenses.set(e.stopId,entry)}entry.total+=e.amount;entry.items.push(e)}
 return {groups,expenses,stops,dates:[...groups.keys()]};
}
export function defaultTripDay(trip,today,dates=itineraryIndex(trip).dates){
 if(!dates.length)return "all";
 if(today>=trip.start&&today<=trip.end)return dates.find(d=>d>=today)||dates.at(-1);
 return dates[0]
}
export function validTripDay(trip,day,today,dates=itineraryIndex(trip).dates){
 return day==="all"||dates.includes(day)?day:defaultTripDay(trip,today,dates)
}
export function tripCardStats(trip){
 return {total:trip.expenses.reduce((sum,e)=>sum+e.amount,0),visited:trip.stops.reduce((n,s)=>n+Number(!!s.visited),0)}
}
