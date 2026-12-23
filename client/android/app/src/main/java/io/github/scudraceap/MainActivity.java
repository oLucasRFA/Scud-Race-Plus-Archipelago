package io.github.scudraceap;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.Profile;
import androidx.webkit.ServiceWorkerClientCompat;
import androidx.webkit.ServiceWorkerControllerCompat;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import android.os.PowerManager;
import org.json.JSONObject;
import androidx.webkit.JavaScriptReplyProxy;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

public final class MainActivity extends Activity {
    private static final String TAG = "ScudRaceAP";
    private static final String ASSET_HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://" + ASSET_HOST + "/index.html";
    private static final int FILE_CHOOSER_REQUEST = 7401;

    private static final int DIAGNOSTIC_REQUEST = 7402;
    private String pendingReport;
    private JavaScriptReplyProxy pendingReply;
    private WebView webView;
    private ValueCallback<Uri[]> fileChooserCallback;
    private boolean compatibilityMode = false;
    private String startupStage = "native startup";
    private String webViewVersion = "unknown";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        Window window = getWindow();
        window.setStatusBarColor(Color.BLACK);
        window.setNavigationBarColor(Color.BLACK);
        hideSystemBars();

        WebView.setWebContentsDebuggingEnabled(
            (getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0
        );
        PackageInfo provider = WebViewCompat.getCurrentWebViewPackage(this);
        if (provider != null) webViewVersion = provider.packageName + " " + provider.versionName;
        Log.i(TAG, "WebView: " + webViewVersion + "; " + Build.MODEL);
        createWebViewSafely();
    }

    /** Keep the game edge-to-edge while allowing Android's transient swipe-to-reveal gesture. */
    private void hideSystemBars() {
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(
            getWindow(), getWindow().getDecorView()
        );
        controller.setSystemBarsBehavior(
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        );
        controller.hide(WindowInsetsCompat.Type.systemBars());
    }

    private void createWebViewSafely() {
        if (isFinishing() || isDestroyed()) return;
        startupStage = "creating WebView";
        try {
            createWebView();
        } catch (RuntimeException error) {
            Log.e(TAG, "WebView startup failed", error);
            if (webView != null) disposeWebView(webView, false);
            showRecovery("Falha ao iniciar o WebView", error.toString());
        }
    }

    private void createWebView() {
        WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
            .setDomain(ASSET_HOST)
            .addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(getApplicationContext()))
            .build();
        configureServiceWorkerLoader(assetLoader);

        webView = new WebView(this);
        if (!enableCrossOriginIsolation()) {
            webView.destroy();
            webView = null;
            return;
        }
        webView.setBackgroundColor(Color.BLACK);
        webView.setKeepScreenOn(true);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setVerticalScrollBarEnabled(false);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setLoadsImagesAutomatically(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSafeBrowsingEnabled(true);
        settings.setTextZoom(100);

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(webView, true);

        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(webView, "ScudDiagnostics",
                Collections.singleton("https://" + ASSET_HOST), (view, message, origin, mainFrame, reply) -> {
                    if (mainFrame && view == webView) diagnostics(message.getData(), reply);
                });
        }
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return interceptAsset(assetLoader, request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("https".equalsIgnoreCase(uri.getScheme()) && ASSET_HOST.equalsIgnoreCase(uri.getHost())) {
                    return false;
                }
                openExternal(uri);
                return true;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                Uri uri = Uri.parse(url);
                if ("https".equalsIgnoreCase(uri.getScheme()) && ASSET_HOST.equalsIgnoreCase(uri.getHost())) {
                    return false;
                }
                openExternal(uri);
                return true;
            }

            @Override
            public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
                final boolean active = view == webView;
                String reason = detail.didCrash() ? "O processo gráfico do WebView falhou." :
                    "O Android encerrou o processo do WebView.";
                Log.e(TAG, reason + " stage=" + startupStage);
                // A dead renderer must be detached before destruction. Do not
                // recreate it inside this callback: a GPU/heap failure may recur.
                disposeWebView(view, true);
                if (active && !isFinishing() && !isDestroyed()) {
                    showRecovery(reason, "Renderer crashed=" + detail.didCrash()
                        + "; priority=" + detail.rendererPriorityAtExit());
                }
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(
                WebView view,
                ValueCallback<Uri[]> callback,
                FileChooserParams params
            ) {
                if (fileChooserCallback != null) fileChooserCallback.onReceiveValue(null);
                fileChooserCallback = callback;
                try {
                    Intent intent = params.createIntent();
                    startActivityForResult(intent, FILE_CHOOSER_REQUEST);
                    return true;
                } catch (Exception error) {
                    Log.e(TAG, "Could not open the ROM file picker", error);
                    fileChooserCallback = null;
                    callback.onReceiveValue(null);
                    return false;
                }
            }

