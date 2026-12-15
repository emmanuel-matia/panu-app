package site.panu.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.core.integrity.IntegrityManagerFactory;
import com.google.android.play.core.integrity.StandardIntegrityManager;
import com.google.android.play.core.integrity.StandardIntegrityManager.PrepareIntegrityTokenRequest;
import com.google.android.play.core.integrity.StandardIntegrityManager.StandardIntegrityTokenProvider;
import com.google.android.play.core.integrity.StandardIntegrityManager.StandardIntegrityTokenRequest;

/**
 * Play Integrity. Ce code demande seulement à Google Play un jeton opaque lié au défi du serveur PANU et le
 * transmet au site : il ne lit et ne décide aucun verdict. Le serveur PANU fait déchiffrer le jeton par Google.
 */
@CapacitorPlugin(name = "PanuIntegrity")
public class PanuIntegrityPlugin extends Plugin {
    private StandardIntegrityTokenProvider provider;
    private long providerProject;

    @PluginMethod
    public void request(PluginCall call) {
        String hash = call.getString("requestHash", "");
        long project;
        try { project = Long.parseLong(call.getString("cloudProjectNumber", "")); } catch (NumberFormatException e) { call.reject("Projet invalide"); return; }
        if (hash == null || hash.isEmpty() || hash.length() > 500 || project <= 0) { call.reject("Demande invalide"); return; }
        request(call, hash, project, true);
    }

    private void request(PluginCall call, String hash, long project, boolean retry) {
        StandardIntegrityTokenProvider current;
        synchronized (this) { current = providerProject == project ? provider : null; }
        if (current == null) { prepare(call, hash, project); return; }
        try {
            current.request(StandardIntegrityTokenRequest.builder().setRequestHash(hash).build())
                .addOnSuccessListener(response -> {
                    JSObject result = new JSObject();
                    result.put("token", response.token());
                    call.resolve(result);
                })
                .addOnFailureListener(error -> {
                    // Un fournisseur de jetons expiré est préparé de nouveau une seule fois.
                    synchronized (this) { provider = null; }
                    if (retry) request(call, hash, project, false); else call.reject("Contrôle indisponible");
                });
        } catch (RuntimeException e) { call.reject("Contrôle indisponible"); }
    }

    private void prepare(PluginCall call, String hash, long project) {
        try {
            StandardIntegrityManager manager = IntegrityManagerFactory.createStandard(getContext().getApplicationContext());
            manager.prepareIntegrityToken(PrepareIntegrityTokenRequest.builder().setCloudProjectNumber(project).build())
                .addOnSuccessListener(prepared -> {
                    synchronized (this) { provider = prepared; providerProject = project; }
                    request(call, hash, project, false);
                })
                .addOnFailureListener(error -> call.reject("Contrôle indisponible"));
        } catch (RuntimeException e) { call.reject("Contrôle indisponible"); }
    }
}
