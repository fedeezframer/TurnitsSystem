package com.turnits.business.auth;

import android.os.CancellationSignal;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetGoogleIdOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException;

import java.util.concurrent.Executor;

@CapacitorPlugin(name = "TurnitsGoogleSignIn")
public final class GoogleSignInPlugin extends Plugin {
    private CancellationSignal cancellationSignal;

    @PluginMethod
    public void signIn(PluginCall call) {
        String nonce = call.getString("nonce");
        String serverClientId = call.getString("serverClientId");
        if (nonce == null || nonce.isEmpty() || serverClientId == null || serverClientId.isEmpty()) {
            call.reject("No pudimos preparar el acceso con Google.");
            return;
        }

        GetGoogleIdOption googleOption = new GetGoogleIdOption.Builder()
            .setFilterByAuthorizedAccounts(false)
            .setServerClientId(serverClientId)
            .setNonce(nonce)
            .build();
        GetCredentialRequest request = new GetCredentialRequest.Builder()
            .addCredentialOption(googleOption)
            .build();

        CredentialManager manager = CredentialManager.create(getContext());
        Executor executor = command -> getActivity().runOnUiThread(command);
        cancellationSignal = new CancellationSignal();
        manager.getCredentialAsync(
            getActivity(),
            request,
            cancellationSignal,
            executor,
            new androidx.credentials.CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                @Override
                public void onResult(GetCredentialResponse result) {
                    Credential credential = result.getCredential();
                    if (!(credential instanceof CustomCredential)
                        || !GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                        call.reject("Google no devolvió una credencial válida.");
                        return;
                    }
                    try {
                        GoogleIdTokenCredential google = GoogleIdTokenCredential.createFrom(((CustomCredential) credential).getData());
                        JSObject response = new JSObject();
                        response.put("credential", google.getIdToken());
                        call.resolve(response);
                    } catch (GoogleIdTokenParsingException error) {
                        call.reject("No pudimos leer la credencial de Google.", error);
                    }
                }

                @Override
                public void onError(GetCredentialException error) {
                    if (error instanceof GetCredentialCancellationException) {
                        JSObject response = new JSObject();
                        response.put("cancelled", true);
                        call.resolve(response);
                    } else {
                        call.reject("No pudimos iniciar sesión con Google. Volvé a intentar.", error);
                    }
                }
            }
        );
    }

    @Override
    protected void handleOnDestroy() {
        if (cancellationSignal != null) cancellationSignal.cancel();
        super.handleOnDestroy();
    }
}
