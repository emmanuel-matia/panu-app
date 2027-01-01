package site.panu.app;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Size;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.ByteArrayOutputStream;
import java.io.FileInputStream;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Galerie du téléphone pour le Studio PANU : albums, photos et vidéos lus dans MediaStore après accord.
 * Lecture seule ; rien n'est envoyé ici, le site ne reçoit que les médias que le membre choisit.
 */
@CapacitorPlugin(
    name = "PanuGallery",
    permissions = {
        // Android 13+ : photos et vidéos seulement (jamais l'audio ni les autres fichiers).
        @Permission(alias = "media", strings = { "android.permission.READ_MEDIA_IMAGES", "android.permission.READ_MEDIA_VIDEO" }),
        // Android 14+ : l'utilisateur peut n'ouvrir que certaines photos et vidéos.
        @Permission(alias = "mediaPartial", strings = { "android.permission.READ_MEDIA_VISUAL_USER_SELECTED" }),
        // Android 8 à 12.
        @Permission(alias = "mediaLegacy", strings = { Manifest.permission.READ_EXTERNAL_STORAGE })
    }
)
public class PanuGalleryPlugin extends Plugin {
    private static final Uri FILES = MediaStore.Files.getContentUri("external");
    private static final int TYPE_IMAGE = 1, TYPE_VIDEO = 3;
    private static final int PAGE_MAX = 120, ALBUM_SCAN_MAX = 100000, CHUNK_MAX = 1024 * 1024;
    private static final String SORT = "date_modified DESC, _id DESC";
    private final ExecutorService worker = Executors.newFixedThreadPool(3);

    private boolean has(String permission) {
        return ContextCompat.checkSelfPermission(getContext(), permission) == PackageManager.PERMISSION_GRANTED;
    }

