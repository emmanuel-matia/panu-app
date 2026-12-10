package site.panu.app;

import android.graphics.Bitmap;
import androidx.annotation.NonNull;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

/** Reçoit les alertes PANU même application fermée et les affiche comme notifications système. */
public class PanuMessagingService extends FirebaseMessagingService {

    @Override
    public void onMessageReceived(@NonNull RemoteMessage message) {
        Map<String, String> d = message.getData();
        String type = d.get("type");
        if (type == null) return;
        long expiresAt;
        try { expiresAt = Long.parseLong(String.valueOf(d.get("expiresAt"))); } catch (NumberFormatException e) { return; }
        long remaining = expiresAt - System.currentTimeMillis();
        if (remaining <= 0) return;
        String callId = d.get("callId");
        if (type.equals("call-ended")) { PanuNotifications.cancelCall(this, callId); return; }
        if (!PanuNotifications.isUuid(d.get("deliveryId"))) return;
        switch (type) {
            case "incoming-call": {
                if (!PanuNotifications.isUuid(callId)) return;
                Bitmap avatar = PanuNotifications.fetchAvatar(d.get("avatar"));
                PanuNotifications.showCall(this, d, avatar, expiresAt - System.currentTimeMillis());
                break;
            }
            case "missed-call":
                if (!PanuNotifications.isUuid(callId)) return;
                PanuNotifications.showMissed(this, d, PanuNotifications.fetchAvatar(d.get("avatar")));
                break;
            case "message":
                if (!PanuNotifications.isUuid(d.get("conversationId"))) return;
                PanuNotifications.showMessage(this, d, PanuNotifications.fetchAvatar(d.get("avatar")));
                break;
            default:
                PanuNotifications.showActivity(this, d);
        }
        PanuNotifications.receipt(d.get("deliveryId"), d.get("receiptProof"), false);
    }

    @Override
    public void onNewToken(@NonNull String token) {
        // Le nouveau jeton est inscrit au compte connecté à la prochaine ouverture de PANU (jamais sans session).
    }
}
