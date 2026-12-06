package dev.kshot.shade;

import android.content.Context;
import android.net.wifi.ScanResult;
import android.net.wifi.WifiManager;
import android.os.SystemClock;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.LinkedHashSet;
import java.util.Locale;

@CapacitorPlugin(name = "ShadeWifi", permissions = {
    @Permission(alias = "precise", strings = {android.Manifest.permission.ACCESS_FINE_LOCATION})
})
public final class ShadeWifiPlugin extends Plugin {
    private static final long MAX_AGE_MICROS = 15_000_000;

    @SuppressWarnings("deprecation")
    @PluginMethod
    public void nearby(PluginCall call) {
        String saltValue = call.getString("salt");
        byte[] salt;
        try {
            salt = Base64.decode(saltValue == null ? "" : saltValue, Base64.NO_WRAP);
        } catch (IllegalArgumentException invalid) {
            call.reject("Invalid Wi-Fi enrollment salt.");
            return;
        }
        if (salt.length != 32) {
            call.reject("Invalid Wi-Fi enrollment salt.");
            return;
        }
        WifiManager wifi = getContext().getApplicationContext().getSystemService(WifiManager.class);
        if (wifi == null || getPermissionState("precise") != PermissionState.GRANTED) {
            call.reject("Wi-Fi scanning is unavailable.");
            return;
        }
        LinkedHashSet<String> hashes = new LinkedHashSet<>();
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            long now = SystemClock.elapsedRealtimeNanos() / 1_000;
            for (ScanResult result : wifi.getScanResults()) {
                long age = now - result.timestamp;
                if (result.timestamp <= 0 || age < 0 || age > MAX_AGE_MICROS || result.BSSID == null) continue;
                String bssid = result.BSSID.toLowerCase(Locale.ROOT);
                if (!bssid.matches("[0-9a-f]{2}(:[0-9a-f]{2}){5}")
                    || bssid.equals("02:00:00:00:00:00") || bssid.equals("00:00:00:00:00:00")) continue;
                digest.update(salt);
                hashes.add(Base64.encodeToString(digest.digest(bssid.getBytes(StandardCharsets.US_ASCII)), Base64.NO_WRAP));
            }
            // Android can throttle requests. An empty snapshot contributes no evidence.
            if (hashes.isEmpty()) wifi.startScan();
        } catch (SecurityException | NoSuchAlgorithmException unavailable) {
            call.reject("Wi-Fi scanning is unavailable.");
            return;
        }
        JSArray values = new JSArray();
        for (String hash : hashes) values.put(hash);
        JSObject response = new JSObject();
        response.put("hashes", values);
        call.resolve(response);
    }
}
