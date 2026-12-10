package site.panu.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.PorterDuff;
import android.graphics.PorterDuffXfermode;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.Person;
import androidx.core.graphics.drawable.IconCompat;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.regex.Pattern;
import org.json.JSONObject;

/** Notifications système de PANU : appels (sonnerie du téléphone, Décrocher/Refuser), messages et activités. */
final class PanuNotifications {
    static final String ORIGIN = "https://panu.site";
    static final String CH_CALLS = "panu_calls_v1";
    static final String CH_MESSAGES = "panu_messages_v1";
    static final String CH_ACTIVITY = "panu_activity_v1";
    static final String ACTION_DECLINE = "site.panu.app.DECLINE_CALL";
    static final String ACTION_CLEAR = "site.panu.app.CLEAR_MESSAGES";
    static final String EXTRA_PATH = "panu_path";
    static final String EXTRA_ACCEPT = "panu_accept_call";
    static final String EXTRA_CALL = "panu_call";
    static final String EXTRA_DELIVERY = "panu_delivery";
    static final String EXTRA_PROOF = "panu_proof";
    static final String EXTRA_CONVERSATION = "panu_conversation";
    private static final String COUNTS = "panu_message_counts";
    private static final Pattern UUID = Pattern.compile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$");
    private static final Pattern PROOF = Pattern.compile("^[a-f0-9]{64}$");
    private static final Pattern MESSAGES_PATH = Pattern.compile("^/messages\\?conversation=[0-9a-fA-F-]{36}$");
    private static final Pattern ITEM_PATH = Pattern.compile("^/(?:live|p)/[0-9a-fA-F-]{36}$");
    private static final int IMMUTABLE = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

    private PanuNotifications() {}

    static boolean isUuid(String v) { return v != null && UUID.matcher(v).matches(); }
    static boolean isProof(String v) { return v != null && PROOF.matcher(v).matches(); }

    /** Mêmes destinations autorisées que le site (push-rules.ts) et le service web (firebase-messaging-sw.js). */
    static String safePath(String path) {
        if (path == null) return "/notifications";
        if (path.equals("/communication") || path.equals("/notifications")) return path;
        if (MESSAGES_PATH.matcher(path).matches() || ITEM_PATH.matcher(path).matches()) return path;
        return "/notifications";
    }

