package app.forma.viewer;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.Gravity;
import android.view.WindowInsets;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String PAGE = "https://" + HOST + "/index.html";
    private static final int PICK = 42;
    private static final int MAX_FILE = 1024 * 1024;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private WebView web;
    private Uri pending;
    private boolean ready;
    private int requestId;

    private int dp(int size) {
        return Math.round(size * getResources().getDisplayMetrics().density);
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        getWindow().setStatusBarColor(Color.rgb(15, 20, 29));
        getWindow().setNavigationBarColor(Color.rgb(15, 20, 29));

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(15, 20, 29));
        if (Build.VERSION.SDK_INT >= 30) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets edges = insets.getInsets(
                    WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return insets;
            });
        }
        LinearLayout bar = new LinearLayout(this);
        bar.setPadding(dp(16), dp(4), dp(10), 0);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        TextView heading = new TextView(this);
        heading.setText("Forma Viewer");
        heading.setTextColor(Color.WHITE);
        heading.setTextSize(20);
        bar.addView(heading, new LinearLayout.LayoutParams(0, -2, 1));
        Button open = new Button(this);
        open.setAllCaps(false);
        open.setText("Открыть файл");
        open.setOnClickListener(v -> pick());
        bar.addView(open);
        root.addView(bar, new LinearLayout.LayoutParams(-1, dp(58)));

        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(15, 20, 29));
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !PAGE.equals(request.getUrl().toString());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                String file = u.getPath();
                if ("https".equals(u.getScheme()) && HOST.equals(u.getHost()) &&
                    (u.getPort() == -1 || u.getPort() == 443) && file != null) {
                    String mime = null;
                    switch (file) {
                        case "/index.html": mime = "text/html"; break;
                        case "/viewer.css": mime = "text/css"; break;
                        case "/viewer.js": mime = "application/javascript"; break;
                        case "/demo.forma": mime = "text/plain"; break;
                        default: break;
                    }
                    if (mime != null) {
                        try {
                            return new WebResourceResponse(mime, "UTF-8", getAssets().open(file.substring(1)));
                        } catch (Exception ignored) {}
                    }
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                    java.util.Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (!PAGE.equals(url) || ready) return;
                ready = true;
                if (pending != null) {
                    Uri uri = pending;
                    pending = null;
                    open(uri);
                }
            }
        });
        root.addView(web, new LinearLayout.LayoutParams(-1, 0, 1));
        setContentView(root);
        root.requestApplyInsets();
        accept(getIntent());
        web.loadUrl(PAGE);
    }

    private void pick() {
        Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        picker.addCategory(Intent.CATEGORY_OPENABLE);
        // .forma does not have a widely registered MIME type in document providers.
        picker.setType("*/*");
        try {
            startActivityForResult(picker, PICK);
        } catch (android.content.ActivityNotFoundException e) {
            show("Файловый менеджер недоступен.");
        }
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == PICK && resultCode == RESULT_OK && data != null && data.getData() != null) {
            queue(data.getData());
        }
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        accept(intent);
    }

    private void accept(Intent intent) {
        if (intent != null && Intent.ACTION_VIEW.equals(intent.getAction()) && intent.getData() != null) {
            queue(intent.getData());
        }
    }

    private void queue(Uri uri) {
        if (!"content".equals(uri.getScheme())) { show("Не удалось открыть этот источник."); return; }
        if (ready) open(uri); else pending = uri;
    }

    private String name(Uri uri) {
        try (Cursor c = getContentResolver().query(uri,
                 new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst() && !c.isNull(0)) {
                String value = c.getString(0);
                return value.substring(0, Math.min(256, value.length()));
            }
        } catch (RuntimeException ignored) {}
        return "Модель";
    }

    private void open(Uri uri) {
        final int generation = ++requestId;
        io.execute(() -> {
            try {
                String label = name(uri);
                byte[] bytes;
                try (InputStream input = getContentResolver().openInputStream(uri);
                     ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                    if (input == null) throw new IllegalStateException();
                    byte[] buf = new byte[8192];
                    int n;
                    while ((n = input.read(buf)) != -1) {
                        if (out.size() + n > MAX_FILE) {
                            report(generation, "Файл слишком большой. Лимит: 1 МБ.");
                            return;
                        }
                        out.write(buf, 0, n);
                    }
                    bytes = out.toByteArray();
                }
                final String encoded = Base64.encodeToString(bytes, Base64.NO_WRAP);
                runOnUiThread(() -> {
                    if (web != null && generation == requestId) {
                        web.evaluateJavascript("window.openForma(" + JSONObject.quote(encoded) +
                            "," + JSONObject.quote(label) + ")", null);
                    }
                });
            } catch (Exception e) {
                report(generation, "Не удалось прочитать файл.");
            }
        });
    }

    private void report(int generation, String message) {
        runOnUiThread(() -> { if (web != null && generation == requestId) show(message); });
    }

    private void show(String message) { Toast.makeText(this, message, Toast.LENGTH_LONG).show(); }

    @Override protected void onDestroy() {
        ++requestId;
        io.shutdownNow();
        if (web != null) {
            ((android.view.ViewGroup) web.getParent()).removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
