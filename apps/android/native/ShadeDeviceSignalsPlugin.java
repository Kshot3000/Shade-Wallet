package dev.kshot.shade;

import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileReader;
import java.io.IOException;
import java.util.Locale;
import org.json.JSONObject;

@CapacitorPlugin(name = "ShadeDeviceSignals")
public final class ShadeDeviceSignalsPlugin extends Plugin {
    private final Handler main = new Handler(Looper.getMainLooper());
    private Runnable stopMotion;

    @PluginMethod
    public void snapshot(PluginCall call) {
        JSObject flags = new JSObject();
        flags.put("suPathVisible", visibleSu());
        flags.put("testKeys", contains(Build.TAGS, "test-keys"));
        flags.put("emulatorHint", contains(Build.FINGERPRINT, "generic")
            || contains(Build.FINGERPRINT, "emulator")
            || contains(Build.HARDWARE, "goldfish") || contains(Build.HARDWARE, "ranchu")
            || contains(Build.MODEL, "sdk_gphone"));
        flags.put("hookClassVisible", visibleClass("de.robv.android.xposed.XposedBridge")
            || visibleClass("org.lsposed.lspd.core.Main"));
        Boolean hookLibrary = visibleHookLibrary();
        flags.put("hookLibraryVisible", hookLibrary == null ? JSONObject.NULL : hookLibrary);
        flags.put("developerOptionsEnabled", Settings.Global.getInt(getContext().getContentResolver(),
            Settings.Global.DEVELOPMENT_SETTINGS_ENABLED, 0) != 0);
        call.resolve(flags);
    }

    @PluginMethod
    public void sampleMotion(PluginCall call) {
        main.post(() -> startMotion(call));
    }

    private void startMotion(PluginCall call) {
        if (stopMotion != null) {
            call.reject("A motion sample is already running.");
            return;
        }
        SensorManager manager = getContext().getSystemService(SensorManager.class);
        Sensor sensor = manager == null ? null : manager.getDefaultSensor(Sensor.TYPE_LINEAR_ACCELERATION);
        if (sensor == null) {
            resolveMotion(call, "unavailable");
            return;
        }

        double[] peak = { 0 };
        int[] count = { 0 };
        SensorEventListener listener = new SensorEventListener() {
            @Override
            public void onSensorChanged(SensorEvent event) {
                double x = event.values[0], y = event.values[1], z = event.values[2];
                double magnitude = Math.sqrt(x * x + y * y + z * z);
                if (Double.isFinite(magnitude)) {
                    peak[0] = Math.max(peak[0], magnitude);
                    count[0]++;
                }
            }
            @Override
            public void onAccuracyChanged(Sensor sensor, int accuracy) {}
        };
        if (!manager.registerListener(listener, sensor, SensorManager.SENSOR_DELAY_NORMAL, main)) {
            resolveMotion(call, "unavailable");
            return;
        }
        stopMotion = () -> {
            manager.unregisterListener(listener);
            stopMotion = null;
            resolveMotion(call, count[0] < 4 ? "unavailable" : peak[0] >= 1.2 ? "motion-observed" : "low-motion");
        };
        main.postDelayed(stopMotion, 1_100);
    }

    @Override
    protected void handleOnStop() {
        if (stopMotion != null) {
            main.removeCallbacks(stopMotion);
            stopMotion.run();
        }
    }

    private static void resolveMotion(PluginCall call, String motion) {
        JSObject result = new JSObject();
        result.put("motion", motion);
        call.resolve(result);
    }

    private static boolean visibleSu() {
        for (String path : new String[]{"/system/bin/su", "/system/xbin/su", "/sbin/su", "/su/bin/su"}) {
            if (new File(path).exists()) return true;
        }
        return false;
    }

    private boolean visibleClass(String name) {
        try {
            Class.forName(name, false, getClass().getClassLoader());
            return true;
        } catch (ClassNotFoundException | LinkageError unavailable) {
            return false;
        }
    }

    private static Boolean visibleHookLibrary() {
        try (BufferedReader maps = new BufferedReader(new FileReader("/proc/self/maps"))) {
            String line;
            while ((line = maps.readLine()) != null) {
                if (contains(line, "frida-gadget") || contains(line, "frida-agent")
                    || contains(line, "libxposed") || contains(line, "liblspd")) return true;
            }
            return false;
        } catch (IOException | SecurityException unavailable) {
            return null;
        }
    }

    private static boolean contains(String value, String term) {
        return value != null && value.toLowerCase(Locale.ROOT).contains(term);
    }
}