    /** « granted » : toute la galerie ; « limited » : la sélection faite par l'utilisateur (Android 14+) ; « none » : aucun accès. */
    private String access() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (has("android.permission.READ_MEDIA_IMAGES") || has("android.permission.READ_MEDIA_VIDEO")) return "granted";
            if (Build.VERSION.SDK_INT >= 34 && has("android.permission.READ_MEDIA_VISUAL_USER_SELECTED")) return "limited";
            return "none";
        }
        return has(Manifest.permission.READ_EXTERNAL_STORAGE) ? "granted" : "none";
    }

    @PluginMethod
    public void status(PluginCall call) {
        String a = access();
        call.resolve(new JSObject().put("access", a.equals("none") ? "prompt" : a).put("sdk", Build.VERSION.SDK_INT));
    }

    /** Demande l'accès ; sur Android 14+, redemander permet aussi de modifier la sélection partielle. */
    @PluginMethod
    public void request(PluginCall call) {
        if (access().equals("granted")) { call.resolve(new JSObject().put("access", "granted")); return; }
        if (Build.VERSION.SDK_INT >= 34) requestPermissionForAliases(new String[] { "media", "mediaPartial" }, call, "accessResult");
        else if (Build.VERSION.SDK_INT >= 33) requestPermissionForAlias("media", call, "accessResult");
        else requestPermissionForAlias("mediaLegacy", call, "accessResult");
    }

    @PermissionCallback
    private void accessResult(PluginCall call) {
        String a = access();
        call.resolve(new JSObject().put("access", a.equals("none") ? "denied" : a));
    }

    private String where(String kind, String album, List<String> args) {
        String w = "photo".equals(kind) ? "media_type=" + TYPE_IMAGE : "video".equals(kind) ? "media_type=" + TYPE_VIDEO
            : "(media_type=" + TYPE_IMAGE + " OR media_type=" + TYPE_VIDEO + ")";
        w += " AND _size>0";
        if (album != null && !album.isEmpty()) { w += " AND bucket_id=?"; args.add(album); }
        return w;
    }

    private boolean refuse(PluginCall call) {
        if (!access().equals("none")) return false;
        call.reject("Accès aux photos et vidéos non autorisé.", "PERMISSION");
        return true;
    }

    private static Uri mediaUri(boolean video, long id) {
        return ContentUris.withAppendedId(video ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id);
    }

    /** Albums réels du téléphone (dossiers de MediaStore) avec leur nombre de médias et leur média le plus récent. */
    @PluginMethod
    public void albums(PluginCall call) {
        if (refuse(call)) return;
        String kind = call.getString("kind", "all");
        worker.execute(() -> {
            Map<String, JSObject> byBucket = new LinkedHashMap<>();
            int total = 0;
            List<String> args = new ArrayList<>();
            String[] projection = { "bucket_id", "bucket_display_name", "_id", "media_type" };
            try (Cursor c = getContext().getContentResolver().query(FILES, projection, where(kind, null, args), args.toArray(new String[0]), SORT)) {
                while (c != null && c.moveToNext() && total < ALBUM_SCAN_MAX) {
                    total++;
                    String bucket = c.getString(0);
                    if (bucket == null) continue;
                    JSObject album = byBucket.get(bucket);
                    if (album == null) {
                        String name = c.getString(1);
                        album = new JSObject().put("id", bucket).put("name", name == null || name.trim().isEmpty() ? "Stockage" : name.trim())
                            .put("count", 0).put("coverId", String.valueOf(c.getLong(2))).put("coverKind", c.getInt(3) == TYPE_VIDEO ? "video" : "photo");
                        byBucket.put(bucket, album);
                    }
                    album.put("count", album.optInt("count") + 1);
                }
            } catch (Exception e) { call.reject("Lecture des albums impossible.", "READ"); return; }
            JSArray albums = new JSArray();
            for (JSObject album : byBucket.values()) albums.put(album);
            call.resolve(new JSObject().put("total", total).put("albums", albums).put("access", access()));
        });
    }

    /** Une page de médias, du plus récent au plus ancien : `kind` = all | video | photo, `album` = dossier ou vide. */
    @PluginMethod
    public void list(PluginCall call) {
        if (refuse(call)) return;
        String kind = call.getString("kind", "all");
        String albumId = call.getString("album", "");
        int offset = Math.max(0, call.getInt("offset", 0));
        int limit = Math.max(1, Math.min(PAGE_MAX, call.getInt("limit", 60)));
        worker.execute(() -> {
            boolean q = Build.VERSION.SDK_INT >= 29;
            String[] projection = q
                ? new String[] { "_id", "media_type", "_display_name", "mime_type", "_size", "date_modified", "width", "height", "duration" }
                : new String[] { "_id", "media_type", "_display_name", "mime_type", "_size", "date_modified", "width", "height" };
            List<String> args = new ArrayList<>();
            JSArray items = new JSArray();
            int total = 0;
            try (Cursor c = getContext().getContentResolver().query(FILES, projection, where(kind, albumId, args), args.toArray(new String[0]), SORT)) {
                if (c != null) {
                    total = c.getCount();
                    if (c.moveToPosition(offset)) {
                        int n = 0;
                        do {
                            long id = c.getLong(0);
                            boolean video = c.getInt(1) == TYPE_VIDEO;
                            String name = c.getString(2), mime = c.getString(3);
                            JSObject item = new JSObject().put("id", String.valueOf(id)).put("kind", video ? "video" : "photo")
                                .put("name", name == null ? (video ? "video" : "photo") : name).put("mime", mime == null ? "" : mime)
                                .put("size", c.getLong(4)).put("modified", c.getLong(5) * 1000L)
                                .put("width", c.getInt(6)).put("height", c.getInt(7)).put("uri", mediaUri(video, id).toString());
                            if (q && video && !c.isNull(8)) item.put("ms", c.getLong(8));
                            items.put(item);
                            n++;
                        } while (n < limit && c.moveToNext());
                    }
                }
            } catch (Exception e) { call.reject("Lecture de la galerie impossible.", "READ"); return; }
            call.resolve(new JSObject().put("total", total).put("items", items).put("access", access()));
        });
    }

    private static Long mediaId(PluginCall call) {
        try { return Long.parseLong(call.getString("id", "")); } catch (NumberFormatException e) { return null; }
    }

    /** Vignette JPEG (base64) d'une photo ou d'une vidéo, fabriquée par Android. */
    @PluginMethod
    public void thumb(PluginCall call) {
        if (refuse(call)) return;
        Long id = mediaId(call);
        if (id == null) { call.reject("Média inconnu.", "ID"); return; }
        boolean video = "video".equals(call.getString("kind"));
        int side = Math.max(96, Math.min(512, call.getInt("size", 256)));
        worker.execute(() -> {
            try {
                ContentResolver r = getContext().getContentResolver();
                Bitmap b;
                if (Build.VERSION.SDK_INT >= 29) b = r.loadThumbnail(mediaUri(video, id), new Size(side, side), null);
                else b = video ? MediaStore.Video.Thumbnails.getThumbnail(r, id, MediaStore.Video.Thumbnails.MINI_KIND, null)
                    : MediaStore.Images.Thumbnails.getThumbnail(r, id, MediaStore.Images.Thumbnails.MINI_KIND, null);
                if (b == null) { call.reject("Vignette indisponible.", "THUMB"); return; }
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                b.compress(Bitmap.CompressFormat.JPEG, 72, out);
                b.recycle();
                call.resolve(new JSObject().put("data", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)));
            } catch (Exception | OutOfMemoryError e) { call.reject("Vignette indisponible.", "THUMB"); }
        });
    }

    /** Lit un morceau (1 Mo au plus) d'un média choisi : repli quand la lecture directe par l'adresse de contenu échoue. */
    @PluginMethod
    public void read(PluginCall call) {
        if (refuse(call)) return;
        Long id = mediaId(call);
        if (id == null) { call.reject("Média inconnu.", "ID"); return; }
        boolean video = "video".equals(call.getString("kind"));
        long offset = Math.max(0L, call.getLong("offset", 0L));
        int length = Math.max(1, Math.min(CHUNK_MAX, call.getInt("length", CHUNK_MAX)));
        worker.execute(() -> {
            try (ParcelFileDescriptor fd = getContext().getContentResolver().openFileDescriptor(mediaUri(video, id), "r")) {
                if (fd == null) { call.reject("Média illisible.", "READ"); return; }
                try (FileInputStream in = new FileInputStream(fd.getFileDescriptor())) {
                    in.getChannel().position(offset);
                    byte[] buffer = new byte[length];
                    int got = 0;
                    while (got < length) {
                        int n = in.read(buffer, got, length - got);
                        if (n < 0) break;
                        got += n;
                    }
                    call.resolve(new JSObject().put("bytes", got).put("size", fd.getStatSize())
                        .put("data", Base64.encodeToString(buffer, 0, got, Base64.NO_WRAP)));
                }
            } catch (Exception | OutOfMemoryError e) { call.reject("Média illisible.", "READ"); }
        });
    }

    @Override
    protected void handleOnDestroy() { worker.shutdownNow(); }
}