    static void ensureChannels(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel calls = new NotificationChannel(CH_CALLS, "Appels entrants", NotificationManager.IMPORTANCE_HIGH);
        calls.setDescription("Sonnerie des appels audio et vidéo PANU");
        calls.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE), new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        calls.enableVibration(true);
        calls.setVibrationPattern(new long[] {0, 700, 400, 700, 400, 700, 1200});
        calls.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(calls);
        NotificationChannel messages = new NotificationChannel(CH_MESSAGES, "Messages", NotificationManager.IMPORTANCE_HIGH);
        messages.setDescription("Nouveaux messages et appels manqués");
        messages.enableVibration(true);
        nm.createNotificationChannel(messages);
        NotificationChannel activity = new NotificationChannel(CH_ACTIVITY, "Activités", NotificationManager.IMPORTANCE_DEFAULT);
        activity.setDescription("Abonnés, commentaires, directs et autres activités");
        nm.createNotificationChannel(activity);
    }

    private static int callNotificationId(String callId) { return ("call-" + callId).hashCode(); }
    private static int messageNotificationId(String conversationId) { return ("msg-" + conversationId).hashCode(); }

    private static Intent open(Context c, String unique, Map<String, String> d) {
        Intent i = new Intent(c, MainActivity.class);
        i.setAction("site.panu.app.OPEN." + unique);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        i.putExtra(EXTRA_PATH, safePath(d.get("path")));
        i.putExtra(EXTRA_DELIVERY, d.get("deliveryId"));
        i.putExtra(EXTRA_PROOF, d.get("receiptProof"));
        return i;
    }

    private static void post(Context c, int id, Notification n) {
        try { NotificationManagerCompat.from(c).notify(id, n); } catch (SecurityException e) { /* notifications refusées par l'utilisateur */ }
    }

    static void showCall(Context c, Map<String, String> d, Bitmap avatar, long remainingMs) {
        ensureChannels(c);
        String callId = d.get("callId");
        boolean video = "video".equals(d.get("kind"));
        String name = text(d.get("name"), "Membre PANU");
        int id = callNotificationId(callId);

        Intent full = open(c, "call." + callId, d).putExtra(EXTRA_CALL, callId);
        PendingIntent fullPi = PendingIntent.getActivity(c, id, full, IMMUTABLE);
        Intent accept = open(c, "accept." + callId, d).putExtra(EXTRA_CALL, callId).putExtra(EXTRA_ACCEPT, callId);
        PendingIntent acceptPi = PendingIntent.getActivity(c, id + 1, accept, IMMUTABLE);
        Intent decline = new Intent(c, CallActionReceiver.class).setAction(ACTION_DECLINE)
            .putExtra(EXTRA_CALL, callId).putExtra(EXTRA_DELIVERY, d.get("deliveryId")).putExtra(EXTRA_PROOF, d.get("receiptProof"));
        PendingIntent declinePi = PendingIntent.getBroadcast(c, id + 2, decline, IMMUTABLE);

        Person.Builder person = new Person.Builder().setName(name).setImportant(true);
        if (avatar != null) person.setIcon(IconCompat.createWithBitmap(avatar));
        String body = video ? "Appel vidéo PANU entrant" : "Appel audio PANU entrant";
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CH_CALLS)
            .setSmallIcon(R.drawable.ic_stat_call).setContentTitle(name).setContentText(body)
            .setCategory(NotificationCompat.CATEGORY_CALL).setPriority(NotificationCompat.PRIORITY_MAX)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC).setOngoing(true).setAutoCancel(false)
            .setContentIntent(fullPi).setFullScreenIntent(fullPi, true)
            .setTimeoutAfter(Math.max(1000L, remainingMs)).setColor(0xFF4F46E5);
        if (avatar != null) b.setLargeIcon(avatar);
        Notification n;
        try {
            n = new NotificationCompat.Builder(c, b.build())
                .setStyle(NotificationCompat.CallStyle.forIncomingCall(person.build(), declinePi, acceptPi).setIsVideo(video)).build();
        } catch (RuntimeException e) {
            n = b.addAction(0, "Refuser", declinePi).addAction(0, "Décrocher", acceptPi).build();
        }
        // La sonnerie du téléphone se répète jusqu'à la réponse, au refus ou à l'expiration de l'appel.
        n.flags |= Notification.FLAG_INSISTENT;
        try { NotificationManagerCompat.from(c).notify(id, n); }
        catch (SecurityException e) { /* notifications refusées */ }
        catch (RuntimeException e) {
            Notification plain = b.addAction(0, "Refuser", declinePi).addAction(0, "Décrocher", acceptPi).build();
            plain.flags |= Notification.FLAG_INSISTENT;
            post(c, id, plain);
        }
    }

    /** Vrai si la notification d'appel (donc la sonnerie du téléphone) est affichée pour cet appel. */
    static boolean callShowing(Context c, String callId) {
        if (!isUuid(callId)) return false;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return false;
        int id = callNotificationId(callId);
        try { for (android.service.notification.StatusBarNotification n : nm.getActiveNotifications()) if (n.getId() == id) return true; }
        catch (RuntimeException e) { return false; }
        return false;
    }

    static void cancelCall(Context c, String callId) {
        if (isUuid(callId)) NotificationManagerCompat.from(c).cancel(callNotificationId(callId));
    }

    static void showMissed(Context c, Map<String, String> d, Bitmap avatar) {
        ensureChannels(c);
        String callId = d.get("callId");
        cancelCall(c, callId);
        int id = ("missed-" + callId).hashCode();
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CH_MESSAGES)
            .setSmallIcon(R.drawable.ic_stat_call).setContentTitle(text(d.get("name"), "PANU"))
            .setContentText(text(d.get("body"), "Appel manqué")).setCategory(NotificationCompat.CATEGORY_MISSED_CALL)
            .setPriority(NotificationCompat.PRIORITY_HIGH).setAutoCancel(true).setColor(0xFF4F46E5)
            .setContentIntent(PendingIntent.getActivity(c, id, open(c, "missed." + callId, d), IMMUTABLE));
        if (avatar != null) b.setLargeIcon(avatar);
        post(c, id, b.build());
    }

    static void showMessage(Context c, Map<String, String> d, Bitmap avatar) {
        ensureChannels(c);
        String conversation = d.get("conversationId");
        int id = messageNotificationId(conversation);
        android.content.SharedPreferences counts = c.getSharedPreferences(COUNTS, Context.MODE_PRIVATE);
        int count = counts.getInt(conversation, 0) + 1;
        counts.edit().putInt(conversation, count).apply();
        String body = text(d.get("body"), "Nouveau message");
        Intent clear = new Intent(c, CallActionReceiver.class).setAction(ACTION_CLEAR).putExtra(EXTRA_CONVERSATION, conversation);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CH_MESSAGES)
            .setSmallIcon(R.drawable.ic_stat_message).setContentTitle(text(d.get("name"), "PANU"))
            .setContentText(count > 1 ? count + " nouveaux messages · " + body : body)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE).setPriority(NotificationCompat.PRIORITY_HIGH)
            .setNumber(count).setAutoCancel(true).setColor(0xFF4F46E5)
            .setDeleteIntent(PendingIntent.getBroadcast(c, id, clear, IMMUTABLE))
            .setContentIntent(PendingIntent.getActivity(c, id, open(c, "msg." + conversation, d).putExtra(EXTRA_CONVERSATION, conversation), IMMUTABLE));
        if (avatar != null) b.setLargeIcon(avatar);
        post(c, id, b.build());
    }

    static void clearMessages(Context c, String conversation) {
        if (!isUuid(conversation)) return;
        c.getSharedPreferences(COUNTS, Context.MODE_PRIVATE).edit().remove(conversation).apply();
        NotificationManagerCompat.from(c).cancel(messageNotificationId(conversation));
    }

    static void showActivity(Context c, Map<String, String> d) {
        ensureChannels(c);
        String delivery = d.get("deliveryId");
        int id = ("act-" + delivery).hashCode();
        post(c, id, new NotificationCompat.Builder(c, CH_ACTIVITY)
            .setSmallIcon(R.drawable.ic_stat_bell).setContentTitle(text(d.get("title"), "PANU"))
            .setContentText(text(d.get("body"), "Ouvrez PANU pour consulter cette activité."))
            .setAutoCancel(true).setColor(0xFF4F46E5)
            .setContentIntent(PendingIntent.getActivity(c, id, open(c, "act." + delivery, d), IMMUTABLE)).build());
    }

    private static String text(String v, String fallback) { return v == null || v.trim().isEmpty() ? fallback : v.trim(); }

    /** Photo de profil signée par le serveur PANU, arrondie ; null si indisponible. Appel bloquant. */
    static Bitmap fetchAvatar(String url) {
        if (url == null || !url.startsWith("https://")) return null;
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(url).openConnection();
            conn.setConnectTimeout(1500); conn.setReadTimeout(1500);
            try (InputStream in = conn.getInputStream()) {
                Bitmap src = BitmapFactory.decodeStream(in);
                if (src == null) return null;
                int size = Math.min(src.getWidth(), src.getHeight());
                Bitmap out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
                Canvas canvas = new Canvas(out);
                Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
                canvas.drawCircle(size / 2f, size / 2f, size / 2f, paint);
                paint.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.SRC_IN));
                canvas.drawBitmap(src, (size - src.getWidth()) / 2f, (size - src.getHeight()) / 2f, paint);
                return out;
            }
        } catch (Exception e) { return null; }
        finally { if (conn != null) conn.disconnect(); }
    }

    /** Envoi bloquant vers une route publique PANU authentifiée par la preuve de livraison. */
    static boolean postJson(String path, JSONObject body) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(ORIGIN + path).openConnection();
            conn.setRequestMethod("POST"); conn.setDoOutput(true);
            conn.setConnectTimeout(6000); conn.setReadTimeout(6000);
            conn.setRequestProperty("Content-Type", "application/json");
            try (OutputStream out = conn.getOutputStream()) { out.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
            int status = conn.getResponseCode();
            return status >= 200 && status < 300;
        } catch (Exception e) { return false; }
        finally { if (conn != null) conn.disconnect(); }
    }

    static void receipt(String delivery, String proof, boolean opened) {
        if (!isUuid(delivery) || !isProof(proof)) return;
        try { postJson("/api/public/push/receipt", new JSONObject().put("id", delivery).put("proof", proof).put("opened", opened)); }
        catch (Exception e) { /* un accusé non envoyé n'est jamais compté */ }
    }
}
