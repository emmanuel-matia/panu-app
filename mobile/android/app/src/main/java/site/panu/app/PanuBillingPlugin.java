package site.panu.app;

import com.android.billingclient.api.AccountIdentifiers;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONException;

/**
 * Achat de PANU Coins par Google Play. Ce code ouvre seulement l'écran de paiement de Google et transmet
 * le jeton d'achat au site : il ne crédite rien et ne consomme rien. Le serveur PANU vérifie chaque achat
 * auprès de Google avant tout crédit, puis le consomme.
 */
@CapacitorPlugin(name = "PanuBilling")
public class PanuBillingPlugin extends Plugin {
    private static final int MAX_PRODUCTS = 40;
    private BillingClient client;
    private PluginCall purchaseCall;
    private final Map<String, ProductDetails> known = new HashMap<>();

    private interface Ready { void run(boolean ok); }

    private synchronized BillingClient client() {
        if (client == null) {
            client = BillingClient.newBuilder(getContext())
                .setListener(this::onPurchasesUpdated)
                .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                .enableAutoServiceReconnection()
                .build();
        }
        return client;
    }

    private void connect(Ready ready) {
        BillingClient c;
        try { c = client(); } catch (RuntimeException e) { ready.run(false); return; }
        if (c.isReady()) { ready.run(true); return; }
        try {
            c.startConnection(new BillingClientStateListener() {
                @Override public void onBillingSetupFinished(BillingResult result) { ready.run(result.getResponseCode() == BillingClient.BillingResponseCode.OK); }
                @Override public void onBillingServiceDisconnected() { }
            });
        } catch (RuntimeException e) { ready.run(false); }
    }

    private static JSObject describe(Purchase p) {
        AccountIdentifiers ids = p.getAccountIdentifiers();
        String state = p.getPurchaseState() == Purchase.PurchaseState.PURCHASED ? "purchased"
            : p.getPurchaseState() == Purchase.PurchaseState.PENDING ? "pending" : "unknown";
        List<String> products = p.getProducts();
        return new JSObject()
            .put("state", state)
            .put("token", p.getPurchaseToken())
            .put("productId", products.isEmpty() ? "" : products.get(0))
            .put("accountId", ids == null || ids.getObfuscatedAccountId() == null ? "" : ids.getObfuscatedAccountId())
            .put("orderId", ids == null || ids.getObfuscatedProfileId() == null ? "" : ids.getObfuscatedProfileId());
    }

    /** Produits réellement publiés dans Google Play, avec le prix que Google facturera sur ce téléphone. */
    @PluginMethod
    public void products(PluginCall call) {
        List<QueryProductDetailsParams.Product> wanted = new ArrayList<>();
        JSArray ids = call.getArray("ids", new JSArray());
        try {
            for (Object raw : ids.toList()) {
                String id = String.valueOf(raw);
                if (id.matches("[a-z0-9][a-z0-9_.]{0,99}") && wanted.size() < MAX_PRODUCTS) {
                    wanted.add(QueryProductDetailsParams.Product.newBuilder().setProductId(id).setProductType(BillingClient.ProductType.INAPP).build());
                }
            }
        } catch (JSONException e) { call.reject("Liste de produits invalide"); return; }
        if (wanted.isEmpty()) { call.resolve(new JSObject().put("available", true).put("products", new JSArray())); return; }
        connect(ok -> {
            if (!ok) { call.resolve(new JSObject().put("available", false).put("products", new JSArray())); return; }
            client().queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(wanted).build(), (result, details) -> {
                JSArray out = new JSArray();
                if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                    for (ProductDetails d : details.getProductDetailsList()) {
                        ProductDetails.OneTimePurchaseOfferDetails offer = d.getOneTimePurchaseOfferDetails();
                        if (offer == null) continue;
                        synchronized (known) { known.put(d.getProductId(), d); }
                        out.put(new JSObject().put("id", d.getProductId()).put("title", d.getName())
                            .put("price", offer.getFormattedPrice()).put("currency", offer.getPriceCurrencyCode())
                            .put("amountMicros", String.valueOf(offer.getPriceAmountMicros())));
                    }
                }
                call.resolve(new JSObject().put("available", true).put("products", out));
            });
        });
    }

    /** Ouvre l'écran de paiement de Google pour un produit, lié au compte et à la commande PANU. */
    @PluginMethod
    public void purchase(PluginCall call) {
        String productId = call.getString("productId", "");
        String accountId = call.getString("accountId", "");
        String orderId = call.getString("orderId", "");
        if (!accountId.matches("[0-9a-f]{64}") || !PanuNotifications.isUuid(orderId)) { call.reject("Commande PANU invalide"); return; }
        ProductDetails details;
        synchronized (known) { details = known.get(productId); }
        if (details == null) { call.reject("Produit Google Play indisponible"); return; }
        synchronized (this) {
            if (purchaseCall != null) { call.reject("Un achat est déjà en cours"); return; }
            purchaseCall = call;
        }
        connect(ok -> {
            if (!ok) { finish(null, "Google Play Billing indisponible"); return; }
            BillingFlowParams params = BillingFlowParams.newBuilder()
                .setProductDetailsParamsList(Collections.singletonList(BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(details).build()))
                .setObfuscatedAccountId(accountId)
                .setObfuscatedProfileId(orderId)
                .build();
            getActivity().runOnUiThread(() -> {
                BillingResult launched = client().launchBillingFlow(getActivity(), params);
                if (launched.getResponseCode() != BillingClient.BillingResponseCode.OK) finish(null, "Paiement Google Play impossible (" + launched.getResponseCode() + ")");
            });
        });
    }

    private void onPurchasesUpdated(BillingResult result, List<Purchase> purchases) {
        int code = result.getResponseCode();
        if (code == BillingClient.BillingResponseCode.USER_CANCELED) { finish(new JSObject().put("state", "cancelled"), null); return; }
        if (code != BillingClient.BillingResponseCode.OK || purchases == null || purchases.isEmpty()) { finish(null, "Paiement Google Play non abouti (" + code + ")"); return; }
        PluginCall call;
        synchronized (this) { call = purchaseCall; }
        String wanted = call == null ? "" : call.getString("orderId", "");
        for (Purchase p : purchases) {
            JSObject described = describe(p);
            if (wanted.equals(described.getString("orderId"))) { finish(described, null); return; }
        }
        finish(describe(purchases.get(0)), null);
    }

    private void finish(JSObject value, String error) {
        PluginCall call;
        synchronized (this) { call = purchaseCall; purchaseCall = null; }
        if (call == null) return;
        if (error != null) call.reject(error); else call.resolve(value);
    }

    /** Achats payés ou en attente que le serveur PANU n'a pas encore consommés (reprise après coupure). */
    @PluginMethod
    public void pending(PluginCall call) {
        connect(ok -> {
            if (!ok) { call.resolve(new JSObject().put("available", false).put("purchases", new JSArray())); return; }
            client().queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(), (result, purchases) -> {
                JSArray out = new JSArray();
                if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) for (Purchase p : purchases) out.put(describe(p));
                call.resolve(new JSObject().put("available", true).put("purchases", out));
            });
        });
    }
}
