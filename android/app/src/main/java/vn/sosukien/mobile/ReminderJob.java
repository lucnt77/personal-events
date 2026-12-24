package vn.sosukien.mobile;
import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import org.json.JSONObject;
import org.json.JSONArray;

public final class ReminderJob extends JobService {
    private static final int ID=390;private static final int NOTIFY_ID=3900;
    static void configure(Context c){
        JobScheduler s=c.getSystemService(JobScheduler.class);
        if(!WidgetStore.reminders(c)&&!ReminderStore.enabled(c)){s.cancel(ID);c.getSystemService(NotificationManager.class).cancel(NOTIFY_ID);return;}
        JobInfo existing=s.getPendingJob(ID);if(existing==null||existing.getIntervalMillis()!=15*60*1000L)s.schedule(new JobInfo.Builder(ID,new ComponentName(c,ReminderJob.class)).setPeriodic(15*60*1000L).setPersisted(true).build());
    }
    @Override public boolean onStartJob(JobParameters params){
        BaseWidget.refreshAll(this);
        if((!WidgetStore.reminders(this)&&!ReminderStore.enabled(this))||(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED))return false;
        int precise=ReminderStore.due(this);
        JSONObject day=WidgetStore.day(WidgetStore.read(this,"events"));JSONArray reminders=day==null?null:day.optJSONArray("reminders");
        String today=WidgetStore.today();
        boolean legacy=!ReminderStore.enabled(this)&&reminders!=null&&reminders.length()>0&&!today.equals(WidgetStore.prefs(this).getString("sent",""));if(precise==0&&!legacy)return false;
        NotificationManager nm=getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("ssk_events","Nhắc sự kiện",NotificationManager.IMPORTANCE_DEFAULT));
        nm.notify(NOTIFY_ID,new Notification.Builder(this,"ssk_events").setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("Sổ Sự Kiện").setContentText("Có "+(precise>0?precise:reminders.length())+" sự kiện trong thời gian nhắc.").setVisibility(Notification.VISIBILITY_PRIVATE)
            .setContentIntent(BaseWidget.open(this,0,"calendar",0)).setAutoCancel(true).build());
        if(legacy)WidgetStore.prefs(this).edit().putString("sent",today).apply();return false;
    }
    @Override public boolean onStopJob(JobParameters p){return true;}
}
