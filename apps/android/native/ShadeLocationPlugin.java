package dev.kshot.shade;

import android.Manifest;
import android.location.Location;
import android.location.LocationManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import androidx.core.location.LocationManagerCompat;
import androidx.core.os.CancellationSignal;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import org.json.JSONObject;

@CapacitorPlugin(name = "ShadeLocation", permissions = {
    @Permission(alias = "precise", strings = {Manifest.permission.ACCESS_FINE_LOCATION}),
    @Permission(alias = "approximate", strings = {Manifest.permission.ACCESS_COARSE_LOCATION})
})
public final class ShadeLocationPlugin extends Plugin {
    private static final long TIMEOUT_MILLIS = 12_000;
    private final Handler main = new Handler(Looper.getMainLooper());
    private CancellationSignal active;

    @PluginMethod
    public void currentFix(PluginCall call) {
        if (getPermissionState("precise") != PermissionState.GRANTED) {
            requestPermissionForAliases(new String[]{"precise", "approximate"}, call, "locationPermission");
            return;
        }
        main.post(() -> readFix(call));
    }

    @PermissionCallback
    private void locationPermission(PluginCall call) {
        if (getPermissionState("precise") != PermissionState.GRANTED) {
            call.reject("Precise location permission is needed to check the Shade Zone.", "permission-denied");
            return;
        }
        main.post(() -> readFix(call));
    }

    private void readFix(PluginCall call) {
        if (active != null) {
            call.reject("A Shade Zone location check is already running.", "busy");
            return;
        }
        LocationManager manager = getContext().getSystemService(LocationManager.class);
        CancellationSignal request = new CancellationSignal();
        active = request;
        Runnable timeout = () -> {
            if (active != request) return;
            active = null;
            request.cancel();
            call.resolve(evidence(null, null));
        };
        try {
            if (manager == null) throw new IllegalStateException();
            String provider = Build.VERSION.SDK_INT >= 31
                && manager.isProviderEnabled(LocationManager.FUSED_PROVIDER)
                ? LocationManager.FUSED_PROVIDER : LocationManager.GPS_PROVIDER;
            main.postDelayed(timeout, TIMEOUT_MILLIS);
            LocationManagerCompat.getCurrentLocation(manager, provider, request, main::post, fix -> {
                if (active != request) return;
                active = null;
                main.removeCallbacks(timeout);
                call.resolve(evidence(fix, provider));
            });
        } catch (IllegalArgumentException | IllegalStateException | SecurityException unavailable) {
            main.removeCallbacks(timeout);
            active = null;
            request.cancel();
            call.resolve(evidence(null, null));
        }
    }

    @SuppressWarnings("deprecation")
    private JSObject evidence(Location fix, String provider) {
        JSObject result = new JSObject();
        result.put("developerOptionsEnabled", Settings.Global.getInt(getContext().getContentResolver(),
            Settings.Global.DEVELOPMENT_SETTINGS_ENABLED, 0) != 0);
        if (fix == null) {
            result.put("fix", JSONObject.NULL);
            return result;
        }
        JSObject sample = new JSObject();
        sample.put("provider", provider);
        sample.put("latitude", fix.getLatitude());
        sample.put("longitude", fix.getLongitude());
        sample.put("accuracyMeters", fix.hasAccuracy() ? (Object) fix.getAccuracy() : JSONObject.NULL);
        sample.put("ageMillis", (SystemClock.elapsedRealtimeNanos() - fix.getElapsedRealtimeNanos()) / 1_000_000.0);
        sample.put("fixElapsedMillis", fix.getElapsedRealtimeNanos() / 1_000_000.0);
        sample.put("fixWallMillis", fix.getTime());
        sample.put("mocked", Build.VERSION.SDK_INT >= 31 ? fix.isMock() : fix.isFromMockProvider());
        result.put("fix", sample);
        return result;
    }
}
