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

/** Fonctions du téléphone offertes au site PANU : notifications, état sonore, appels, répertoire, envoi et enregistrement de fichiers. */
@CapacitorPlugin(
    name = "PanuNative",
    permissions = {
        @Permission(alias = "notifications", strings = { "android.permission.POST_NOTIFICATIONS" }),
        @Permission(alias = "contacts", strings = { Manifest.permission.READ_CONTACTS }),
        @Permission(alias = "storage", strings = { Manifest.permission.WRITE_EXTERNAL_STORAGE })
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
        if ("calls".equals(target) || "messages".equals(target)) {
            // Réglage Android du canal : l'utilisateur y choisit la sonnerie, le son, la vibration ou le silence.
            PanuNotifications.ensureChannels(c);
            Intent ch = new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, c.getPackageName())
                .putExtra(Settings.EXTRA_CHANNEL_ID, "calls".equals(target) ? PanuNotifications.CH_CALLS : PanuNotifications.CH_MESSAGES);
            try { c.startActivity(ch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); call.resolve(); return; }
            catch (RuntimeException e) { /* repli : réglages de notification de PANU ci-dessous */ }
        }
        if ("app".equals(target)) {
            // Fiche Android de PANU : autorisations (photos et vidéos, caméra, micro…).
            try { c.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); call.resolve(); }
            catch (RuntimeException e) { call.reject("Réglages indisponibles"); }
            return;
        }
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

    private JSObject channelState(NotificationManager nm, String id) {
        android.app.NotificationChannel ch = nm == null ? null : nm.getNotificationChannel(id);
        boolean enabled = ch != null && ch.getImportance() != NotificationManager.IMPORTANCE_NONE;
        return new JSObject().put("enabled", enabled).put("sound", enabled && ch.getSound() != null && ch.getImportance() >= NotificationManager.IMPORTANCE_DEFAULT)
            .put("vibration", enabled && ch.shouldVibrate());
    }

    /** État sonore du téléphone, en lecture seule : PANU s'y conforme et ne le modifie jamais. */
    @PluginMethod
    public void soundStatus(PluginCall call) {
        Context c = getContext();
        PanuNotifications.ensureChannels(c);
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        android.media.AudioManager am = c.getSystemService(android.media.AudioManager.class);
        int mode = am == null ? android.media.AudioManager.RINGER_MODE_NORMAL : am.getRingerMode();
        String ringer = mode == android.media.AudioManager.RINGER_MODE_SILENT ? "silent" : mode == android.media.AudioManager.RINGER_MODE_VIBRATE ? "vibrate" : "normal";
        boolean dnd = nm != null && nm.getCurrentInterruptionFilter() != NotificationManager.INTERRUPTION_FILTER_ALL
            && nm.getCurrentInterruptionFilter() != NotificationManager.INTERRUPTION_FILTER_UNKNOWN;
        android.os.Vibrator vib = c.getSystemService(android.os.Vibrator.class);
        call.resolve(new JSObject().put("ringer", ringer).put("dnd", dnd).put("vibrator", vib != null && vib.hasVibrator())
            .put("notifications", notificationState()).put("calls", channelState(nm, PanuNotifications.CH_CALLS)).put("messages", channelState(nm, PanuNotifications.CH_MESSAGES)));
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

    // --- Enregistrement d'un fichier dans le téléphone (Films, Images, Musique ou Téléchargements, dossier PANU) ---
    private Uri saveUri;
    private java.io.File saveLegacy;
    private java.io.OutputStream saveOut;
    private long saveBytes, saveExpected;
    private String saveFolder;
    private static final long SAVE_MAX_BYTES = 700L * 1024 * 1024;

    private void abortSave() {
        try { if (saveOut != null) saveOut.close(); } catch (java.io.IOException ignored) { }
        saveOut = null;
        try {
            if (saveUri != null) getContext().getContentResolver().delete(saveUri, null, null);
            if (saveLegacy != null) saveLegacy.delete();
        } catch (RuntimeException ignored) { }
        saveUri = null; saveLegacy = null; saveBytes = 0;
    }

    @PluginMethod
    public void saveFileBegin(PluginCall call) {
        if (Build.VERSION.SDK_INT < 29 && getPermissionState("storage") != PermissionState.GRANTED) {
            requestPermissionForAlias("storage", call, "savePermissionResult");
            return;
        }
        beginSave(call);
    }

    @PermissionCallback
    private void savePermissionResult(PluginCall call) {
        if (getPermissionState("storage") != PermissionState.GRANTED) { call.reject("Autorisez PANU à enregistrer des fichiers dans les réglages du téléphone.", "PERMISSION"); return; }
        beginSave(call);
    }

    private void beginSave(PluginCall call) {
        abortSave();
        String name = call.getString("name", "panu").replaceAll("[^A-Za-z0-9._-]", "_");
        if (name.isEmpty()) name = "panu";
        String mime = call.getString("mime", "application/octet-stream");
        long expected = call.getLong("size", 0L);
        if (expected > SAVE_MAX_BYTES) { call.reject("Fichier trop volumineux pour être enregistré.", "TOO_LARGE"); return; }
        try {
            long free = new android.os.StatFs(android.os.Environment.getExternalStorageDirectory().getPath()).getAvailableBytes();
            if (expected > 0 && free < expected + 8L * 1024 * 1024) { call.reject("Espace insuffisant sur le téléphone. Libérez de la place puis réessayez.", "NO_SPACE"); return; }
        } catch (RuntimeException ignored) { /* espace inconnu : l'écriture le dira */ }
        String type = mime.startsWith("video/") ? android.os.Environment.DIRECTORY_MOVIES : mime.startsWith("image/") ? android.os.Environment.DIRECTORY_PICTURES
            : mime.startsWith("audio/") ? android.os.Environment.DIRECTORY_MUSIC : android.os.Environment.DIRECTORY_DOWNLOADS;
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                String volume = android.provider.MediaStore.VOLUME_EXTERNAL_PRIMARY;
                Uri collection = mime.startsWith("video/") ? android.provider.MediaStore.Video.Media.getContentUri(volume)
                    : mime.startsWith("image/") ? android.provider.MediaStore.Images.Media.getContentUri(volume)
                    : mime.startsWith("audio/") ? android.provider.MediaStore.Audio.Media.getContentUri(volume)
                    : android.provider.MediaStore.Downloads.getContentUri(volume);
                android.content.ContentValues v = new android.content.ContentValues();
                v.put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, name);
                v.put(android.provider.MediaStore.MediaColumns.MIME_TYPE, mime);
                v.put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, type + "/PANU");
                v.put(android.provider.MediaStore.MediaColumns.IS_PENDING, 1);
                saveUri = getContext().getContentResolver().insert(collection, v);
                if (saveUri == null) { call.reject("Le téléphone a refusé de créer le fichier.", "CREATE"); return; }
                saveOut = getContext().getContentResolver().openOutputStream(saveUri);
            } else {
                java.io.File dir = new java.io.File(android.os.Environment.getExternalStoragePublicDirectory(type), "PANU");
                if (!dir.exists() && !dir.mkdirs()) { call.reject("Dossier PANU impossible à créer sur le téléphone.", "CREATE"); return; }
                int dot = name.lastIndexOf('.');
                String stem = dot > 0 ? name.substring(0, dot) : name, ext = dot > 0 ? name.substring(dot) : "";
                java.io.File f = new java.io.File(dir, name);
                for (int n = 1; f.exists() && n < 500; n++) f = new java.io.File(dir, stem + "-" + n + ext);
                saveLegacy = f;
                saveOut = new java.io.FileOutputStream(f);
            }
            if (saveOut == null) { abortSave(); call.reject("Le téléphone a refusé d'ouvrir le fichier.", "CREATE"); return; }
            saveBytes = 0; saveExpected = expected; saveFolder = type + "/PANU";
            call.resolve();
        } catch (java.io.IOException | RuntimeException e) { abortSave(); call.reject("Fichier impossible à créer sur le téléphone.", "CREATE"); }
    }

    @PluginMethod
    public void saveFileAppend(PluginCall call) {
        String data = call.getString("data");
        if (saveOut == null || data == null) { call.reject("Aucun enregistrement en cours.", "STATE"); return; }
        try {
            byte[] bytes = android.util.Base64.decode(data, android.util.Base64.DEFAULT);
            saveOut.write(bytes);
            saveBytes += bytes.length;
            if (saveBytes > SAVE_MAX_BYTES || (saveExpected > 0 && saveBytes > saveExpected)) { abortSave(); call.reject("Fichier plus volumineux qu'annoncé.", "TOO_LARGE"); return; }
            call.resolve(new JSObject().put("bytes", saveBytes));
        } catch (java.io.IOException | IllegalArgumentException e) { abortSave(); call.reject("Écriture interrompue : espace insuffisant ou stockage indisponible.", "WRITE"); }
    }

    /** Termine l'enregistrement et relit la taille réellement écrite : jamais de succès sans fichier présent. */
    @PluginMethod
    public void saveFileEnd(PluginCall call) {
        if (saveOut == null) { call.reject("Aucun enregistrement en cours.", "STATE"); return; }
        try {
            saveOut.flush(); saveOut.close(); saveOut = null;
            long written; Uri open;
            if (saveUri != null) {
                android.content.ContentValues v = new android.content.ContentValues();
                v.put(android.provider.MediaStore.MediaColumns.IS_PENDING, 0);
                getContext().getContentResolver().update(saveUri, v, null, null);
                try (android.os.ParcelFileDescriptor fd = getContext().getContentResolver().openFileDescriptor(saveUri, "r")) { written = fd == null ? -1 : fd.getStatSize(); }
                open = saveUri;
            } else if (saveLegacy != null) {
                written = saveLegacy.exists() ? saveLegacy.length() : -1;
                android.media.MediaScannerConnection.scanFile(getContext(), new String[] { saveLegacy.getAbsolutePath() }, null, null);
                open = androidx.core.content.FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", saveLegacy);
            } else { call.reject("Aucun enregistrement en cours.", "STATE"); return; }
            if (written <= 0 || written != saveBytes || (saveExpected > 0 && written != saveExpected)) { abortSave(); call.reject("Le fichier enregistré est incomplet. Réessayez.", "VERIFY"); return; }
            JSObject out = new JSObject().put("uri", open.toString()).put("bytes", written).put("folder", saveFolder);
            saveUri = null; saveLegacy = null; saveBytes = 0;
            call.resolve(out);
        } catch (java.io.IOException | RuntimeException e) { abortSave(); call.reject("Enregistrement impossible à terminer.", "WRITE"); }
    }

    @PluginMethod
    public void saveFileAbort(PluginCall call) { abortSave(); call.resolve(); }

    /** Ouvre un fichier que PANU vient d'enregistrer avec l'application du téléphone prévue pour ce type. */
    @PluginMethod
    public void openFile(PluginCall call) {
        String uri = call.getString("uri", "");
        if (!uri.startsWith("content://")) { call.reject("Fichier inconnu."); return; }
        try {
            Intent view = new Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse(uri), call.getString("mime", "*/*"))
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(view);
            call.resolve(new JSObject().put("opened", true));
        } catch (RuntimeException e) { call.resolve(new JSObject().put("opened", false)); }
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
