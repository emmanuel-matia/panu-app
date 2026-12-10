package site.panu.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import org.json.JSONObject;

/** Bouton « Refuser » d'une notification d'appel et remise à zéro du compteur de messages. */
public class CallActionReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (PanuNotifications.ACTION_CLEAR.equals(action)) {
            PanuNotifications.clearMessages(context, intent.getStringExtra(PanuNotifications.EXTRA_CONVERSATION));
            return;
        }
        if (!PanuNotifications.ACTION_DECLINE.equals(action)) return;
        PanuNotifications.cancelCall(context, intent.getStringExtra(PanuNotifications.EXTRA_CALL));
        String delivery = intent.getStringExtra(PanuNotifications.EXTRA_DELIVERY);
        String proof = intent.getStringExtra(PanuNotifications.EXTRA_PROOF);
        if (!PanuNotifications.isUuid(delivery) || !PanuNotifications.isProof(proof)) return;
        PendingResult pending = goAsync();
        new Thread(() -> {
            try { PanuNotifications.postJson("/api/public/push/call-action", new JSONObject().put("id", delivery).put("proof", proof).put("action", "decline")); }
            catch (Exception e) { /* sans réseau, l'appel expire côté serveur et devient manqué */ }
            finally { pending.finish(); }
        }).start();
    }
}
