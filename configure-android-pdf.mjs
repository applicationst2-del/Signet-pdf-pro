import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
const androidDir = path.join(rootDir, 'android');
const appMainDir = path.join(androidDir, 'app', 'src', 'main');
const manifestPath = path.join(appMainDir, 'AndroidManifest.xml');

if (!fs.existsSync(manifestPath)) {
  console.error('Android project not found. Run "npx cap add android" first.');
  process.exit(1);
}

// 1. Patch AndroidManifest.xml with PDF ACTION_VIEW / ACTION_SEND intent-filters & largeHeap
let manifest = fs.readFileSync(manifestPath, 'utf8');
if (!manifest.includes('android:largeHeap="true"')) {
  manifest = manifest.replace('<application', '<application\n        android:largeHeap="true"');
}
if (!manifest.includes('application/pdf')) {
  const pdfIntentFilter = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="content" android:mimeType="application/pdf" />
                <data android:scheme="file" android:mimeType="application/pdf" />
                <data android:scheme="content" android:mimeType="application/x-pdf" />
                <data android:scheme="file" android:mimeType="application/x-pdf" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="content" android:host="*" android:mimeType="*/*" android:pathPattern=".*\\\\.pdf" />
                <data android:scheme="file" android:host="*" android:mimeType="*/*" android:pathPattern=".*\\\\.pdf" />
                <data android:scheme="content" android:host="*" android:mimeType="*/*" android:pathPattern=".*\\\\.PDF" />
                <data android:scheme="file" android:host="*" android:mimeType="*/*" android:pathPattern=".*\\\\.PDF" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.SEND" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="application/pdf" />
                <data android:mimeType="application/x-pdf" />
            </intent-filter>`;

  manifest = manifest.replace(
    /(<intent-filter>\s*<action android:name="android\.intent\.action\.MAIN"\s*\/>\s*<category android:name="android\.intent\.category\.LAUNCHER"\s*\/>\s*<\/intent-filter>)/,
    `$1${pdfIntentFilter}`
  );
  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log('Patched AndroidManifest.xml with PDF ACTION_VIEW & ACTION_SEND intent-filters');
}

// 2. Patch launcher icons & background color to Signet PDF Pro brand
const resDir = path.join(appMainDir, 'res');
const icon512 = path.join(rootDir, 'public', 'pwa-512x512.png');
const iconMaskable = path.join(rootDir, 'public', 'pwa-maskable-512x512.png');
const icon192 = path.join(rootDir, 'public', 'pwa-192x192.png');

if (fs.existsSync(resDir) && fs.existsSync(icon512)) {
  const mipmaps = ['mipmap-mdpi', 'mipmap-hdpi', 'mipmap-xhdpi', 'mipmap-xxhdpi', 'mipmap-xxxhdpi'];
  for (const mm of mipmaps) {
    const dir = path.join(resDir, mm);
    if (!fs.existsSync(dir)) continue;
    const launcherSrc = mm === 'mipmap-mdpi' || mm === 'mipmap-hdpi' ? icon192 : icon512;
    if (fs.existsSync(launcherSrc)) {
      fs.copyFileSync(launcherSrc, path.join(dir, 'ic_launcher.png'));
      fs.copyFileSync(launcherSrc, path.join(dir, 'ic_launcher_round.png'));
    }
    if (fs.existsSync(iconMaskable)) {
      fs.copyFileSync(iconMaskable, path.join(dir, 'ic_launcher_foreground.png'));
    }
  }
  const bgXmlPath = path.join(resDir, 'values', 'ic_launcher_background.xml');
  if (fs.existsSync(bgXmlPath)) {
    fs.writeFileSync(
      bgXmlPath,
      `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#DC2626</color>\n</resources>\n`,
      'utf8'
    );
  }
  console.log('Updated Android launcher icons and background color');
}

// 3. Locate MainActivity.java and inject SignetAndroidBridge for PDF intents & file saving
function findMainActivity(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      const found = findMainActivity(full);
      if (found) return found;
    } else if (e.isFile() && e.name === 'MainActivity.java') {
      return full;
    }
  }
  return null;
}

const javaRoot = path.join(appMainDir, 'java');
const mainActivityPath = fs.existsSync(javaRoot) ? findMainActivity(javaRoot) : null;

if (!mainActivityPath) {
  console.error('Could not locate MainActivity.java under android/app/src/main/java');
  process.exit(1);
}

