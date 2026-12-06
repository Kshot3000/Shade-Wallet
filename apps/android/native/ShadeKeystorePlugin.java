package dev.kshot.shade;

import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyInfo;
import android.security.keystore.KeyProperties;
import android.security.keystore.StrongBoxUnavailableException;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "ShadeKeystore")
public final class ShadeKeystorePlugin extends Plugin {
    private static final String ANDROID_KEYSTORE = "AndroidKeyStore";
    private static final int SHARE_LENGTH = 32;
    private CancellationSignal active;

    @PluginMethod
    public void wrap(PluginCall call) {
        getActivity().runOnUiThread(() -> run(call, true));
    }

    @PluginMethod
    public void unwrap(PluginCall call) {
        getActivity().runOnUiThread(() -> run(call, false));
    }

    private void run(PluginCall call, boolean wrap) {
        if (Build.VERSION.SDK_INT < 28) {
            call.reject("Hardware-backed, authenticated storage requires Android 9 or newer.");
            return;
        }
        if (active != null) {
            call.reject("Another key operation is in progress.");
            return;
        }
        String id = call.getString("walletId");
        if (id == null || !id.matches("[a-f0-9]{32}")) {
            call.reject("Invalid wallet identifier.");
            return;
        }
        String alias = "shade-device-share-v1-" + id;
        byte[] input = null;
        try {
            input = bytes(call, wrap ? "share" : "ciphertext", wrap ? SHARE_LENGTH : SHARE_LENGTH + 16);
            byte[] iv = wrap ? null : bytes(call, "iv", 12);
            KeyStore store = KeyStore.getInstance(ANDROID_KEYSTORE);
            store.load(null);
            SecretKey key = (SecretKey) store.getKey(alias, null);
            if (key == null && wrap) key = createKey(alias);
            if (key == null) throw new GeneralSecurityException();
            SecretKeyFactory factory = SecretKeyFactory.getInstance(key.getAlgorithm(), ANDROID_KEYSTORE);
            KeyInfo info = (KeyInfo) factory.getKeySpec(key, KeyInfo.class);
            if (!info.isInsideSecureHardware() || !info.isUserAuthenticationRequired()
                || !info.isUserAuthenticationRequirementEnforcedBySecureHardware()
                || info.getUserAuthenticationValidityDurationSeconds() > 0) {
                throw new GeneralSecurityException();
            }

            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            if (wrap) cipher.init(Cipher.ENCRYPT_MODE, key);
            else cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
            authenticate(call, cipher, input, wrap, alias);
        } catch (GeneralSecurityException | java.io.IOException | RuntimeException unavailable) {
            if (input != null) Arrays.fill(input, (byte) 0);
            active = null;
            call.reject("Authenticated hardware-backed storage is unavailable on this device.");
        }
    }

    private void authenticate(PluginCall call, Cipher cipher, byte[] input, boolean wrap, String alias) {
        CancellationSignal operation = new CancellationSignal();
        active = operation;
        BiometricPrompt.Builder builder = new BiometricPrompt.Builder(getContext())
            .setTitle("Verify for Shade Wallet")
            .setNegativeButton("Cancel", getActivity()::runOnUiThread, (dialog, which) -> operation.cancel());
        if (Build.VERSION.SDK_INT >= 30) builder.setAllowedAuthenticators(
            android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_STRONG);
        builder.build().authenticate(new BiometricPrompt.CryptoObject(cipher), operation,
            getActivity()::runOnUiThread, new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationError(int errorCode, CharSequence message) {
                    if (active != operation) return;
                    active = null;
                    Arrays.fill(input, (byte) 0);
                    call.reject("Device authentication did not complete.");
                }

                @Override
                public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                    if (active != operation) return;
                    active = null;
                    byte[] output = null;
                    try {
                        BiometricPrompt.CryptoObject verified = result.getCryptoObject();
                        Cipher authorized = verified == null ? null : verified.getCipher();
                        if (authorized == null) throw new GeneralSecurityException();
                        authorized.updateAAD(alias.getBytes(StandardCharsets.US_ASCII));
                        output = authorized.doFinal(input);
                        JSObject response = new JSObject();
                        response.put(wrap ? "ciphertext" : "share", Base64.encodeToString(output, Base64.NO_WRAP));
                        if (wrap) response.put("iv", Base64.encodeToString(authorized.getIV(), Base64.NO_WRAP));
                        call.resolve(response);
                    } catch (GeneralSecurityException unavailable) {
                        call.reject("The authenticated key operation failed.");
                    } finally {
                        Arrays.fill(input, (byte) 0);
                        if (output != null) Arrays.fill(output, (byte) 0);
                    }
                }
            });
    }

    private static byte[] bytes(PluginCall call, String field, int size) {
        String value = call.getString(field);
        byte[] decoded = Base64.decode(value == null ? "" : value, Base64.NO_WRAP);
        if (decoded.length == size) return decoded;
        Arrays.fill(decoded, (byte) 0);
        throw new IllegalArgumentException();
    }

    @SuppressWarnings("deprecation")
    private static SecretKey createKey(String alias) throws GeneralSecurityException {
        try {
            return generate(alias, true);
        } catch (StrongBoxUnavailableException unavailable) {
            return generate(alias, false);
        }
    }

    @SuppressWarnings("deprecation")
    private static SecretKey generate(String alias, boolean strongBox) throws GeneralSecurityException {
        KeyGenParameterSpec.Builder builder = new KeyGenParameterSpec.Builder(alias,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(256)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setIsStrongBoxBacked(strongBox)
            .setUserAuthenticationRequired(true)
            .setInvalidatedByBiometricEnrollment(true);
        if (Build.VERSION.SDK_INT >= 30) {
            builder.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG);
        } else {
            builder.setUserAuthenticationValidityDurationSeconds(-1);
        }
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE);
        generator.init(builder.build());
        return generator.generateKey();
    }
}
