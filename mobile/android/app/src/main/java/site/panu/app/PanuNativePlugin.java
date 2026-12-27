package site.panu.app;

import android.Manifest;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import android.database.Cursor;
import android.os.Build;
import android.provider.ContactsContract;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;
import java.util.LinkedHashMap;
import java.util.Map;

/** Fonctions du téléphone offertes au site PANU : inscription aux notifications, état des appels, répertoire. */
@CapacitorPlugin(
    name = "PanuNative",
    permissions = {
        @Permission(alias = "notifications", strings = { "android.permission.POST_NOTIFICATIONS" }),
        @Permission(alias = "contacts", strings = { Manifest.permission.READ_CONTACTS })
    }
)
public class PanuNativePlugin extends Plugin {
    private static final int MAX_CONTACTS = 5000;

    private boolean firebaseReady() {
        try { return !FirebaseApp.getApps(getContext()).isEmpty(); } catch (RuntimeException e) { return false; }
    }

    private String state(String alias) {
        PermissionState s = getPermissionState(alias);
        if (s == PermissionState.GRANTED) return "granted";
        return s == PermissionState.DENIED ? "denied" : "prompt";
    }

    private String notificationState() {
        boolean enabled = NotificationManagerCompat.from(getContext()).areNotificationsEnabled();
        if (Build.VERSION.SDK_INT < 33) return enabled ? "granted" : "denied";
        String s = state("notifications");
        return s.equals("granted") && !enabled ? "denied" : s;
    }

    /** Android 14+ : l'affichage plein écran d'un appel (écran verrouillé) est une autorisation distincte. */
    private boolean fullScreenAllowed() {
        if (Build.VERSION.SDK_INT < 34) return true;
        NotificationManager nm = getContext().getSystemService(NotificationManager.class);
        return nm == null || nm.canUseFullScreenIntent();
    }

    /** Vrai si Android ne restreint pas PANU en arrière-plan (lecture seule, aucune autorisation demandée). */
    private boolean batteryUnrestricted() {
        try {
            android.os.PowerManager pm = getContext().getSystemService(android.os.PowerManager.class);
            return pm == null || pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
        } catch (RuntimeException e) { return true; }
    }

    @PluginMethod
    public void pushStatus(PluginCall call) {
        call.resolve(new JSObject().put("available", firebaseReady()).put("permission", notificationState())
            .put("fullScreen", fullScreenAllowed()).put("battery", batteryUnrestricted()));
    }

