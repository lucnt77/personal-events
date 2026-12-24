package vn.sosukien.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Downloads only the configured HTTPS Pages feed, validates hash, app ID, version and signer. */
final class AppUpdater {
    private static final long MAX_APK=100L*1024*1024;
    private final Activity host;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final String base;
    private volatile boolean closed,cancelled;
    private boolean checking,downloading,prompting,awaitingPermission;
    private long lastCheck;
    private int promptedVersion;
    private File readyFile;
    private AlertDialog activeDialog;
    AppUpdater(Activity host){
        this.host=host;
        String b="";
        try(InputStream in=host.getAssets().open("android-update-config.json")){
            JSONObject c=new JSONObject(new String(readLimited(in,16384),StandardCharsets.UTF_8));
            b=c.optString("baseUrl","").replaceAll("/+$","");
            URI u=new URI(b);
            if(!"https".equals(u.getScheme())||u.getHost()==null||u.getUserInfo()!=null||u.getQuery()!=null||u.getFragment()!=null||u.getPort()!=-1||u.getPath().contains(".."))b="";
        }catch(Exception ignored){b="";}
        base=b;
    }
    static byte[] readLimited(InputStream in,int limit)throws IOException{
        ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] buf=new byte[8192];int n;
        while((n=in.read(buf))!=-1){if(out.size()+n>limit)throw new IOException("Tệp quá lớn");out.write(buf,0,n);}
        return out.toByteArray();
    }
    private HttpURLConnection open(String path)throws Exception{
        HttpURLConnection c=(HttpURLConnection)new URL(base+path).openConnection();
        c.setInstanceFollowRedirects(false);c.setConnectTimeout(15000);c.setReadTimeout(30000);
        c.setUseCaches(false);c.setRequestProperty("Cache-Control","no-cache");
        if(c.getResponseCode()!=200){c.disconnect();throw new IOException("Không tải được bản cập nhật");}
        return c;
    }
    private long code(PackageInfo p){return Build.VERSION.SDK_INT>=28?p.getLongVersionCode():p.versionCode;}
    private int signFlags(){return Build.VERSION.SDK_INT>=28?PackageManager.GET_SIGNING_CERTIFICATES:PackageManager.GET_SIGNATURES;}
    private Signature[] signers(PackageInfo p){
        if(Build.VERSION.SDK_INT>=28)return p.signingInfo==null?null:p.signingInfo.getApkContentsSigners();
        return p.signatures;
    }
    private boolean live(){return !closed&&!host.isFinishing()&&!host.isDestroyed();}
    private void toast(String s){if(live())Toast.makeText(host,s,Toast.LENGTH_LONG).show();}
    void resume(){
        if(awaitingPermission){awaitingPermission=false;if(readyFile!=null&&host.getPackageManager().canRequestPackageInstalls())launchInstaller();else toast("Chưa cấp quyền cài bản cập nhật. Bạn có thể thử lại trong Cài đặt.");return;}
        check(false);
    }
    void check(boolean manual){
        if(!live()||checking||downloading||prompting)return;
        if(base.isEmpty()){if(manual)toast("Chưa cấu hình kênh cập nhật GitHub Pages. Hãy dùng APK có chữ ký cố định.");return;}
        if(!manual&&System.currentTimeMillis()-lastCheck<15*60*1000L)return;
        lastCheck=System.currentTimeMillis();checking=true;
        worker.submit(()->{
            try{
                HttpURLConnection c=open("/updates/latest.json?ts="+System.currentTimeMillis());
                JSONObject f;try(InputStream in=c.getInputStream()){f=new JSONObject(new String(readLimited(in,32768),StandardCharsets.UTF_8));}finally{c.disconnect();}
                int v=f.getInt("versionCode");String name=f.getString("versionName"),hash=f.getString("sha256");long size=f.getLong("size");String notes=f.optString("notes","Cải tiến và sửa lỗi.");
                if(!host.getPackageName().equals(f.getString("packageName"))||!name.matches("[0-9]+[.][0-9]+([.][0-9]+)?")||!hash.matches("[a-fA-F0-9]{64}")||size<=0||size>MAX_APK||v<=0||!"SoSuKien.apk".equals(f.getString("apk")))throw new IOException("Thông tin phiên bản không hợp lệ");
                long current=code(host.getPackageManager().getPackageInfo(host.getPackageName(),0));
                host.runOnUiThread(()->{checking=false;if(!live())return;if(v<=current){if(manual)toast("Bạn đang dùng phiên bản mới nhất.");return;}if(!manual&&promptedVersion==v)return;promptedVersion=v;offer(v,name,hash,size,notes);});
            }catch(Exception e){host.runOnUiThread(()->{checking=false;if(manual)toast("Chưa kiểm tra được bản cập nhật. Kiểm tra Internet hoặc việc triển khai GitHub Pages.");});}
        });
    }
    private void offer(int version,String name,String hash,long size,String notes){
        if(!live())return;prompting=true;
        String detail=notes.length()>600?notes.substring(0,600):notes;
        activeDialog=new AlertDialog.Builder(host).setTitle("Có phiên bản mới: "+name)
          .setMessage(detail+"\n\nDung lượng: "+String.format(java.util.Locale.ROOT,"%.1f MB",size/1048576.0)+"\nDữ liệu hiện tại được giữ khi cài đè cùng chữ ký.")
          .setNegativeButton("Để sau",null).setPositiveButton("Cập nhật",(d,w)->download(version,hash,size))
          .setOnDismissListener(d->{prompting=false;}).create();activeDialog.show();
    }
    private void download(int version,String hash,long size){
        if(!live()||downloading)return;downloading=true;cancelled=false;readyFile=null;
        LinearLayout panel=new LinearLayout(host);panel.setOrientation(LinearLayout.VERTICAL);int pad=(int)(24*host.getResources().getDisplayMetrics().density);panel.setPadding(pad,pad,pad,pad);
        TextView label=new TextView(host);label.setText("Đang tải…");panel.addView(label);
        ProgressBar bar=new ProgressBar(host,null,android.R.attr.progressBarStyleHorizontal);bar.setMax(100);panel.addView(bar);
        AlertDialog progress=new AlertDialog.Builder(host).setTitle("Cập nhật Sổ Sự Kiện").setView(panel).setCancelable(false).setNegativeButton("Hủy",(d,w)->cancelled=true).create();
        activeDialog=progress;progress.show();
        worker.submit(()->{
            File temp=null;
            try{
                File dir=new File(host.getCacheDir(),"updates");if(!dir.exists()&&!dir.mkdirs())throw new IOException();
                temp=new File(dir,"pending.apk");if(temp.exists()&&!temp.delete())throw new IOException();
                HttpURLConnection c=open("/updates/SoSuKien.apk?v="+version);
                MessageDigest digest=MessageDigest.getInstance("SHA-256");long count=0;int last=-1;
                try(InputStream in=c.getInputStream();OutputStream out=new FileOutputStream(temp)){
                    byte[] buf=new byte[65536];int n;
                    while((n=in.read(buf))!=-1){if(cancelled||closed)throw new IOException("Đã hủy");count+=n;if(count>size||count>MAX_APK)throw new IOException();out.write(buf,0,n);digest.update(buf,0,n);int pct=(int)(count*100/size);if(pct!=last){last=pct;host.runOnUiThread(()->{if(live()){bar.setProgress(pct);label.setText("Đang tải "+pct+"%");}});}}
                }finally{c.disconnect();}
                StringBuilder actual=new StringBuilder();for(byte b:digest.digest())actual.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
                if(count!=size||!actual.toString().equalsIgnoreCase(hash))throw new IOException("Sai mã kiểm tra tệp");
                PackageManager pm=host.getPackageManager();PackageInfo candidate=pm.getPackageArchiveInfo(temp.getAbsolutePath(),signFlags()),installed=pm.getPackageInfo(host.getPackageName(),signFlags());
                if(candidate==null||!host.getPackageName().equals(candidate.packageName)||code(candidate)!=version||code(candidate)<=code(installed))throw new IOException("APK không đúng ứng dụng hoặc phiên bản");
                Signature[] a=signers(candidate),b=signers(installed);
                if(a==null||b==null||a.length==0||!new HashSet<>(Arrays.asList(a)).equals(new HashSet<>(Arrays.asList(b))))throw new SecurityException("Chữ ký APK không trùng. Không thể cập nhật đè.");
                final File verified=temp;
                host.runOnUiThread(()->{downloading=false;if(progress.isShowing())progress.dismiss();if(!live()||cancelled){verified.delete();return;}readyFile=verified;install();});
            }catch(Exception ex){if(temp!=null)temp.delete();host.runOnUiThread(()->{downloading=false;if(progress.isShowing())progress.dismiss();if(!cancelled)toast(ex instanceof SecurityException?"Chữ ký APK không trùng. Hãy dùng đúng khóa ký cố định.":"Tải hoặc xác minh bản cập nhật thất bại. Hãy thử lại.");});}
        });
    }
    private void install(){
        if(!live()||readyFile==null)return;
        if(!host.getPackageManager().canRequestPackageInstalls()){
            new AlertDialog.Builder(host).setTitle("Cho phép cập nhật ứng dụng").setMessage("Android cần bạn cho phép Sổ Sự Kiện cài bản cập nhật từ nguồn này. Sau khi bật, quay lại ứng dụng để xác nhận cài đặt.")
              .setNegativeButton("Để sau",null).setPositiveButton("Mở cài đặt",(d,w)->{
                  try{awaitingPermission=true;host.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+host.getPackageName())));}catch(Exception e){awaitingPermission=false;toast("Không mở được cài đặt quyền.");}
              }).show();
        }else launchInstaller();
    }
    private void launchInstaller(){
        if(!live()||readyFile==null||!readyFile.isFile())return;
        try{
            Uri uri=FileProvider.getUriForFile(host,host.getPackageName()+".files",readyFile);
            Intent i=new Intent(Intent.ACTION_INSTALL_PACKAGE).setData(uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            host.startActivity(i);
        }catch(Exception e){toast("Không mở được trình cài đặt Android.");}
    }
    void close(){closed=true;cancelled=true;worker.shutdownNow();if(activeDialog!=null&&activeDialog.isShowing())activeDialog.dismiss();}
}
