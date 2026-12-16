package cz.kempkrumlov.app;

/*
 * Kemp Krumlov – Android aplikace.
 * Jen obal kolem živého webu (BuildConfig.START_URL): vše, co se změní na webu,
 * se v aplikaci projeví hned, bez nové instalace.
 *
 * Co obal doplňuje oproti holému WebView:
 *  - odkazy mimo kemp-krumlov.cz (mapy, e-mail, telefon…) otevře v jiné aplikaci,
 *  - stahování souborů ze serveru (DownloadManager s přihlášením),
 *  - soubory vytvořené v prohlížeči (exporty CSV, zálohy, faktury PDF – odkazy blob:)
 *    uloží do složky Stažené přes most KKAndroid.uloz(),
 *  - window.print() → tisk Androidu (KKAndroid.tisk()),
 *  - nová okna (window.open, target=_blank) jako okno přes celou obrazovku s tlačítky Tisk a Zavřít,
 *  - výběr souborů (nahrání fotek, import),
 *  - tlačítko Zpět jde zpět v historii stránky,
 *  - bez internetu srozumitelná stránka s tlačítkem Zkusit znovu.
 * Web aplikaci pozná podle „KempKrumlovApp“ v User-Agent.
 */

import android.Manifest;
import android.app.Activity;
import android.app.Dialog;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Message;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.Toast;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.Collections;

public class MainActivity extends Activity {

    private static final int VYBER_SOUBORU = 11;
    private static final String DOMENA = "kemp-krumlov.cz";
    private static final String DOCASNA = "408445.w45.wedos.ws";  // dočasná adresa WEDOS (než se přepne doména)

    /* skript vložený do každé stránky: tisk a ukládání souborů z prohlížeče (blob:/data:) přes most */
    private static final String SKRIPT =
        "(function(){if(window.__kkApp)return;window.__kkApp=1;var B=window.KKAndroid;if(!B)return;" +
        "window.print=function(){B.tisk(document.title||'')};" +
        "function uloz(h,n){fetch(h).then(function(r){return r.blob()}).then(function(b){var f=new FileReader();" +
        "f.onload=function(){var s=String(f.result);B.uloz(n||'',b.type||'application/octet-stream',s.slice(s.indexOf(',')+1))};" +
        "f.readAsDataURL(b)}).catch(function(e){B.chyba(String(e&&e.message||e))})}" +
        "document.addEventListener('click',function(e){var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(!a)return;" +
        "var h=a.href||'';if(/^(blob|data):/i.test(h)){e.preventDefault();e.stopPropagation();uloz(h,a.getAttribute('download'))}},true);" +
        "})();";

    private WebView web;
    private ProgressBar pruh;
    private Dialog okno;          // otevřené „nové okno“ (window.open)
    private String posledniUrl;   // pro „Zkusit znovu“
    private ValueCallback<Uri[]> vyberCallback;

    @Override
    protected void onCreate(Bundle stav) {
        super.onCreate(stav);
        FrameLayout koren = new FrameLayout(this);
        koren.setBackgroundColor(Color.parseColor("#0f2219"));
        web = new WebView(this);
        koren.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        pruh = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        pruh.setMax(100);
        pruh.setIndeterminate(false);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(3));
        lp.gravity = Gravity.TOP;
        koren.addView(pruh, lp);
        setContentView(koren);

        nastav(web, true);

