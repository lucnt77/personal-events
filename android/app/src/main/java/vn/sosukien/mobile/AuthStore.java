package vn.sosukien.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import org.json.JSONObject;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Separate from widgets; encrypted using a non-exportable Android Keystore key. */
final class AuthStore {
    private static final String ALIAS="ssk_auth_v310";
    private static final String FIELD="session";
    private static SharedPreferences prefs(Context c){return c.getSharedPreferences("ssk_secure_auth",Context.MODE_PRIVATE);}
    private static SecretKey key() throws Exception{
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
        if(ks.containsAlias(ALIAS))return (SecretKey)ks.getKey(ALIAS,null);
        KeyGenerator gen=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
          .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return gen.generateKey();
    }
    static synchronized JSONObject read(Context c)throws Exception{
        String value=prefs(c).getString(FIELD,null);if(value==null)return null;
        byte[] both=Base64.decode(value,Base64.NO_WRAP);if(both.length<28||both.length>65536)throw new IllegalArgumentException();
        Cipher crypto=Cipher.getInstance("AES/GCM/NoPadding");
        crypto.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Arrays.copyOfRange(both,0,12)));
        return new JSONObject(new String(crypto.doFinal(Arrays.copyOfRange(both,12,both.length)),StandardCharsets.UTF_8));
    }
    static synchronized void write(Context c,JSONObject input)throws Exception{
        if(input==null||!input.optString("url").matches("https://[a-z0-9-]+[.]supabase[.]co")||
           input.optString("access_token").isEmpty()||input.optString("refresh_token").isEmpty()||
           input.optJSONObject("user")==null||input.optJSONObject("user").optString("id").isEmpty()||
           input.optLong("expires_at",0)<=0)throw new IllegalArgumentException();
        // Copy only the session fields; never persist the entered password.
        JSONObject user=input.getJSONObject("user");
        JSONObject safe=new JSONObject().put("url",input.getString("url"))
          .put("access_token",input.getString("access_token")).put("refresh_token",input.getString("refresh_token"))
          .put("expires_at",input.getLong("expires_at")).put("user",new JSONObject().put("id",user.getString("id")).put("email",user.optString("email")));
        byte[] bytes=safe.toString().getBytes(StandardCharsets.UTF_8);if(bytes.length>32000)throw new IllegalArgumentException();
        Cipher crypto=Cipher.getInstance("AES/GCM/NoPadding");crypto.init(Cipher.ENCRYPT_MODE,key());
        byte[] iv=crypto.getIV(),encrypted=crypto.doFinal(bytes);if(iv.length!=12)throw new IllegalStateException();
        byte[] both=new byte[iv.length+encrypted.length];System.arraycopy(iv,0,both,0,iv.length);System.arraycopy(encrypted,0,both,iv.length,encrypted.length);
        if(!prefs(c).edit().putString(FIELD,Base64.encodeToString(both,Base64.NO_WRAP)).commit())throw new IllegalStateException();
    }
    static synchronized void clear(Context c)throws Exception{
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);if(ks.containsAlias(ALIAS))ks.deleteEntry(ALIAS);
        if(!prefs(c).edit().remove(FIELD).commit())throw new IllegalStateException();
    }
}
