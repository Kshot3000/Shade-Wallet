package dev.kshot.shade;

import android.nfc.NfcAdapter;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

@CapacitorPlugin(name = "ShadeNfc")
public final class ShadeNfcPlugin extends Plugin {
    private final Handler main = new Handler(Looper.getMainLooper());
    private PluginCall active;
    private Runnable timeout;
    private NfcAdapter reader;

    @PluginMethod
    public void scan(PluginCall call) {
        main.post(() -> scanOnMain(call));
    }

    private void scanOnMain(PluginCall call) {
        if (active != null) {
            call.reject("An NFC scan is already in progress.");
            return;
        }
        try {
            String encoded = call.getString("salt");
            byte[] salt = Base64.decode(encoded == null ? "" : encoded, Base64.NO_WRAP);
            if (salt.length != 32) {
                call.reject("Invalid NFC enrollment salt.");
                return;
            }
            reader = NfcAdapter.getDefaultAdapter(getContext());
            if (reader == null || !reader.isEnabled()) {
                call.reject("Turn on NFC on a supported Android device.");
                return;
            }
            active = call;
            timeout = () -> finish(call, null);
            main.postDelayed(timeout, 15_000);
            reader.enableReaderMode(getActivity(), tag -> {
                byte[] id = tag.getId();
                if (id == null || id.length == 0) return;
                try {
                    MessageDigest sha = MessageDigest.getInstance("SHA-256");
                    sha.update(salt);
                    String hash = Base64.encodeToString(sha.digest(id), Base64.NO_WRAP);
                    main.post(() -> finish(call, hash));
                } catch (NoSuchAlgorithmException unavailable) {
                    main.post(() -> finish(call, null));
                }
            }, NfcAdapter.FLAG_READER_NFC_A | NfcAdapter.FLAG_READER_NFC_B | NfcAdapter.FLAG_READER_NFC_F
                | NfcAdapter.FLAG_READER_NFC_V | NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK, null);
        } catch (RuntimeException unavailable) {
            if (active == call) finish(call, null);
            else call.reject("NFC scanning is unavailable.");
        }
    }

    @Override
    protected void handleOnPause() {
        if (active != null) finish(active, null);
    }

    private void finish(PluginCall call, String hash) {
        if (active != call) return;
        active = null;
        main.removeCallbacks(timeout);
        try {
            reader.disableReaderMode(getActivity());
        } catch (RuntimeException ignored) {
            // The activity may already be leaving the foreground.
        }
        if (hash == null) {
            call.reject("No readable NFC tag was scanned.");
            return;
        }
        JSObject response = new JSObject();
        response.put("hash", hash);
        call.resolve(response);
    }
}