        if (stav != null && web.restoreState(stav) != null) return;
        web.loadUrl(BuildConfig.START_URL);
    }

    /* společné nastavení pro hlavní okno i „nová okna“ */
    private void nastav(final WebView w, final boolean hlavni) {
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportMultipleWindows(true);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setAllowFileAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " KempKrumlovApp/" + BuildConfig.VERSION_NAME + " (Android; " + BuildConfig.FLAVOR + ")");

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(w, true);

        w.addJavascriptInterface(new Most(w), "KKAndroid");
        final boolean predem = WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT);
        if (predem) {
            try { WebViewCompat.addDocumentStartJavaScript(w, SKRIPT, Collections.singleton("*")); } catch (Exception ignored) { }
        }

        w.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return jinde(r.getUrl());
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                v.evaluateJavascript(SKRIPT, null);  // pojistka, kdyby skript „předem“ nešel
                if (hlavni) CookieManager.getInstance().flush();
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (!r.isForMainFrame()) return;
                posledniUrl = r.getUrl().toString();
                v.loadDataWithBaseURL(Uri.parse(BuildConfig.START_URL).getScheme() + "://" + Uri.parse(BuildConfig.START_URL).getHost() + "/offline", OFFLINE, "text/html", "utf-8", null);
            }
        });

        w.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView v, int p) {
                if (!hlavni) return;
                pruh.setProgress(p);
                pruh.setVisibility(p >= 100 ? View.GONE : View.VISIBLE);
            }

            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (vyberCallback != null) vyberCallback.onReceiveValue(null);
                vyberCallback = cb;
                Intent i = p.createIntent();
                if (p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try {
                    startActivityForResult(Intent.createChooser(i, "Vyberte soubor"), VYBER_SOUBORU);
                } catch (ActivityNotFoundException ex) {
                    vyberCallback = null;
                    zprava("V telefonu není aplikace pro výběr souborů.");
                    return false;
                }
                return true;
            }

            @Override
            public boolean onCreateWindow(WebView v, boolean dialog, boolean gesto, Message zprava) {
                WebView nove = otevriOkno();
                WebView.WebViewTransport t = (WebView.WebViewTransport) zprava.obj;
                t.setWebView(nove);
                zprava.sendToTarget();
                return true;
            }

            @Override
            public void onCloseWindow(WebView v) {
                if (okno != null && v != web) zavriOkno();
            }
        });

        w.setDownloadListener((url, ua, disp, mime, delka) -> stahni(url, ua, disp, mime));
    }

    /* adresy mimo kemp-krumlov.cz a jiná schémata (tel:, mailto:, geo:…) otevře jinde */
    private boolean jinde(Uri u) {
        String sch = u.getScheme() == null ? "" : u.getScheme().toLowerCase();
        String host = u.getHost() == null ? "" : u.getHost().toLowerCase();
        if ((sch.equals("https") || sch.equals("http")) && (host.equals(DOMENA) || host.endsWith("." + DOMENA) || host.equals(DOCASNA))) return false;
        if (sch.equals("about") || sch.equals("blob") || sch.equals("data") || sch.equals("javascript")) return false;
        try {
            Intent i = sch.equals("intent") ? Intent.parseUri(u.toString(), Intent.URI_INTENT_SCHEME) : new Intent(Intent.ACTION_VIEW, u);
            i.addCategory(Intent.CATEGORY_BROWSABLE);
            startActivity(i);
        } catch (Exception e) {
            zprava("Odkaz nejde otevřít.");
        }
        return true;
    }

    /* „nové okno“ přes celou obrazovku: nahoře Tisk a Zavřít */
    private WebView otevriOkno() {
        if (okno != null) zavriOkno();
        final WebView w = new WebView(this);
        nastav(w, false);
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.VERTICAL);
        l.setBackgroundColor(Color.WHITE);
        LinearLayout lista = new LinearLayout(this);
        lista.setBackgroundColor(Color.parseColor("#0f2219"));
        lista.setGravity(Gravity.END);
        lista.setPadding(dp(8), dp(6), dp(8), dp(6));
        Button tisk = tlacitko("Tisk");
        tisk.setOnClickListener(x -> vytiskni(w, "Kemp Krumlov"));
        Button zavrit = tlacitko("Zavřít");
        zavrit.setOnClickListener(x -> zavriOkno());
        lista.addView(tisk);
        lista.addView(zavrit);
        l.addView(lista, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        l.addView(w, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        okno = new Dialog(this, android.R.style.Theme_Material_Light_NoActionBar);
        okno.requestWindowFeature(Window.FEATURE_NO_TITLE);
        okno.setContentView(l);
        okno.setOnKeyListener((d, kod, ev) -> {
            if (kod == android.view.KeyEvent.KEYCODE_BACK && ev.getAction() == android.view.KeyEvent.ACTION_UP) {
                if (w.canGoBack()) w.goBack(); else zavriOkno();
                return true;
            }
            return false;
        });
        okno.show();
        return w;
    }

    private void zavriOkno() {
        if (okno == null) return;
        Dialog d = okno;
        okno = null;
        try { d.dismiss(); } catch (Exception ignored) { }
    }

    private Button tlacitko(String t) {
        Button b = new Button(this, null, android.R.attr.borderlessButtonStyle);
        b.setText(t);
        b.setTextColor(Color.parseColor("#f4a64a"));
        b.setAllCaps(false);
        b.setTextSize(16);
        return b;
    }

    private void vytiskni(WebView w, String nazev) {
        PrintManager pm = (PrintManager) getSystemService(PRINT_SERVICE);
        if (pm == null) { zprava("Tisk není v tomto zařízení k dispozici."); return; }
        String jm = (nazev == null || nazev.trim().isEmpty()) ? "Kemp Krumlov" : nazev.trim();
        pm.print(jm, w.createPrintDocumentAdapter(jm), new PrintAttributes.Builder().build());
    }

    /* soubor ze serveru (PDF návody, exporty) – stáhne DownloadManager s přihlášením */
    private void stahni(String url, String ua, String disp, String mime) {
        if (!url.startsWith("http")) return;  // blob:/data: řeší skript v stránce
        if (!smiUkladat()) return;
        try {
            String jm = URLUtil.guessFileName(url, disp, mime);
            DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url));
            String c = CookieManager.getInstance().getCookie(url);
            if (c != null) r.addRequestHeader("Cookie", c);
            r.addRequestHeader("User-Agent", ua);
            r.setMimeType(mime);
            r.setTitle(jm);
            r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, jm);
            ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(r);
            zprava("Stahuje se: " + jm);
        } catch (Exception e) {
            zprava("Soubor se nepodařilo stáhnout.");
        }
    }

    private boolean smiUkladat() {
        if (Build.VERSION.SDK_INT >= 29) return true;
        if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED) return true;
        requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, 12);
        zprava("Povolte ukládání souborů a zkuste to znovu.");
        return false;
    }

    /* most pro skript ve stránce */
    private class Most {
        private final WebView w;
        Most(WebView w) { this.w = w; }

        @JavascriptInterface
        public void tisk(final String nazev) {
            runOnUiThread(() -> vytiskni(w, nazev));
        }

        @JavascriptInterface
        public void uloz(final String jmeno, final String mime, final String b64) {
            runOnUiThread(() -> ulozSoubor(jmeno, mime, b64));
        }

        @JavascriptInterface
        public void chyba(final String text) {
            runOnUiThread(() -> zprava("Soubor se nepodařilo uložit."));
        }

        @JavascriptInterface
        public void znovu() {
            runOnUiThread(() -> web.loadUrl(posledniUrl != null ? posledniUrl : BuildConfig.START_URL));
        }
    }

    private void ulozSoubor(String jmeno, String mime, String b64) {
        if (!smiUkladat()) return;
        String m = (mime == null || mime.isEmpty()) ? "application/octet-stream" : mime.split(";")[0].trim();
        String jm = (jmeno == null ? "" : jmeno.replaceAll("[\\\\/:*?\"<>|]", "_")).trim();
        if (jm.isEmpty()) {
            String pr = MimeTypeMap.getSingleton().getExtensionFromMimeType(m);
            jm = "kemp-krumlov-" + System.currentTimeMillis() + (pr != null ? "." + pr : "");
        }
        try {
            byte[] data = Base64.decode(b64, Base64.DEFAULT);
            Uri uri = null;
            if (Build.VERSION.SDK_INT >= 29) {
                ContentResolver cr = getContentResolver();
                ContentValues cv = new ContentValues();
                cv.put(MediaStore.Downloads.DISPLAY_NAME, jm);
                cv.put(MediaStore.Downloads.MIME_TYPE, m);
                cv.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                if (uri == null) throw new Exception("insert");
                try (OutputStream o = cr.openOutputStream(uri)) { o.write(data); }
            } else {
                File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (!dir.exists()) dir.mkdirs();
                try (OutputStream o = new FileOutputStream(new File(dir, jm))) { o.write(data); }
            }
            zprava("Uloženo do složky Stažené: " + jm);
            if (uri != null) {
                Intent i = new Intent(Intent.ACTION_VIEW);
                i.setDataAndType(uri, m);
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                try { startActivity(i); } catch (ActivityNotFoundException ignored) { }
            }
        } catch (Exception e) {
            zprava("Soubor se nepodařilo uložit.");
        }
    }

    @Override
    protected void onActivityResult(int kod, int vysledek, Intent data) {
        if (kod != VYBER_SOUBORU) { super.onActivityResult(kod, vysledek, data); return; }
        if (vyberCallback == null) return;
        Uri[] u = null;
        if (vysledek == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                int n = data.getClipData().getItemCount();
                u = new Uri[n];
                for (int i = 0; i < n; i++) u[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data.getData() != null) {
                u = new Uri[]{data.getData()};
            }
        }
        vyberCallback.onReceiveValue(u);
        vyberCallback = null;
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
        web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        zavriOkno();
        web.destroy();
        super.onDestroy();
    }

    private void zprava(String t) {
        Toast.makeText(this, t, Toast.LENGTH_LONG).show();
    }

    private int dp(int x) {
        return Math.round(x * getResources().getDisplayMetrics().density);
    }

    private static final String OFFLINE =
        "<!doctype html><html lang=cs><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>" +
        "<title>Bez připojení</title><body style=\"margin:0;min-height:100vh;display:grid;place-items:center;background:#0f2219;color:#fff;font:16px/1.5 system-ui,sans-serif;text-align:center\">" +
        "<div style='padding:24px;max-width:420px'><div style='font-size:48px'>📶</div><h1 style='font-size:22px;margin:12px 0'>Nejste připojeni k internetu</h1>" +
        "<p style='opacity:.8;margin:0 0 20px'>Aplikace potřebuje internet. Zkontrolujte Wi-Fi nebo mobilní data a zkuste to znovu.</p>" +
        "<button onclick='KKAndroid.znovu()' style='min-height:48px;padding:10px 24px;border:0;border-radius:12px;background:#f4a64a;color:#0f2219;font:inherit;font-weight:700'>Zkusit znovu</button></div></body></html>";
}
