package vn.giaotien.scanmxv;

import android.Manifest;
import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.ComponentActivity;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;

import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions;
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning;
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Quét tại chỗ: bộ quét tài liệu của Google, lưu thẳng vào Ảnh (JPG) và Tải xuống (PDF). Không cần mạng. */
public class MainActivity extends ComponentActivity {
    private static final int GREEN = 0xff16a34a;
    private ActivityResultLauncher<IntentSenderRequest> scanner;
    private ActivityResultLauncher<String> perm;
    private EditText name;
    private TextView status;
    private Button view;
    private Uri last;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        scanner = registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), r -> {
            if (r.getResultCode() == Activity.RESULT_OK) save(GmsDocumentScanningResult.fromActivityResultIntent(r.getData()));
        });
        perm = registerForActivityResult(new ActivityResultContracts.RequestPermission(), ok -> {
            if (ok) openScanner(); else toast("Thầy cần cho phép lưu ảnh thì mới lưu được.");
        });
        setContentView(ui());
    }

    private SharedPreferences prefs() { return getSharedPreferences("scanmxv", MODE_PRIVATE); }

    private int dp(float v) { return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()); }

    private GradientDrawable round(int fill, int stroke) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(fill);
        g.setCornerRadius(dp(14));
        if (stroke != 0) g.setStroke(dp(1), stroke);
        return g;
    }

    private View ui() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER_HORIZONTAL | Gravity.CENTER_VERTICAL);
        box.setPadding(dp(28), dp(24), dp(28), dp(24));
        box.setBackgroundColor(0xfff6f7f9);

        TextView title = new TextView(this);
        title.setText("SCANMXV");
        title.setTextSize(28);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setTextColor(0xff111827);
        title.setGravity(Gravity.CENTER);
        box.addView(title);

        TextView sub = new TextView(this);
        sub.setText("Quét giấy tờ, lưu ngay trên điện thoại");
        sub.setTextSize(15);
        sub.setTextColor(0xff6b7280);
        sub.setGravity(Gravity.CENTER);
        sub.setPadding(0, dp(4), 0, dp(28));
        box.addView(sub);

        name = new EditText(this);
        name.setHint("Tên tập (vd: 6A4) – có thể bỏ trống");
        name.setText(prefs().getString("ten", ""));
        name.setSingleLine(true);
        name.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS);
        name.setImeOptions(EditorInfo.IME_ACTION_DONE);
        name.setTextSize(18);
        name.setGravity(Gravity.CENTER);
        name.setPadding(dp(14), dp(12), dp(14), dp(12));
        name.setBackground(round(Color.WHITE, 0xffd1d5db));
        box.addView(name, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        Button scan = new Button(this);
        scan.setText("Quét");
        scan.setAllCaps(false);
        scan.setTextSize(22);
        scan.setTypeface(Typeface.DEFAULT_BOLD);
        scan.setTextColor(Color.WHITE);
        scan.setBackground(round(GREEN, 0));
        scan.setOnClickListener(v -> start());
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(72));
        lp.topMargin = dp(18);
        box.addView(scan, lp);

        status = new TextView(this);
        status.setTextSize(15);
        status.setTextColor(0xff374151);
        status.setGravity(Gravity.CENTER);
        status.setPadding(0, dp(22), 0, dp(10));
        status.setText("Ảnh lưu ở: Ảnh › SCANMXV\nPDF lưu ở: Tải xuống › SCANMXV");
        box.addView(status);

        view = new Button(this);
        view.setText("Xem trang vừa lưu");
        view.setAllCaps(false);
        view.setTextSize(16);
        view.setTextColor(GREEN);
        view.setBackground(round(Color.WHITE, GREEN));
        view.setVisibility(View.GONE);
        view.setOnClickListener(v -> {
            if (last == null) return;
            try {
                startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(last, "image/jpeg").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
            } catch (Exception e) { toast("Thầy mở ứng dụng Ảnh, vào thư mục SCANMXV để xem."); }
        });
        box.addView(view, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(52)));
        return box;
    }

    private void toast(String s) { runOnUiThread(() -> Toast.makeText(this, s, Toast.LENGTH_LONG).show()); }

    private void start() {
        prefs().edit().putString("ten", name.getText().toString().trim()).apply();
        if (Build.VERSION.SDK_INT < 29 && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            perm.launch(Manifest.permission.WRITE_EXTERNAL_STORAGE);
            return;
        }
        openScanner();
    }

    private void openScanner() {
        GmsDocumentScannerOptions o = new GmsDocumentScannerOptions.Builder()
                .setGalleryImportAllowed(true)
                .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG, GmsDocumentScannerOptions.RESULT_FORMAT_PDF)
                .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL)
                .build();
        GmsDocumentScanning.getClient(o).getStartScanIntent(this)
                .addOnSuccessListener(s -> scanner.launch(new IntentSenderRequest.Builder(s).build()))
                .addOnFailureListener(e -> toast("Không mở được bộ quét: " + e.getMessage()));
    }

    private static String clean(String s) {
        String c = s == null ? "" : s.replaceAll("[^\\p{L}\\p{N} _-]", "").trim();
        return c.length() > 40 ? c.substring(0, 40) : c;
    }

    /** Ghi các trang vào Ảnh › SCANMXV › <tên tập hoặc ngày>, và bản PDF vào Tải xuống › SCANMXV. */
    private void save(GmsDocumentScanningResult res) {
        if (res == null) return;
        String ten = clean(prefs().getString("ten", ""));
        Date now = new Date();
        String folder = ten.isEmpty() ? new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(now) : ten;
        String stamp = (ten.isEmpty() ? "Trang" : ten) + "_" + new SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(now);
        status.setText("Đang lưu…");
        new Thread(() -> {
            int ok = 0, n = 0;
            Uri first = null;
            if (res.getPages() != null) for (GmsDocumentScanningResult.Page p : res.getPages()) {
                n++;
                Uri u = write(p.getImageUri(), Environment.DIRECTORY_PICTURES, folder, String.format(Locale.US, "%s_%02d.jpg", stamp, n), "image/jpeg");
                if (u != null) { ok++; if (first == null) first = u; }
            }
            boolean pdf = res.getPdf() != null
                    && write(res.getPdf().getUri(), Environment.DIRECTORY_DOWNLOADS, "", stamp + ".pdf", "application/pdf") != null;
            int saved = ok, total = n;
            Uri f = first;
            runOnUiThread(() -> {
                last = f;
                view.setVisibility(f != null ? View.VISIBLE : View.GONE);
                status.setText((saved == total ? "Đã lưu " + saved + " trang" : "Lưu được " + saved + "/" + total + " trang")
                        + " vào Ảnh › SCANMXV › " + folder
                        + (pdf ? "\nBản PDF: Tải xuống › SCANMXV › " + stamp + ".pdf" : "\nChưa lưu được bản PDF"));
            });
        }).start();
    }

    /** Chép một tệp vào thư mục chung của điện thoại; trả về địa chỉ để mở xem, hoặc null nếu lỗi. */
    private Uri write(Uri src, String root, String sub, String file, String mime) {
        String rel = root + "/SCANMXV" + (sub.isEmpty() ? "" : "/" + sub);
        try (InputStream in = getContentResolver().openInputStream(src)) {
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, file);
                v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, rel);
                Uri table = mime.startsWith("image/") ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI : MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                Uri u = getContentResolver().insert(table, v);
                if (u == null) return null;
                try (OutputStream o = getContentResolver().openOutputStream(u)) { copy(in, o); }
                catch (Exception e) { getContentResolver().delete(u, null, null); return null; }
                return u;
            }
            File d = new File(Environment.getExternalStorageDirectory(), rel);
            d.mkdirs();
            File out = new File(d, file);
            try (OutputStream o = new FileOutputStream(out)) { copy(in, o); }
            MediaScannerConnection.scanFile(this, new String[]{out.getAbsolutePath()}, new String[]{mime}, null);
            return Uri.fromFile(out);
        } catch (Exception e) {
            return null;
        }
    }

    private static void copy(InputStream in, OutputStream o) throws java.io.IOException {
        byte[] b = new byte[65536];
        int k;
        while ((k = in.read(b)) > 0) o.write(b, 0, k);
    }
}
