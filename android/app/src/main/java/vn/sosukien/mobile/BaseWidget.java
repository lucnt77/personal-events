package vn.sosukien.mobile;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

abstract class BaseWidget extends AppWidgetProvider {
    static final int[] ROWS={R.id.widget_row1,R.id.widget_row2,R.id.widget_row3,R.id.widget_row4};
    abstract String kind();
    static void refreshAll(Context c){
        AppWidgetManager m=AppWidgetManager.getInstance(c);
        for(BaseWidget w:new BaseWidget[]{new CountdownWidget(),new AgendaWidget(),new LunarWidget(),new VehicleWidget()})
            w.onUpdate(c,m,m.getAppWidgetIds(new ComponentName(c,w.getClass())));
    }
    @Override public void onUpdate(Context c,AppWidgetManager m,int[] ids){for(int id:ids)render(c,m,id);}
    @Override public void onAppWidgetOptionsChanged(Context c,AppWidgetManager m,int id,Bundle options){render(c,m,id);}
    static PendingIntent open(Context c,int id,String route,int row){
        Intent intent=new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP);
        intent.setAction("vn.sosukien.mobile.WIDGET_OPEN."+id+"."+row);intent.putExtra("route",route);
        return PendingIntent.getActivity(c,id*7+row,intent,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    }
    static String fmt(String d){return d.length()==10?d.substring(8,10)+"/"+d.substring(5,7):d;}
    static String distance(JSONObject item){
        if(item.optString("status").equals("ongoing"))return item.optInt("remaining")==0?"Kết thúc hôm nay":"Đang diễn ra · còn "+item.optInt("remaining")+" ngày";
        int days=item.optInt("days");return days==0?"Hôm nay":"Còn "+days+" ngày";
    }
    static String partStatus(JSONObject p){
        switch(p.optString("status")){case "overdue":return "Quá hạn";case "due":return "Đến hạn";case "soon":return "Sắp đến hạn";default:return "Chưa đến hạn";}
    }
    void render(Context c,AppWidgetManager m,int widgetId){
        String k=kind(),route=k.equals("vehicles")?"vehicles":"calendar";
        boolean dark=WidgetStore.dark(c);
        int fg=Color.parseColor(dark?"#FFFFFF":"#185C4A"),sub=Color.parseColor(dark?"#CDE7D8":"#456557");
        RemoteViews v=new RemoteViews(c.getPackageName(),R.layout.widget_cards);
        v.setInt(R.id.widget_root,"setBackgroundResource",dark?R.drawable.widget_dark:R.drawable.widget_mint);
        v.setTextColor(R.id.widget_header,fg);v.setTextColor(R.id.widget_big,fg);v.setTextColor(R.id.widget_sub,sub);v.setTextColor(R.id.widget_footer,sub);
        for(int row:ROWS){v.setViewVisibility(row,View.GONE);v.setTextColor(row,fg);}
        for(int x:new int[]{R.id.widget_root,R.id.widget_header,R.id.widget_big,R.id.widget_sub,R.id.widget_footer})v.setOnClickPendingIntent(x,open(c,widgetId,route,0));
        String header=k.equals("countdown")?"SỰ KIỆN TIẾP THEO":k.equals("agenda")?"SỰ KIỆN SẮP TỚI":k.equals("lunar")?"LỊCH ÂM DƯƠNG":"BẢO DƯỠNG XE";
        v.setTextViewText(R.id.widget_header,header);v.setViewVisibility(R.id.widget_big,View.GONE);v.setViewVisibility(R.id.widget_sub,View.VISIBLE);
        JSONObject data=WidgetStore.read(c,k.equals("vehicles")?"vehicles":"events"),day=WidgetStore.day(data);
        v.setTextViewText(R.id.widget_footer,"");
        if(day==null){
            v.setTextViewText(R.id.widget_sub,WidgetStore.enabled(c)?"Mở ứng dụng để đồng bộ":"Mở app → Cài đặt → Bật widget");
            m.updateAppWidget(widgetId,v);return;
        }
        String sync=data.optString("asOf");
        v.setTextViewText(R.id.widget_footer,"Đồng bộ "+fmt(sync));
        Bundle options=m.getAppWidgetOptions(widgetId);
        int height=options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT,110);
        int rows=height>=210?4:height>=165?3:height>=128?2:1;
        if(k.equals("lunar")){
            v.setViewVisibility(R.id.widget_big,View.VISIBLE);v.setTextViewText(R.id.widget_big,fmt(WidgetStore.today()));
            v.setTextViewText(R.id.widget_sub,day.optString("lunar",""));
        }else if(k.equals("countdown")){
            JSONArray events=day.optJSONArray("events");JSONObject e=events==null?null:events.optJSONObject(0);
            if(e==null)v.setTextViewText(R.id.widget_sub,"Không có sự kiện sắp tới");
            else{
                String r="event/"+e.optString("id");
                v.setViewVisibility(R.id.widget_big,View.VISIBLE);v.setTextViewText(R.id.widget_big,e.optString("status").equals("ongoing")?"Đang diễn ra":e.optInt("days")==0?"Hôm nay":e.optInt("days")+" ngày");
                v.setTextViewText(R.id.widget_sub,e.optString("title")+" · "+fmt(e.optString("start")));
                v.setOnClickPendingIntent(R.id.widget_big,open(c,widgetId,r,1));v.setOnClickPendingIntent(R.id.widget_sub,open(c,widgetId,r,1));v.setOnClickPendingIntent(R.id.widget_root,open(c,widgetId,r,1));
            }
        }else{
            boolean car=k.equals("vehicles");JSONArray list=day.optJSONArray(car?"parts":"events");
            v.setTextViewText(R.id.widget_sub,car?day.optInt("overdue")+" đến/quá hạn · "+day.optInt("soon")+" sắp đến hạn":fmt(WidgetStore.today())+" · "+day.optString("lunar"));
            if(list==null||list.length()==0)v.setTextViewText(R.id.widget_sub,car?"Chưa có lịch bảo dưỡng":"Không có sự kiện sắp tới");
            else for(int i=0;i<Math.min(rows,list.length());i++){
                JSONObject item=list.optJSONObject(i);if(item==null)continue;
                String line=car?item.optString("title")+" · "+item.optString("vehicle")+"\n"+partStatus(item)+" · "+item.optString("detail"):item.optString("title")+"\n"+fmt(item.optString("start"))+" · "+distance(item);
                v.setViewVisibility(ROWS[i],View.VISIBLE);v.setTextViewText(ROWS[i],line);
                if(car&&(item.optString("status").equals("overdue")||item.optString("status").equals("due")))v.setTextColor(ROWS[i],Color.parseColor(dark?"#FFD2C4":"#A43E32"));
                v.setOnClickPendingIntent(ROWS[i],open(c,widgetId,(car?"part/":"event/")+item.optString("id"),i+2));
            }
        }
        m.updateAppWidget(widgetId,v);
    }
}
