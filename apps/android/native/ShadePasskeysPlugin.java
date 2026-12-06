package dev.kshot.shade;

import androidx.credentials.CreateCredentialResponse;
import androidx.credentials.CreatePublicKeyCredentialRequest;
import androidx.credentials.CreatePublicKeyCredentialResponse;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.GetPublicKeyCredentialOption;
import androidx.credentials.PublicKeyCredential;
import androidx.credentials.exceptions.CreateCredentialException;
import androidx.credentials.exceptions.GetCredentialException;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "ShadePasskeys")
public final class ShadePasskeysPlugin extends Plugin {
    @PluginMethod
    public void create(PluginCall call) {
        String json = call.getString("json");
        if (json == null) {
            call.reject("Missing passkey request.");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                CredentialManager.create(getActivity()).createCredentialAsync(
                    getActivity(), new CreatePublicKeyCredentialRequest(json), null,
                    getActivity()::runOnUiThread, new CredentialManagerCallback<CreateCredentialResponse, CreateCredentialException>() {
                        @Override public void onResult(CreateCredentialResponse result) {
                            if (result instanceof CreatePublicKeyCredentialResponse) {
                                resolve(call, ((CreatePublicKeyCredentialResponse) result).getRegistrationResponseJson());
                            } else {
                                unavailable(call);
                            }
                        }
                        @Override public void onError(CreateCredentialException error) {
                            unavailable(call);
                        }
                    });
            } catch (RuntimeException unavailable) {
                unavailable(call);
            }
        });
    }

    @PluginMethod
    public void get(PluginCall call) {
        String json = call.getString("json");
        if (json == null) {
            call.reject("Missing passkey request.");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                GetCredentialRequest request = new GetCredentialRequest.Builder()
                    .addCredentialOption(new GetPublicKeyCredentialOption(json)).build();
                CredentialManager.create(getActivity()).getCredentialAsync(
                    getActivity(), request, null, getActivity()::runOnUiThread,
                    new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                        @Override public void onResult(GetCredentialResponse result) {
                            if (result.getCredential() instanceof PublicKeyCredential) {
                                resolve(call, ((PublicKeyCredential) result.getCredential()).getAuthenticationResponseJson());
                            } else {
                                unavailable(call);
                            }
                        }
                        @Override public void onError(GetCredentialException error) {
                            unavailable(call);
                        }
                    });
            } catch (RuntimeException unavailable) {
                unavailable(call);
            }
        });
    }

    private static void resolve(PluginCall call, String json) {
        JSObject result = new JSObject();
        result.put("json", json);
        call.resolve(result);
    }

    private static void unavailable(PluginCall call) {
        call.reject("Credential Manager could not complete the PRF passkey operation.");
    }
}
