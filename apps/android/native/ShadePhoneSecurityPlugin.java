package dev.kshot.shade;

import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.os.PersistableBundle;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.UUID;

@CapacitorPlugin(name = "ShadePhoneSecurity")
public final class ShadePhoneSecurityPlugin extends Plugin {
    private static final long CLIPBOARD_TTL_MS = 45_000;
    private static final String OWNER_MARKER = "dev.kshot.shade.CLIP_OWNER";
    private final Handler handler = new Handler(Looper.getMainLooper());
    private String clipboardOwner;
    private boolean clipboardExpired;
    private CancellationSignal sendPrompt;

    @PluginMethod
    public void copyWithExpiry(PluginCall call) {
        if (Build.VERSION.SDK_INT < 28) {
            call.reject("Expiring clipboard copy requires Android 9 or newer.");
            return;
        }
        String value = call.getString("text");
        if (value == null || value.isEmpty()) {
            call.reject("There is nothing to copy.");
            return;
        }

        handler.post(() -> {
            ClipboardManager clipboard = getContext().getSystemService(ClipboardManager.class);
            if (clipboard == null) {
                call.reject("Clipboard is unavailable.");
                return;
            }
            String owner = UUID.randomUUID().toString();
            ClipData clip = ClipData.newPlainText("Shade Wallet", value);
            PersistableBundle metadata = new PersistableBundle();
            metadata.putString(OWNER_MARKER, owner);
            metadata.putBoolean("android.content.extra.IS_SENSITIVE", true);
            clip.getDescription().setExtras(metadata);
            try {
                clipboard.setPrimaryClip(clip);
            } catch (SecurityException unavailable) {
                call.reject("Clipboard is unavailable.");
                return;
            }
            clipboardOwner = owner;
            clipboardExpired = false;
            handler.postDelayed(() -> {
                if (!owner.equals(clipboardOwner)) return;
                clipboardExpired = true;
                clearExpiredClipboard();
            }, CLIPBOARD_TTL_MS);
            call.resolve();
        });
    }

    private void clearExpiredClipboard() {
        if (!clipboardExpired || clipboardOwner == null) return;
        try {
            ClipboardManager clipboard = getContext().getSystemService(ClipboardManager.class);
            if (clipboard == null) return;
            ClipDescription description = clipboard.getPrimaryClipDescription();
            if (description == null) return;
            PersistableBundle metadata = description.getExtras();
            if (metadata != null && clipboardOwner.equals(metadata.getString(OWNER_MARKER))) {
                if (Build.VERSION.SDK_INT >= 28) clipboard.clearPrimaryClip();
                else clipboard.setPrimaryClip(ClipData.newPlainText("", ""));
            }
            clipboardOwner = null;
            clipboardExpired = false;
        } catch (SecurityException unavailable) {
            // Android may deny clipboard access while the app is backgrounded.
        }
    }

    @PluginMethod
    public void verifyBeforeSend(PluginCall call) {
        if (Build.VERSION.SDK_INT < 30) {
            call.reject("Sending requires Android 11 or newer and a strong biometric.");
            return;
        }
        handler.post(() -> {
            if (sendPrompt != null) {
                call.reject("A biometric confirmation is already running.");
                return;
            }
            CancellationSignal operation = new CancellationSignal();
            sendPrompt = operation;
            try {
                new BiometricPrompt.Builder(getContext())
                    .setTitle("Confirm Shade Wallet send")
                    .setAllowedAuthenticators(android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_STRONG)
                    .setNegativeButton("Cancel", getActivity()::runOnUiThread, (dialog, which) -> operation.cancel())
                    .build()
                    .authenticate(operation, getActivity()::runOnUiThread, new BiometricPrompt.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                            if (sendPrompt != operation) return;
                            sendPrompt = null;
                            call.resolve();
                        }

                        @Override
                        public void onAuthenticationError(int code, CharSequence message) {
                            if (sendPrompt != operation) return;
                            sendPrompt = null;
                            call.reject("The send was not authorized.");
                        }
                    });
            } catch (RuntimeException unavailable) {
                sendPrompt = null;
                operation.cancel();
                call.reject("Strong biometric confirmation is unavailable.");
            }
        });
    }

    @Override
    protected void handleOnStop() {
        notifyListeners("walletBackgrounded", new JSObject());
    }

    @Override
    protected void handleOnResume() {
        handler.postDelayed(this::clearExpiredClipboard, 500);
    }

    @Override
    protected void handleOnDestroy() {
        if (sendPrompt != null) {
            CancellationSignal operation = sendPrompt;
            sendPrompt = null;
            operation.cancel();
        }
    }
}
