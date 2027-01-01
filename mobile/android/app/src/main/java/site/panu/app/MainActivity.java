package site.panu.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(PanuNativePlugin.class);
        registerPlugin(PanuBillingPlugin.class);
        registerPlugin(PanuIntegrityPlugin.class);
        registerPlugin(PanuGalleryPlugin.class);
        // Téléphones : affichage vertical. Tablettes et grands écrans (600 dp et plus) : les deux orientations.
        if (getResources().getConfiguration().smallestScreenWidthDp < 600) setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Canaux Appels / Messages / Activités prêts dès le premier lancement : aucune sonnerie n'est jouée ici.
        PanuNotifications.ensureChannels(this);
        handleDownloads();
        enablePasskeys();
        openPanuLink(getIntent());
        openNotification(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        openPanuLink(intent);
        openNotification(intent);
    }

    /**
     * Lien de téléchargement https suivi dans PANU : confié au gestionnaire de téléchargement d'Android
     * (progression et reprise dans la barre de notifications, fichier dans Téléchargements/PANU).
     * Les fichiers fabriqués sur l'appareil passent par PanuNativePlugin.saveFile*.
     */
    private void handleDownloads() {
        WebView webView = bridge == null ? null : bridge.getWebView();
        if (webView == null) return;
        webView.setDownloadListener((url, userAgent, disposition, mime, length) -> {
            if (url == null || !url.startsWith("https://")) return;
            if (Build.VERSION.SDK_INT < 29 && checkSelfPermission(android.Manifest.permission.WRITE_EXTERNAL_STORAGE) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[] { android.Manifest.permission.WRITE_EXTERNAL_STORAGE }, 4201);
                android.widget.Toast.makeText(this, "Autorisez l'enregistrement de fichiers, puis relancez le téléchargement.", android.widget.Toast.LENGTH_LONG).show();
                return;
            }
            try {
                String name = android.webkit.URLUtil.guessFileName(url, disposition, mime).replaceAll("[^A-Za-z0-9._-]", "_");
                android.app.DownloadManager.Request r = new android.app.DownloadManager.Request(Uri.parse(url));
                if (mime != null && !mime.isEmpty()) r.setMimeType(mime);
                if (userAgent != null) r.addRequestHeader("User-Agent", userAgent);
                r.setTitle(name);
                r.setNotificationVisibility(android.app.DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                r.setDestinationInExternalPublicDir(android.os.Environment.DIRECTORY_DOWNLOADS, "PANU/" + name);
                android.app.DownloadManager dm = getSystemService(android.app.DownloadManager.class);
                if (dm == null) throw new IllegalStateException();
                dm.enqueue(r);
                android.widget.Toast.makeText(this, "Téléchargement lancé : suivez-le dans vos notifications.", android.widget.Toast.LENGTH_LONG).show();
            } catch (RuntimeException e) {
                android.widget.Toast.makeText(this, "Téléchargement impossible sur ce téléphone.", android.widget.Toast.LENGTH_LONG).show();
            }
        });
    }

    /** Passkeys (WebAuthn) de panu.site ; nécessite la déclaration de l'application dans assetlinks.json. */
    private void enablePasskeys() {
        WebView webView = bridge == null ? null : bridge.getWebView();
        if (webView != null && WebViewFeature.isFeatureSupported(WebViewFeature.WEB_AUTHENTICATION)) {
            WebSettingsCompat.setWebAuthenticationSupport(webView.getSettings(), WebSettingsCompat.WEB_AUTHENTICATION_SUPPORT_FOR_APP);
        }
    }

    /** Ouvre dans PANU un lien https://panu.site reçu depuis une autre application. */
    private void openPanuLink(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return;
        Uri uri = intent.getData();
        if (uri == null || !"https".equals(uri.getScheme())) return;
        String host = uri.getHost();
        if (!"panu.site".equals(host) && !"www.panu.site".equals(host)) return;
        WebView webView = bridge == null ? null : bridge.getWebView();
        if (webView != null) webView.post(() -> webView.loadUrl(uri.toString()));
    }

    /** Pendant un appel entrant, PANU peut s'afficher sur l'écran verrouillé ; le verrouillage reprend à la fin de l'appel. */
    void showOverLockScreen(boolean show) {
        if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(show); setTurnScreenOn(show); }
    }

    /** Ouverture depuis une notification PANU : destination autorisée, appel à décrocher, accusé d'ouverture. */
    private void openNotification(Intent intent) {
        if (intent == null) return;
        String path = intent.getStringExtra(PanuNotifications.EXTRA_PATH);
        if (path == null) return;
        String call = intent.getStringExtra(PanuNotifications.EXTRA_CALL);
        String accept = intent.getStringExtra(PanuNotifications.EXTRA_ACCEPT);
        String delivery = intent.getStringExtra(PanuNotifications.EXTRA_DELIVERY);
        String proof = intent.getStringExtra(PanuNotifications.EXTRA_PROOF);
        PanuNotifications.clearMessages(this, intent.getStringExtra(PanuNotifications.EXTRA_CONVERSATION));
        intent.removeExtra(PanuNotifications.EXTRA_PATH);
        intent.removeExtra(PanuNotifications.EXTRA_ACCEPT);
        String target = PanuNotifications.safePath(path);
        if (PanuNotifications.isUuid(call)) showOverLockScreen(true);
        if (PanuNotifications.isUuid(accept)) {
            PanuNotifications.cancelCall(this, accept);
            target = "/communication#decrocher=" + accept;
        }
        final String url = PanuNotifications.ORIGIN + target;
        WebView webView = bridge == null ? null : bridge.getWebView();
        if (webView != null) webView.post(() -> webView.loadUrl(url));
        new Thread(() -> PanuNotifications.receipt(delivery, proof, true)).start();
    }
}