    /** Ouvre le réglage Android de PANU : notifications, affichage plein écran des appels, ou liste des restrictions de batterie. */
    @PluginMethod
    public void openSettings(PluginCall call) {
        Context c = getContext();
        Uri pkg = Uri.parse("package:" + c.getPackageName());
        String target = call.getString("target");
        Intent i = "battery".equals(target) ? new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
            : "fullScreen".equals(target) && Build.VERSION.SDK_INT >= 34
            ? new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, pkg)
            : new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, c.getPackageName());
        try { c.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
        catch (RuntimeException e) {
            try { c.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
            catch (RuntimeException ignored) { call.reject("Réglages indisponibles"); return; }
        }
        call.resolve();
    }

    @PluginMethod
    public void requestPush(PluginCall call) {
        if (!firebaseReady()) { call.resolve(new JSObject().put("available", false).put("permission", notificationState())); return; }
        boolean request = Boolean.TRUE.equals(call.getBoolean("request", false));
        if (request && Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "pushPermissionResult");
            return;
        }
        finishPush(call);
    }

    @PermissionCallback
    private void pushPermissionResult(PluginCall call) { finishPush(call); }

    private void finishPush(PluginCall call) {
        String permission = notificationState();
        if (!permission.equals("granted")) { call.resolve(new JSObject().put("available", true).put("permission", permission)); return; }
        PanuNotifications.ensureChannels(getContext());
        FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> {
            if (task.isSuccessful() && task.getResult() != null) call.resolve(new JSObject().put("available", true).put("permission", "granted").put("token", task.getResult()));
            else call.reject("Inscription Firebase indisponible");
        });
    }

    @PluginMethod
    public void deleteToken(PluginCall call) {
        if (!firebaseReady()) { call.resolve(); return; }
        FirebaseMessaging.getInstance().deleteToken().addOnCompleteListener(task -> call.resolve());
    }

    /** Le site signale l'état de l'appel : la sonnerie s'arrête dès qu'il ne sonne plus, l'écran verrouillé reprend à la fin. */
    // --- Envoi d'un fichier (vidéo PANU) à une autre application : TikTok, YouTube ou le choix d'Android ---
    private java.io.File shareFile;
    private java.io.FileOutputStream shareOut;
    private static final long SHARE_MAX_BYTES = 80L * 1024 * 1024;

    private void closeShare() {
        try { if (shareOut != null) shareOut.close(); } catch (java.io.IOException ignored) { }
        shareOut = null;
    }

    @PluginMethod
    public void shareFileBegin(PluginCall call) {
        try {
            closeShare();
            java.io.File dir = new java.io.File(getContext().getCacheDir(), "partage");
            if (!dir.exists() && !dir.mkdirs()) { call.reject("Dossier de partage indisponible."); return; }
            java.io.File[] old = dir.listFiles();
            if (old != null) for (java.io.File f : old) f.delete();
            String name = call.getString("name", "panu-video.mp4").replaceAll("[^A-Za-z0-9._-]", "_");
            shareFile = new java.io.File(dir, name.isEmpty() ? "panu-video.mp4" : name);
            shareOut = new java.io.FileOutputStream(shareFile);
            call.resolve();
        } catch (java.io.IOException e) { call.reject("Fichier de partage impossible à créer."); }
    }

    @PluginMethod
    public void shareFileAppend(PluginCall call) {
        String data = call.getString("data");
        if (shareOut == null || shareFile == null || data == null) { call.reject("Aucun envoi en cours."); return; }
        try {
            shareOut.write(android.util.Base64.decode(data, android.util.Base64.DEFAULT));
            if (shareFile.length() > SHARE_MAX_BYTES) { closeShare(); shareFile.delete(); call.reject("Fichier trop volumineux."); return; }
            call.resolve();
        } catch (java.io.IOException | IllegalArgumentException e) { call.reject("Écriture du fichier impossible."); }
    }

    private boolean installed(String pkg) {
        try { getContext().getPackageManager().getPackageInfo(pkg, 0); return true; }
        catch (android.content.pm.PackageManager.NameNotFoundException e) { return false; }
    }

    @PluginMethod
    public void shareFileSend(PluginCall call) {
        closeShare();
        if (shareFile == null || !shareFile.exists() || shareFile.length() == 0) { call.reject("Aucun fichier à envoyer."); return; }
        String mime = call.getString("mime", "video/mp4");
        String target = call.getString("target", "any");
        String[] packages = "tiktok".equals(target) ? new String[] { "com.zhiliaoapp.musically", "com.ss.android.ugc.trill" }
            : "youtube".equals(target) ? new String[] { "com.google.android.youtube" } : new String[0];
        try {
            Uri uri = androidx.core.content.FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", shareFile);
            Intent send = new Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, uri)
                .putExtra(Intent.EXTRA_TITLE, call.getString("title", "PANU")).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            send.setClipData(android.content.ClipData.newRawUri("PANU", uri));
            for (String pkg : packages) {
                if (!installed(pkg)) continue;
                try {
                    getContext().startActivity(new Intent(send).setPackage(pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                    call.resolve(new JSObject().put("opened", true).put("direct", true));
                    return;
                } catch (android.content.ActivityNotFoundException ignored) { }
            }
            Intent chooser = Intent.createChooser(send, "Partager la vidéo").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getContext().startActivity(chooser);
            call.resolve(new JSObject().put("opened", true).put("direct", false));
        } catch (RuntimeException e) {
            call.resolve(new JSObject().put("opened", false).put("direct", false));
        }
    }

    @PluginMethod
    public void callState(PluginCall call) {
        String callId = call.getString("callId");
        boolean ringing = Boolean.TRUE.equals(call.getBoolean("ringing", false));
        boolean active = Boolean.TRUE.equals(call.getBoolean("active", false));
        if (!ringing) PanuNotifications.cancelCall(getContext(), callId);
        if (!active && getActivity() instanceof MainActivity) {
            MainActivity activity = (MainActivity) getActivity();
            activity.runOnUiThread(() -> activity.showOverLockScreen(false));
        }
        // « notified » : la sonnerie du téléphone est bien en cours ; sinon le site sonne lui-même.
        call.resolve(new JSObject().put("notified", ringing && PanuNotifications.callShowing(getContext(), callId)));
    }

    @PluginMethod
    public void readContacts(PluginCall call) {
        if (getPermissionState("contacts") != PermissionState.GRANTED) { requestPermissionForAlias("contacts", call, "contactsPermissionResult"); return; }
        loadContacts(call);
    }

    @PermissionCallback
    private void contactsPermissionResult(PluginCall call) {
        if (getPermissionState("contacts") != PermissionState.GRANTED) { call.resolve(new JSObject().put("permission", state("contacts")).put("contacts", new JSArray())); return; }
        loadContacts(call);
    }

    /** Lit noms et numéros sur le téléphone ; rien n'est envoyé ici, le site ne compare que les numéros après accord. */
    private void loadContacts(PluginCall call) {
        new Thread(() -> {
            Map<Long, JSObject> byContact = new LinkedHashMap<>();
            String[] projection = { ContactsContract.CommonDataKinds.Phone.CONTACT_ID, ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME, ContactsContract.CommonDataKinds.Phone.NUMBER };
            try (Cursor cursor = getContext().getContentResolver().query(ContactsContract.CommonDataKinds.Phone.CONTENT_URI, projection, null, null, ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " ASC")) {
                while (cursor != null && cursor.moveToNext()) {
                    long id = cursor.getLong(0);
                    String number = cursor.getString(2);
                    if (number == null || number.trim().isEmpty()) continue;
                    JSObject contact = byContact.get(id);
                    if (contact == null) {
                        if (byContact.size() >= MAX_CONTACTS) continue;
                        String name = cursor.getString(1);
                        contact = new JSObject().put("name", name == null || name.trim().isEmpty() ? "Contact" : name.trim()).put("numbers", new JSArray());
                        byContact.put(id, contact);
                    }
                    ((JSArray) contact.opt("numbers")).put(number.trim());
                }
            } catch (Exception e) { call.reject("Lecture du répertoire impossible"); return; }
            JSArray contacts = new JSArray();
            for (JSObject contact : byContact.values()) contacts.put(contact);
            call.resolve(new JSObject().put("permission", "granted").put("contacts", contacts));
        }).start();
    }
}
