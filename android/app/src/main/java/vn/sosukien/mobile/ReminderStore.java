package vn.sosukien.mobile;
import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.HashSet;
import java.util.Set;

/** Device-only schedule: no names, images, account tokens or passwords. */
final class ReminderStore {
    private static SharedPreferences prefs(Context c){return c.getSharedPreferences("ssk_reminders_v40",Context.MODE_PRIVATE);}
    static boolean enabled(Context c){return prefs(c).getBoolean("enabled",false);}
    static void enabled(Context c,boolean enabled){prefs(c).edit().putBoolean("enabled",enabled).apply();}
    static synchronized void clear(Context c){prefs(c).edit().remove("items").remove("owner").remove("sent").remove("sentDate").commit();}
    static synchronized void save(Context c,JSONObject m){
        String owner=m.optString("owner");JSONArray items=m.optJSONArray("items");
        if(!owner.matches("[A-Za-z0-9_-]{1,64}")||items==null||items.length()>3000||items.toString().length()>750000)return;
        JSONArray safe=new JSONArray();String today=WidgetStore.today();
        for(int i=0;i<items.length();i++)try{
            JSONObject x=items.getJSONObject(i);String id=x.optString("id"),date=x.optString("date"),time=x.optString("time");
            if(!id.matches("[A-Za-z0-9_:.-]{1,180}")||!date.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")||!time.matches("([01][0-9]|2[0-3]):[0-5][0-9]"))continue;
            LocalDate d=LocalDate.parse(date);if(d.isBefore(LocalDate.parse(today))||d.isAfter(LocalDate.parse(today).plusDays(90)))continue;
            safe.put(new JSONObject().put("id",id).put("date",date).put("time",time));
        }catch(Exception ignored){}
        SharedPreferences p=prefs(c);SharedPreferences.Editor e=p.edit();if(!owner.equals(p.getString("owner","")))e.remove("sent").remove("sentDate");
        e.putString("owner",owner).putString("items",safe.toString()).commit();
    }
    static synchronized int due(Context c){
        if(!enabled(c))return 0;SharedPreferences p=prefs(c);String today=WidgetStore.today();
        String time=LocalTime.now(ZoneId.of(WidgetStore.ZONE)).toString();Set<String> sent=today.equals(p.getString("sentDate",""))?new HashSet<>(p.getStringSet("sent",new HashSet<>())):new HashSet<>();
        int count=0;try{JSONArray rows=new JSONArray(p.getString("items","[]"));for(int i=0;i<rows.length();i++){
            JSONObject r=rows.getJSONObject(i);String id=r.getString("id");if(today.equals(r.getString("date"))&&time.compareTo(r.getString("time"))>=0&&sent.add(id))count++;
        }}catch(Exception ignored){}
        if(count>0)p.edit().putString("sentDate",today).putStringSet("sent",sent).commit();return count;
    }
}