const existingMain = fs.readFileSync(mainActivityPath, 'utf8');
const pkgMatch = existingMain.match(/package\s+([a-zA-Z0-9_.]+)\s*;/);
const pkgName = pkgMatch ? pkgMatch[1] : 'com.signetpdf.pro';

const mainActivitySource = `package ${pkgName};

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.widget.Toast;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private volatile String pendingPdfJson = null;
    private volatile String lastProcessedUri = null;
    private final ExecutorService ioExecutor = Executors.newSingleThreadExecutor();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().addJavascriptInterface(new SignetAndroidBridge(), "SignetAndroidBridge");
        }
        handlePdfIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handlePdfIntent(intent);
    }

    private void handlePdfIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        Uri dataUri = null;
        if (Intent.ACTION_VIEW.equals(action)) {
            dataUri = intent.getData();
        } else if (Intent.ACTION_SEND.equals(action)) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                dataUri = intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class);
            } else {
                @SuppressWarnings("deprecation")
                Uri legacyUri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                dataUri = legacyUri;
            }
        }
        if (dataUri == null) {
            return;
        }
        final Uri targetUri = dataUri;
        final String uriStr = targetUri.toString();
        synchronized (this) {
            if (uriStr.equals(lastProcessedUri) && pendingPdfJson != null) {
                return;
            }
            lastProcessedUri = uriStr;
        }

        ioExecutor.execute(() -> {
            try {
                ContentResolver resolver = getContentResolver();
                String fileName = resolveFileName(resolver, targetUri);
                byte[] bytes;
                try (InputStream is = resolver.openInputStream(targetUri)) {
                    if (is == null) return;
                    ByteArrayOutputStream baos = new ByteArrayOutputStream();
                    byte[] buf = new byte[16384];
                    int read;
                    while ((read = is.read(buf)) != -1) {
                        baos.write(buf, 0, read);
                    }
                    bytes = baos.toByteArray();
                }

                JSONObject payload = new JSONObject();
                payload.put("fileName", fileName);
                payload.put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP));
                pendingPdfJson = payload.toString();

                runOnUiThread(() -> {
                    if (this.bridge != null && this.bridge.getWebView() != null) {
                        this.bridge.getWebView().evaluateJavascript(
                            "window.dispatchEvent(new Event('signet-android-pdf'));",
                            null
                        );
                    }
                });
            } catch (Exception e) {
                e.printStackTrace();
            }
        });
    }

    private String resolveFileName(ContentResolver resolver, Uri uri) {
        String name = null;
        if ("content".equals(uri.getScheme())) {
            try (Cursor cursor = resolver.query(uri, null, null, null, null)) {
                if (cursor != null && cursor.moveToFirst()) {
                    int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    if (idx >= 0) {
                        name = cursor.getString(idx);
                    }
                }
            } catch (Exception ignored) {
            }
        }
        if (name == null || name.trim().isEmpty()) {
            String seg = uri.getLastPathSegment();
            name = (seg != null && !seg.trim().isEmpty()) ? seg : "document.pdf";
        }
        if (!name.toLowerCase().endsWith(".pdf")) {
            name = name + ".pdf";
        }
        return name;
    }

    public class SignetAndroidBridge {
        @JavascriptInterface
        public String consumePendingPdf() {
            String out = pendingPdfJson;
            pendingPdfJson = null;
            return out;
        }

        @JavascriptInterface
        public boolean saveFileBase64(String fileName, String mimeType, String base64Data) {
            try {
                byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
                String safeName = (fileName == null || fileName.trim().isEmpty()) ? "export.pdf" : fileName;
                String safeMime = (mimeType == null || mimeType.trim().isEmpty()) ? "application/octet-stream" : mimeType;

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, safeMime);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri outUri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (outUri != null) {
                        try (OutputStream os = getContentResolver().openOutputStream(outUri)) {
                            if (os != null) {
                                os.write(bytes);
                            }
                        }
                    }
                } else {
                    File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    if (dir != null && !dir.exists()) {
                        dir.mkdirs();
                    }
                    File outFile = new File(dir, safeName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                    }
                }

                runOnUiThread(() ->
                    Toast.makeText(MainActivity.this, "Saved to Downloads: " + safeName, Toast.LENGTH_LONG).show()
                );
                return true;
            } catch (Exception e) {
                e.printStackTrace();
                return false;
            }
        }
    }
}
`;

fs.writeFileSync(mainActivityPath, mainActivitySource, 'utf8');
console.log('Patched MainActivity.java with SignetAndroidBridge at', mainActivityPath);
