package site.panu.app;

import android.Manifest;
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

    @PluginMethod
    public void pushStatus(PluginCall call) {
        call.resolve(new JSObject().put("available", firebaseReady()).put("permission", notificationState()));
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
        call.resolve();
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
