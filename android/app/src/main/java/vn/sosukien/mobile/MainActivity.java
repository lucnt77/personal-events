package vn.sosukien.mobile;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.appwidget.AppWidgetManager;
import android.content.ClipData;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.*;
import android.widget.Toast;
import android.widget.FrameLayout;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import org.json.JSONObject;
import java.io.File;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final String ORIGIN="https://appassets.androidplatform.net";
    private static final String PAGE=ORIGIN+"/assets/index.html";
    private static final int PICK_FILE=41,SAVE_FILE=42,NOTIFY_PERMISSION=43;
    private WebView web;
    private android.widget.FrameLayout safeRoot;
    private android.widget.Button lockCover;
    private boolean unlocked=false,authenticating=false;
    private Runnable credentialSuccess;
    private static final int LOCK_CREDENTIAL=44;
    private boolean lockEnabled(){return getSharedPreferences("ssk_lock_v40",MODE_PRIVATE).getBoolean("enabled",false);}
    private void showLock(){
        unlocked=false;if(web==null)return;web.setVisibility(View.INVISIBLE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        if(lockCover==null){lockCover=new android.widget.Button(this);lockCover.setText("Mở khóa Sổ Sự Kiện");lockCover.setAllCaps(false);lockCover.setOnClickListener(v->authenticate(()->unlock()));safeRoot.addView(lockCover,new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.WRAP_CONTENT,android.view.Gravity.CENTER));}
        lockCover.setVisibility(View.VISIBLE);
    }
    private void unlock(){unlocked=true;if(lockCover!=null)lockCover.setVisibility(View.GONE);if(web!=null)web.setVisibility(View.VISIBLE);if(!lockEnabled())getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);}
    private void deviceCredential(Runnable success){
        android.app.KeyguardManager km=getSystemService(android.app.KeyguardManager.class);
        Intent intent=km.createConfirmDeviceCredentialIntent("Sổ Sự Kiện","Xác thực chủ thiết bị");
        if(intent==null){authenticating=false;toast("Cần đặt khóa màn hình thiết bị.");return;}
        credentialSuccess=success;authenticating=true;startActivityForResult(intent,LOCK_CREDENTIAL);
    }
    private void authenticate(Runnable success){
        if(authenticating)return;
        android.app.KeyguardManager km=getSystemService(android.app.KeyguardManager.class);
        if(!km.isDeviceSecure()){toast("Hãy cài PIN/mật khẩu màn hình trước.");return;}
        if(Build.VERSION.SDK_INT>=28){
            authenticating=true;
            try{new android.hardware.biometrics.BiometricPrompt.Builder(this).setTitle("Mở khóa Sổ Sự Kiện").setSubtitle("Xác thực sinh trắc học").setNegativeButton("Dùng mã khóa",getMainExecutor(),(d,w)->{authenticating=false;deviceCredential(success);}).build()
              .authenticate(new android.os.CancellationSignal(),getMainExecutor(),new android.hardware.biometrics.BiometricPrompt.AuthenticationCallback(){
                @Override public void onAuthenticationSucceeded(android.hardware.biometrics.BiometricPrompt.AuthenticationResult result){authenticating=false;success.run();}
                @Override public void onAuthenticationError(int code,CharSequence error){authenticating=false;if(code==android.hardware.biometrics.BiometricPrompt.BIOMETRIC_ERROR_NO_BIOMETRICS||code==android.hardware.biometrics.BiometricPrompt.BIOMETRIC_ERROR_HW_NOT_PRESENT||code==android.hardware.biometrics.BiometricPrompt.BIOMETRIC_ERROR_LOCKOUT||code==android.hardware.biometrics.BiometricPrompt.BIOMETRIC_ERROR_LOCKOUT_PERMANENT)deviceCredential(success);}
              });}catch(Exception ex){authenticating=false;deviceCredential(success);}
        }else deviceCredential(success);
    }
    private void biometricSettings(){
        boolean enabled=lockEnabled();new AlertDialog.Builder(this).setTitle("Khóa ứng dụng").setMessage(enabled?"Khóa đang bật. Tắt sau khi xác thực?":"Bật khóa ứng dụng khi mở lại? Dùng vân tay hoặc mã khóa màn hình.").setNegativeButton("Hủy",null).setPositiveButton(enabled?"Tắt":"Bật",(d,w)->authenticate(()->{getSharedPreferences("ssk_lock_v40",MODE_PRIVATE).edit().putBoolean("enabled",!enabled).commit();unlock();if(!enabled)getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);toast(enabled?"Đã tắt khóa ứng dụng":"Đã bật khóa ứng dụng");})).show();
    }
    private void reminderSettings(){
        boolean enabled=ReminderStore.enabled(this);
        new AlertDialog.Builder(this).setTitle("Thông báo nền").setMessage(enabled?"Đang bật. Tắt thông báo nền v4.0?":"Bật thông báo theo các mốc đã đặt kể cả khi không mở app? Android có thể giao trễ.").setNegativeButton("Hủy",null).setPositiveButton(enabled?"Tắt":"Bật",(d,w)->{ReminderStore.enabled(this,!enabled);ReminderJob.configure(this);if(!enabled&&Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},NOTIFY_PERMISSION);toast(enabled?"Đã tắt":"Đã bật thông báo nền");}).show();
    }
    private AppUpdater updater;
    private ValueCallback<Uri[]> picker;
    private Uri photoUri;
    private File photoFile;
    private byte[] download;
    private String nextRoute="";
    private boolean loaded=false;
    private boolean checkingBack=false;
    private AlertDialog exitConfirmation;
    private static boolean safeRoute(String r){return r!=null&&r.matches("(calendar|vehicles|(event|part)/[A-Za-z0-9_-]{1,64})");}
    private void toast(String s){Toast.makeText(this,s,Toast.LENGTH_SHORT).show();}
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        nextRoute=getIntent().getStringExtra("route");if(!safeRoute(nextRoute))nextRoute="";
        // Android 15+ enforces edge-to-edge. Apply the safe area to a real
        // parent container, not WebView padding (HTML can ignore that padding).
        WindowCompat.setDecorFitsSystemWindows(getWindow(),false);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        safeRoot=new FrameLayout(this);
        safeRoot.setBackgroundColor(0xfff7f8f5);
        safeRoot.setClipToPadding(true);
        web=new WebView(this);
        web.setBackgroundColor(0xfff7f8f5);
        safeRoot.addView(web,new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT));
        ViewCompat.setOnApplyWindowInsetsListener(safeRoot,(view,insets)->{
            // The union is a per-edge maximum, not an additive offset.
            Insets safe=insets.getInsets(WindowInsetsCompat.Type.systemBars()
                | WindowInsetsCompat.Type.displayCutout()
                | WindowInsetsCompat.Type.ime());
            if(view.getPaddingLeft()!=safe.left || view.getPaddingTop()!=safe.top
                || view.getPaddingRight()!=safe.right || view.getPaddingBottom()!=safe.bottom){
                view.setPadding(safe.left,safe.top,safe.right,safe.bottom);
            }
            // The WebView has already been physically resized; do not reapply.
            return WindowInsetsCompat.CONSUMED;
        });
        setContentView(safeRoot);
        WindowInsetsControllerCompat bars=WindowCompat.getInsetsController(getWindow(),safeRoot);
        bars.setAppearanceLightStatusBars(true);
        bars.setAppearanceLightNavigationBars(true);
        safeRoot.post(()->ViewCompat.requestApplyInsets(safeRoot));
        WebSettings settings=web.getSettings();settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);settings.setAllowContentAccess(true);settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);settings.setSupportMultipleWindows(false);
        settings.setAllowFileAccessFromFileURLs(false);settings.setAllowUniversalAccessFromFileURLs(false);
        // Map tiles honor server cache headers. App assets and private API requests remain no-store.
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setUserAgentString(settings.getUserAgentString()+" SoSuKien/4.4.0");
        WebView.setWebContentsDebuggingEnabled(false);
        WebViewAssetLoader assetLoader=new WebViewAssetLoader.Builder().addPathHandler("/assets/",path->{
            if(path.contains(".."))return new WebResourceResponse("text/plain","UTF-8",null);
            try{
                String mime=path.endsWith(".js")||path.endsWith(".mjs")?"text/javascript":path.endsWith(".wasm")?"application/wasm":path.endsWith(".webmanifest")||path.endsWith(".json")?"application/json":path.endsWith(".css")?"text/css":path.endsWith(".html")?"text/html":path.endsWith(".png")?"image/png":"application/octet-stream";
                WebResourceResponse response=new WebResourceResponse(mime,mime.startsWith("text/")||mime.equals("application/json")?"UTF-8":null,getAssets().open(path));
                response.setResponseHeaders(Collections.singletonMap("Cache-Control","no-store"));
                return response;
            }catch(Exception e){return new WebResourceResponse("text/plain","UTF-8",null);}
        }).build();
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){
                Uri uri=request.getUrl();if(ORIGIN.equals(uri.getScheme()+"://"+uri.getHost())&&uri.getPort()==-1){
                    WebResourceResponse r=assetLoader.shouldInterceptRequest(uri);
                    return r!=null?r:new WebResourceResponse("text/plain","UTF-8",null);
                }
                return null;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){
                Uri uri=request.getUrl();
                if("https".equals(uri.getScheme())&&"appassets.androidplatform.net".equals(uri.getHost())&&uri.getPort()==-1&&"/assets/index.html".equals(uri.getPath()))return false;
                if(request.isForMainFrame()&&"https".equals(uri.getScheme())){try{startActivity(new Intent(Intent.ACTION_VIEW,uri));}catch(Exception e){toast("Không mở được liên kết");}}
                return true;
            }
            @Override public void onPageFinished(WebView v,String url){if(url.startsWith(PAGE)){loaded=true;dispatchRoute();}}
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){return chooseFile(callback,params);}
        });
        if(WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)){
            WebViewCompat.addWebMessageListener(web,"SSKNative",Collections.singleton(ORIGIN),(view,message,sourceOrigin,isMainFrame,reply)->{
                if(!isMainFrame||!ORIGIN.equals(sourceOrigin.toString()))return;
                String raw=message.getData();if(raw==null||raw.length()>24*1024*1024)return;
                try{JSONObject msg=new JSONObject(raw);if(msg.optString("type").startsWith("auth-"))handleAuth(msg,reply);else handle(msg);}catch(Exception e){toast("Không xử lý được yêu cầu ứng dụng");}
            });
        }else toast("Cập nhật Android System WebView để sử dụng widget.");
        updater=new AppUpdater(this);
        String initial=nextRoute; nextRoute="";web.loadUrl(PAGE+(initial.isEmpty()?"":"#"+initial));if(lockEnabled())showLock();else unlock();
    }
    private void dispatchRoute(){
        if(!loaded||!safeRoute(nextRoute))return;
        String route=nextRoute;nextRoute="";
        web.evaluateJavascript("if(window.SSKWidgetRoute)window.SSKWidgetRoute("+JSONObject.quote(route)+")",null);
    }
    @Override protected void onNewIntent(Intent intent){super.onNewIntent(intent);setIntent(intent);String route=intent.getStringExtra("route");if(safeRoute(route)){nextRoute=route;dispatchRoute();}}
    @Override protected void onStop(){super.onStop();if(lockEnabled()&&!authenticating)showLock();}
    @Override protected void onResume(){super.onResume();if(lockEnabled()&&!unlocked&&!authenticating)authenticate(()->unlock());if(web!=null&&loaded)web.evaluateJavascript("if(window.SSKWidgetResume)window.SSKWidgetResume()",null);if(updater!=null)updater.resume();}
    private void handleAuth(JSONObject m,JavaScriptReplyProxy reply)throws Exception{
        String id=m.optString("id");if(!id.matches("auth-[0-9]+-[0-9]+"))return;
        JSONObject answer=new JSONObject().put("channel","ssk-auth").put("id",id);
        try{
            switch(m.optString("type")){
                case "auth-read":answer.put("data",AuthStore.read(this));break;
                case "auth-write":AuthStore.write(this,m.optJSONObject("data"));break;
                case "auth-clear":AuthStore.clear(this);break;
                default:throw new IllegalArgumentException();
            }
            answer.put("ok",true);
        }catch(Exception ignored){answer.put("ok",false);}
        reply.postMessage(answer.toString());
    }
    private void handle(JSONObject m){
        String type=m.optString("type");
        if(type.equals("biometric-settings")){if(unlocked)biometricSettings();}
        else if(type.equals("reminder-settings"))reminderSettings();
        else if(type.equals("reminder-schedule")){ReminderStore.save(this,m);ReminderJob.configure(this);}
        else if(type.equals("reminder-clear")){ReminderStore.clear(this);ReminderJob.configure(this);}
        else if(type.equals("configure")){WidgetStore.configure(this,m);ReminderJob.configure(this);BaseWidget.refreshAll(this);}
        else if(type.equals("events")||type.equals("vehicles")){if(WidgetStore.save(this,type,m))BaseWidget.refreshAll(this);}
        else if(type.equals("clear")){WidgetStore.clear(this);ReminderJob.configure(this);BaseWidget.refreshAll(this);}
        else if(type.equals("cancelReminders"))ReminderJob.configure(this);
        else if(type.equals("permission")&&Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},NOTIFY_PERMISSION);
        else if(type.equals("check-update")&&updater!=null)updater.check(true);
        else if(type.equals("pin"))pin();
        else if(type.equals("download"))saveFile(m);
    }
    private void pin(){
        AppWidgetManager mgr=AppWidgetManager.getInstance(this);
        if(!mgr.isRequestPinAppWidgetSupported()){toast("Nhấn giữ màn hình chính → Tiện ích → Sổ Sự Kiện");return;}
        String[] titles={"Đếm ngược sự kiện","Sự kiện sắp tới","Lịch âm dương","Bảo dưỡng xe"};
        Class<?>[] types={CountdownWidget.class,AgendaWidget.class,LunarWidget.class,VehicleWidget.class};
        new AlertDialog.Builder(this).setTitle("Thêm widget").setItems(titles,(d,i)->mgr.requestPinAppWidget(new ComponentName(this,types[i]),null,null)).show();
    }
    private boolean chooseFile(ValueCallback<Uri[]> callback,WebChromeClient.FileChooserParams params){
        if(picker!=null)picker.onReceiveValue(null);picker=callback;photoUri=null;
        String[] accepts=params.getAcceptTypes();String mime=accepts!=null&&accepts.length==1&&!accepts[0].isEmpty()?accepts[0]:"*/*";
        if(mime.startsWith("."))mime="*/*";
        Intent select=new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime);
        if(params.getMode()==WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE)select.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);
        Intent choose=Intent.createChooser(select,"Chọn tệp");
        if(mime.startsWith("image/")){
            try{
                File cameraDir=new File(getCacheDir(),"camera");cameraDir.mkdirs();File[] old=cameraDir.listFiles();if(old!=null)for(File f:old)if(System.currentTimeMillis()-f.lastModified()>86400000L)f.delete();photoFile=File.createTempFile("card_",".jpg",cameraDir);
                photoUri=FileProvider.getUriForFile(this,getPackageName()+".files",photoFile);
                Intent take=new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT,photoUri);
                take.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                take.setClipData(ClipData.newRawUri("Ảnh",photoUri));
                if(params.isCaptureEnabled()){try{startActivityForResult(take,PICK_FILE);return true;}catch(Exception ignored){}}
                choose.putExtra(Intent.EXTRA_INITIAL_INTENTS,new Intent[]{take});
            }catch(Exception ignored){photoUri=null;}
        }
        try{startActivityForResult(choose,PICK_FILE);return true;}catch(Exception e){picker.onReceiveValue(null);picker=null;return false;}
    }
    private void saveFile(JSONObject m){
        if(download!=null)return;
        String name=m.optString("name","so-su-kien.txt").replaceAll("[\\/\r\n]","_");
        if(name.length()>120)name=name.substring(0,120);
        try{download=Base64.decode(m.optString("base64"),Base64.DEFAULT);if(download.length>16*1024*1024)throw new IllegalArgumentException();}
        catch(Exception e){download=null;toast("Tệp quá lớn hoặc không hợp lệ");return;}
        Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(m.optString("mime","application/octet-stream")).putExtra(Intent.EXTRA_TITLE,name);
        try{startActivityForResult(i,SAVE_FILE);}catch(Exception e){download=null;toast("Không lưu được tệp");}
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request==LOCK_CREDENTIAL){authenticating=false;Runnable work=credentialSuccess;credentialSuccess=null;if(result==RESULT_OK&&work!=null)work.run();return;}
        if(request==PICK_FILE&&picker!=null){
            Uri[] picked=null;
            if(result==RESULT_OK){
                if(data!=null&&data.getClipData()!=null){ArrayList<Uri> list=new ArrayList<>();for(int i=0;i<data.getClipData().getItemCount();i++)list.add(data.getClipData().getItemAt(i).getUri());picked=list.toArray(new Uri[0]);}
                else if(data!=null&&data.getData()!=null)picked=new Uri[]{data.getData()};
                else if(photoUri!=null&&photoFile!=null&&photoFile.length()>0)picked=new Uri[]{photoUri};
            }
            picker.onReceiveValue(picked);picker=null;photoUri=null;
        }else if(request==SAVE_FILE&&download!=null){
            if(result==RESULT_OK&&data!=null&&data.getData()!=null){try(OutputStream out=getContentResolver().openOutputStream(data.getData())){if(out==null)throw new Exception();out.write(download);toast("Đã lưu tệp");}catch(Exception e){toast("Không lưu được tệp");}}
            download=null;
        }
    }
    // The WebView's SPA owns its navigation and modal cancel behavior.
    // At the root, always ask instead of finishing the Activity immediately.
    private void confirmExit(){
        if(isFinishing()||isDestroyed()||exitConfirmation!=null)return;
        exitConfirmation=new AlertDialog.Builder(this).setTitle("Đóng ứng dụng?")
            .setMessage("Bạn có muốn đóng Sổ Sự Kiện không?")
            .setNegativeButton("Ở lại",(d,i)->{})
            .setPositiveButton("Đóng ứng dụng",(d,i)->finish())
            .create();
        exitConfirmation.setOnDismissListener(d->exitConfirmation=null);
        exitConfirmation.show();
        exitConfirmation.setCanceledOnTouchOutside(true);
    }
    @Override public void onBackPressed(){
        if(lockEnabled()&&!unlocked){confirmExit();return;}
        if(checkingBack||exitConfirmation!=null||isFinishing())return;
        if(web==null||!loaded){confirmExit();return;}
        checkingBack=true;
        web.evaluateJavascript("(()=>typeof window.SSKHandleBack==='function'&&window.SSKHandleBack())()",value->{
            checkingBack=false;
            if(!"true".equals(value))confirmExit();
        });
    }
    @Override protected void onDestroy(){if(updater!=null)updater.close();if(web!=null){web.destroy();web=null;}super.onDestroy();}
}