            @Override
            public boolean onConsoleMessage(android.webkit.ConsoleMessage message) {
                final String marker = "[ScudAP Android] ";
                if (message.message().startsWith(marker) && message.message().length() < 110) {
                    startupStage = message.message().substring(marker.length());
                    Log.i(TAG, "Startup stage: " + startupStage);
                }
                if (message.messageLevel() == android.webkit.ConsoleMessage.MessageLevel.ERROR) {
                    Log.e(TAG, message.sourceId() + ":" + message.lineNumber() + " " + message.message());
                } else {
                    Log.d(TAG, message.sourceId() + ":" + message.lineNumber() + " " + message.message());
                }
                return true;
            }
        });

        setContentView(webView);
        startupStage = "loading local menu";
        // Existing upstream CPU tile compositor avoids compiling GPU compute
        // pipelines in the optional mobile compatibility profile. 3D is still
        // rendered with WebGPU; this is not software WebGPU.
        webView.loadUrl(START_URL + (compatibilityMode ? "?cputile=1" : ""));
    }

    private void disposeWebView(WebView view, boolean rendererGone) {
        if (webView == view) {
            ValueCallback<Uri[]> callback = fileChooserCallback;
            fileChooserCallback = null;
            webView = null;
            if (!rendererGone && callback != null) callback.onReceiveValue(null);
        }
        if (view.getParent() instanceof ViewGroup) {
            ((ViewGroup) view.getParent()).removeView(view);
        }
        // Do not call stopLoading/evaluateJavascript on a terminated renderer.
        view.destroy();
    }

    private void showRecovery(String title, String reason) {
        String report = "ScudRaceAP Android\n" + Build.MANUFACTURER + " " + Build.MODEL +
            " / Android " + Build.VERSION.RELEASE + "\nWebView: " + webViewVersion +
            "\nMode: " + (compatibilityMode ? "compatibility / CPU tiles" : "standard / GPU tiles") +
            "\nStage: " + startupStage + "\n" + reason;
        ScrollView scroll = new ScrollView(this);
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        int pad = (int) (24 * getResources().getDisplayMetrics().density);
        layout.setPadding(pad, pad, pad, pad);
        layout.setBackgroundColor(Color.BLACK);
        TextView heading = new TextView(this);
        heading.setText(title);
        heading.setTextSize(22);
        heading.setTextColor(Color.WHITE);
        layout.addView(heading);
        TextView explanation = new TextView(this);
        explanation.setText("O aplicativo permaneceu aberto. Você pode tentar novamente ou trocar o modo gráfico sem apagar a ROM e as configurações.");
        explanation.setTextColor(Color.LTGRAY);
        explanation.setTextSize(16);
        layout.addView(explanation);
        TextView details = new TextView(this);
        details.setText(report);
        details.setTextColor(Color.WHITE);
        details.setTextIsSelectable(true);
        layout.addView(details);
        Button retry = new Button(this);
        retry.setText("Tentar novamente");
        retry.setOnClickListener(v -> createWebViewSafely());
        layout.addView(retry);
        Button switchMode = new Button(this);
        switchMode.setText(compatibilityMode ? "Tentar modo gráfico padrão" : "Tentar modo de compatibilidade");
        switchMode.setOnClickListener(v -> { compatibilityMode = !compatibilityMode; createWebViewSafely(); });
        layout.addView(switchMode);
        Button copy = new Button(this);
        copy.setText("Copiar diagnóstico");
        copy.setOnClickListener(v -> {
            ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            clipboard.setPrimaryClip(ClipData.newPlainText("ScudRaceAP diagnosis", report));
            copy.setText("Diagnóstico copiado");
        });
        layout.addView(copy);
        scroll.addView(layout);
        setContentView(scroll);
    }

    private static void configureServiceWorkerLoader(WebViewAssetLoader loader) {
        // Older installations might already have a hosting-only service worker.
        // Its requests must resolve to the same packaged assets, never the
        // public Internet for the synthetic HTTPS origin.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_BASIC_USAGE)
            && WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_SHOULD_INTERCEPT_REQUEST)) {
            ServiceWorkerControllerCompat.getInstance().setServiceWorkerClient(new ServiceWorkerClientCompat() {
                @Override
                public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
                    return interceptAsset(loader, request.getUrl());
                }
            });
        }
    }

    private static WebResourceResponse interceptAsset(WebViewAssetLoader loader, Uri uri) {
        WebResourceResponse response = loader.shouldInterceptRequest(uri);
        return response == null ? null : withCrossOriginIsolation(response, uri);
    }

    private boolean enableCrossOriginIsolation() {
        boolean supported = WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)
            && WebViewFeature.isFeatureSupported(WebViewFeature.CROSS_ORIGIN_ISOLATED_ALLOWLIST);
        if (!supported) {
            showWebViewUpdateMessage();
            return false;
        }
        try {
            Profile profile = WebViewCompat.getProfile(webView);
            profile.setCrossOriginIsolatedAllowlist(
                Collections.singleton("https://" + ASSET_HOST)
            );
            return true;
        } catch (UnsupportedOperationException | IllegalArgumentException error) {
            Log.e(TAG, "Could not enable SharedArrayBuffer for the trusted app origin", error);
            showWebViewUpdateMessage();
            return false;
        }
    }

    private void showWebViewUpdateMessage() {
        new AlertDialog.Builder(this)
            .setTitle("Atualize o Android System WebView")
            .setMessage("Esta versão do Android System WebView não oferece o isolamento necessário para SharedArrayBuffer e os threads WebAssembly usados pelo jogo. Atualize o Android System WebView pela Play Store e abra o aplicativo novamente.")
            .setPositiveButton("Atualizar", (dialog, which) ->
                openExternal(Uri.parse("https://play.google.com/store/apps/details?id=com.google.android.webview")))
            .setNegativeButton("Fechar", (dialog, which) -> finish())
            .setCancelable(false)
            .show();
    }

    private static WebResourceResponse withCrossOriginIsolation(WebResourceResponse response, Uri uri) {
        // AssetsPathHandler uses a three-argument WebResourceResponse with a
        // null stream for missing files. Its raw status/reason are 0/null;
        // passing those into the six-argument constructor throws on the
        // WebView IO thread and can kill the entire application.
        InputStream data = response.getData();
        boolean missing = data == null;
        int statusCode = missing ? 404 : 200;
        String reasonPhrase = missing ? "Not Found" : "OK";
        if (missing) data = new ByteArrayInputStream(new byte[0]);
        String mime = missing ? "text/plain" : response.getMimeType();
        String encoding = missing ? "UTF-8" : response.getEncoding();
        String path = uri.getPath();
        // AssetsPathHandler's platform MIME table varies by Android version.
        // Explicit types prevent nosniff and streaming WASM from failing.
        if (!missing && path != null) {
            if (path.endsWith(".wasm")) { mime = "application/wasm"; encoding = null; }
            else if (path.endsWith(".js") || path.endsWith(".mjs")) { mime = "text/javascript"; encoding = "UTF-8"; }
            else if (path.endsWith(".wgsl")) { mime = "text/plain"; encoding = "UTF-8"; }
            else if (path.endsWith(".html")) { mime = "text/html"; encoding = "UTF-8"; }
        }
        Map<String, String> headers = new HashMap<>();
        if (response.getResponseHeaders() != null) headers.putAll(response.getResponseHeaders());
        headers.put("Cross-Origin-Opener-Policy", "same-origin");
        headers.put("Cross-Origin-Embedder-Policy", "require-corp");
        headers.put("Cross-Origin-Resource-Policy", "same-origin");
        if ("text/html".equalsIgnoreCase(mime)) {
            headers.put("Document-Isolation-Policy", "isolate-and-require-corp");
        }
        headers.put("Cache-Control", "no-cache");
        headers.put("X-Content-Type-Options", "nosniff");
        return new WebResourceResponse(
            mime,
            encoding,
            statusCode,
            reasonPhrase,
            headers,
            data
        );
    }

    private void openExternal(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception error) {
            Log.w(TAG, "No activity can open " + uri, error);
        }
    }

    private static void reportResult(JavaScriptReplyProxy reply, String status) {
        if (reply == null) return;
        try {
            reply.postMessage(new JSONObject().put("type", "result").put("status", status).toString());
        } catch (Exception ignored) { /* WebView closed during the picker */ }
    }

    private long lastPulse;

    private void pulse(String event) {
        if (!hasWindowFocus()) return;
        int length;
        int amplitude;
        switch (event) {
            case "haptic:overtakes": length = 22; amplitude = 70; break;
            case "haptic:laps": length = 55; amplitude = 140; break;
            case "haptic:races": length = 110; amplitude = 210; break;
            default: return;
        }
        long now = android.os.SystemClock.elapsedRealtime();
        if (length == 22 && now - lastPulse < 250) return;
        try {
            android.os.Vibrator motor = getSystemService(android.os.Vibrator.class);
            if (motor == null || !motor.hasVibrator()) return;
            lastPulse = now;
            motor.vibrate(android.os.VibrationEffect.createOneShot(length, amplitude));
        } catch (RuntimeException error) {
            Log.w(TAG, "Race vibration unavailable", error);
        }
    }

    private void diagnostics(String message, JavaScriptReplyProxy reply) {
        if (message != null && message.startsWith("haptic:")) {
            pulse(message);
            return;
        }
        if ("system".equals(message)) {
            try {
                int thermal = -1;
                PowerManager pm = getSystemService(PowerManager.class);
                if (Build.VERSION.SDK_INT >= 29 && pm != null) thermal = pm.getCurrentThermalStatus();
                reply.postMessage(new JSONObject().put("type", "system").put("thermal", thermal)
                    .put("webView", webViewVersion).put("model", Build.MODEL)
                    .put("android", Build.VERSION.RELEASE).toString());
            } catch (Exception error) {
                Log.w(TAG, "System diagnostics unavailable", error);
            }
            return;
        }
        if (pendingReport != null || message == null || message.length() > 2097152
                || !message.startsWith("{\"schema\":1,")) {
            reportResult(reply, "Report is too large or another export is in progress.");
            return;
        }
        pendingReply = reply;
        pendingReport = message;
        try {
            startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE).setType("application/json")
                .putExtra(Intent.EXTRA_TITLE, "scudrace-benchmark.json"), DIAGNOSTIC_REQUEST);
        } catch (Exception error) {
            pendingReport = null;
            pendingReply = null;
            reportResult(reply, "File picker unavailable.");
        }
    }

    private void saveReport(Uri uri) {
        final String report = pendingReport;
        final JavaScriptReplyProxy reply = pendingReply;
        pendingReport = null;
        pendingReply = null;
        if (report == null) return;
        if (uri == null || !"content".equals(uri.getScheme())) {
            reportResult(reply, "Export cancelled.");
            return;
        }
        new Thread(() -> {
            try (OutputStream stream = getContentResolver().openOutputStream(uri, "wt")) {
                if (stream == null) throw new java.io.IOException("No output stream");
                stream.write(report.getBytes(StandardCharsets.UTF_8));
            } catch (Exception error) {
                runOnUiThread(() -> reportResult(reply, "Could not save the report."));
                return;
            }
            runOnUiThread(() -> reportResult(reply, "Report saved."));
        }, "diagnostics-export").start();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == DIAGNOSTIC_REQUEST) {
            saveReport(resultCode == RESULT_OK && data != null ? data.getData() : null);
            return;
        }
        if (requestCode != FILE_CHOOSER_REQUEST) return;
        if (fileChooserCallback != null) {
            Uri[] result = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            fileChooserCallback.onReceiveValue(result);
            fileChooserCallback = null;
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        hideSystemBars();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onDestroy() {
        if (fileChooserCallback != null) {
            fileChooserCallback.onReceiveValue(null);
            fileChooserCallback = null;
        }
        if (webView != null) {
            webView.stopLoading();
            webView.setWebChromeClient(null);
            webView.setWebViewClient(null);
            disposeWebView(webView, false);
        }
        super.onDestroy();
    }
}
