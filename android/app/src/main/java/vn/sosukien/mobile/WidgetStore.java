package vn.sosukien.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import org.json.JSONObject;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Only the allowlisted 31-day widget summary is encrypted here. No auth tokens. */
final class WidgetStore {
    private static final String ALIAS="ssk_widget_v39";
    static final String ZONE="Asia/Ho_Chi_Minh";
    static SharedPreferences prefs(Context c){return c.getSharedPreferences("ssk_widgets",Context.MODE_PRIVATE);}
    static String today(){return LocalDate.now(ZoneId.of(ZONE)).toString();}
    static boolean enabled(Context c){return prefs(c).getBoolean("enabled",false);}
    static boolean dark(Context c){return prefs(c).getString("theme","mint").equals("dark");}
    static boolean reminders(Context c){return enabled(c)&&prefs(c).getBoolean("reminders",false);}
    static synchronized void configure(Context c,JSONObject m) {
        String owner=m.optString("owner","");
        if(!owner.matches("[a-zA-Z0-9_-]{1,64}"))return;
        SharedPreferences p=prefs(c);
        boolean on=m.optBoolean("enabled",false),hidden=m.optBoolean("hideNames",false);
        boolean changed=!owner.equals(p.getString("owner",""))||hidden!=p.getBoolean("hidden",false);
        SharedPreferences.Editor e=p.edit();
        if(changed||!on)e.remove("events").remove("vehicles").remove("sent");
        if(!m.optBoolean("reminders",false))e.remove("sent");
        e.putString("owner",owner).putBoolean("enabled",on).putBoolean("hidden",hidden)
         .putBoolean("reminders",on&&m.optBoolean("reminders",false)).putString("theme",m.optString("theme").equals("dark")?"dark":"mint").commit();
    }
    static synchronized void clear(Context c){prefs(c).edit().clear().commit();}
    private static SecretKey key() throws Exception {
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
        if(ks.containsAlias(ALIAS))return (SecretKey)ks.getKey(ALIAS,null);
        KeyGenerator gen=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return gen.generateKey();
    }
    static synchronized boolean save(Context c,String type,JSONObject m) {
        if(!enabled(c)||!m.optString("owner").equals(prefs(c).getString("owner",""))||!Arrays.asList("events","vehicles").contains(type))return false;
        JSONObject data=m.optJSONObject("data");
        if(data==null||!today().equals(data.optString("asOf"))||data.optJSONObject("days")==null||data.optJSONObject("days").length()>31)return false;
        try{
            byte[] bytes=data.toString().getBytes(StandardCharsets.UTF_8);if(bytes.length>750000)return false;
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,key());
            byte[] encrypted=cipher.doFinal(bytes),iv=cipher.getIV();
            if(iv.length!=12)return false;
            byte[] both=new byte[iv.length+encrypted.length];System.arraycopy(iv,0,both,0,iv.length);System.arraycopy(encrypted,0,both,iv.length,encrypted.length);
            return prefs(c).edit().putString(type,Base64.encodeToString(both,Base64.NO_WRAP)).commit();
        }catch(Exception ignored){return false;}
    }
    static synchronized JSONObject read(Context c,String type){
        if(!enabled(c))return null;
        try{
            String saved=prefs(c).getString(type,null);if(saved==null)return null;
            byte[] both=Base64.decode(saved,Base64.NO_WRAP);if(both.length<28)return null;
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Arrays.copyOfRange(both,0,12)));
            JSONObject o=new JSONObject(new String(cipher.doFinal(Arrays.copyOfRange(both,12,both.length)),StandardCharsets.UTF_8));
            if(LocalDate.parse(today()).isBefore(LocalDate.parse(o.getString("asOf"))))return null;
            return o;
        }catch(Exception ignored){return null;}
    }
    static JSONObject day(JSONObject root){
        return root==null?null:root.optJSONObject("days")==null?null:root.optJSONObject("days").optJSONObject(today());
    }
}
