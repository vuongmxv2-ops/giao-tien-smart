package vn.giaotien.quetbai;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.webkit.WebViewAssetLoader;

import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions;
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning;
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult;
import com.journeyapps.barcodescanner.ScanContract;
import com.journeyapps.barcodescanner.ScanOptions;

import org.json.JSONArray;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Arrays;
import java.util.Locale;

/** Bộ quét tài liệu của Google + trang gửi bài sang máy tính. */
public class MainActivity extends ComponentActivity {
    private static final String HOST = "https://appassets.androidplatform.net/";
    private static final String NAME = "\\d+_\\d+\\.jpg";
    private WebView web;
    private File dir;
    private ActivityResultLauncher<IntentSenderRequest> scanner;
    private ActivityResultLauncher<ScanOptions> qr;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        dir = new File(getFilesDir(), "scan");
        dir.mkdirs();
        scanner = registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), r -> {
            if (r.getResultCode() == Activity.RESULT_OK) receive(GmsDocumentScanningResult.fromActivityResultIntent(r.getData()));
        });

        qr = registerForActivityResult(new ScanContract(), r -> { if (r.getContents() != null) paired(r.getContents()); });

        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .addPathHandler("/scan/", new WebViewAssetLoader.InternalStoragePathHandler(this, dir))
                .build();
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest q) {
                return loader.shouldInterceptRequest(q.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest q) {
                return !q.getUrl().toString().startsWith(HOST);   // không mở trang lạ trong ứng dụng
            }
        });
        web.addJavascriptInterface(new Bridge(), "QB");
        setContentView(web);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() { moveTaskToBack(true); }   // không mất các trang chưa gửi
        });
        load();
    }

    private SharedPreferences prefs() { return getSharedPreferences("quetbai", MODE_PRIVATE); }

    private void load() {
        web.loadUrl(HOST + "assets/index.html?p=" + prefs().getString("p", "CHUANOI") + "&b=" + prefs().getString("b", "0"));
    }

    private void toast(String s) { runOnUiThread(() -> Toast.makeText(this, s, Toast.LENGTH_LONG).show()); }

    /** Lưu các trang vừa quét vào bộ nhớ riêng của ứng dụng rồi báo cho trang gửi bài. */
    private void receive(GmsDocumentScanningResult res) {
        if (res == null || res.getPages() == null) return;
        new Thread(() -> {
            long t = System.currentTimeMillis();
            int n = 0;
            for (GmsDocumentScanningResult.Page p : res.getPages()) {
                String name = String.format(Locale.US, "%d_%03d.jpg", t, n++);
                File tmp = new File(dir, name + ".tmp");
                try (InputStream in = getContentResolver().openInputStream(p.getImageUri()); OutputStream out = new FileOutputStream(tmp)) {
                    byte[] b = new byte[65536];
                    int k;
                    while ((k = in.read(b)) > 0) out.write(b, 0, k);
                } catch (Exception e) {
                    tmp.delete();
                    toast("Không lưu được trang " + n + ", thầy quét lại trang đó.");
                    continue;
                }
                tmp.renameTo(new File(dir, name));
            }
            runOnUiThread(() -> web.evaluateJavascript("window.quetbaiNative&&window.quetbaiNative()", null));
        }).start();
    }

    private class Bridge {
        /** Các trang đã quét, chưa gửi. */
        @JavascriptInterface
        public String pages() {
            String[] a = dir.list((d, n) -> n.matches(NAME));
            if (a == null) a = new String[0];
            Arrays.sort(a);
            return new JSONArray(Arrays.asList(a)).toString();
        }

        @JavascriptInterface
        public void remove(String name) {
            if (name != null && name.matches(NAME)) new File(dir, name).delete();
        }

        @JavascriptInterface
        public void scan() {
            runOnUiThread(() -> {
                GmsDocumentScannerOptions o = new GmsDocumentScannerOptions.Builder()
                        .setGalleryImportAllowed(true)
                        .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG)
                        .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL)
                        .build();
                GmsDocumentScanning.getClient(o).getStartScanIntent(MainActivity.this)
                        .addOnSuccessListener(s -> scanner.launch(new IntentSenderRequest.Builder(s).build()))
                        .addOnFailureListener(e -> toast("Không mở được bộ quét: " + e.getMessage()));
            });
        }

        /** Quét mã QR trên máy tính để nối. */
        @JavascriptInterface
        public void pair() {
            runOnUiThread(() -> qr.launch(new ScanOptions()
                    .setDesiredBarcodeFormats(ScanOptions.QR_CODE)
                    .setPrompt("").setBeepEnabled(false).setOrientationLocked(false)));
        }

        /** Nối bằng mã gõ tay: 10 ký tự phòng + 1 số máy chủ. */
        @JavascriptInterface
        public boolean pairCode(String code) {
            String c = code == null ? "" : code.toUpperCase(Locale.US).replaceAll("[^A-Z0-9]", "");
            if (!c.matches("[A-Z0-9]{10}[0-2]")) return false;
            runOnUiThread(() -> connect(c.substring(0, 10), c.substring(10)));
            return true;
        }
    }

    private void connect(String p, String b) {
        prefs().edit().putString("p", p).putString("b", b).apply();
        load();
    }

    private void paired(String text) {
        Uri u = Uri.parse(text);
        boolean ok = u.isHierarchical() && u.getPath() != null && u.getPath().contains("/quetbai");
        String p = ok ? u.getQueryParameter("p") : null, b = ok ? u.getQueryParameter("b") : null;
        if (p == null || !p.matches("[A-Z0-9]{10}")) { toast("Đây không phải mã QR của trang Quét bài."); return; }
        connect(p, b != null && b.matches("[0-2]") ? b : "0");
    }
}
