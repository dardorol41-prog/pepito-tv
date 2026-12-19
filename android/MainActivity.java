package tv.pepito.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JsPromptResult;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.IOException;
import java.util.Collections;

/** Muestra PEPITO TV a pantalla completa y le pasa las teclas del control remoto. */
public class MainActivity extends Activity {

    // Dirección interna (reservada por Google para esto): los archivos salen del propio APK.
    private static final String SERVIDOR = "appassets.androidplatform.net";
    private static final String ORIGEN = "https://" + SERVIDOR + "/";
    private static final String PEDIDO_APP = "pepito:abrirApp";

    private WebView web;
    private boolean enPausa = false;

    @Override
    protected void onCreate(Bundle estado) {
        super.onCreate(estado);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        try {
            web = new WebView(this);
        } catch (RuntimeException e) {
            TextView t = new TextView(this);
            t.setGravity(Gravity.CENTER);
            t.setTextSize(24);
            t.setText("PEPITO TV necesita \"Android System WebView\".\nActualizalo desde Play Store y volvé a abrir la app.");
            setContentView(t);
            return;
        }
        web.setBackgroundColor(0xFF12143D);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        web.setWebViewClient(new Cliente());
        web.setWebChromeClient(new Cromo());
        setContentView(web);
        pantallaCompleta();
        web.requestFocus();
        web.loadUrl(ORIGEN + "index.html");
    }

    @SuppressWarnings("deprecation")
    private void pantallaCompleta() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override
    public void onWindowFocusChanged(boolean conFoco) {
        super.onWindowFocusChanged(conFoco);
        if (conFoco) pantallaCompleta();
    }

    @Override
    protected void onStop() {
        if (web != null) {
            enPausa = true;
            web.evaluateJavascript("window.pepitoPausa && window.pepitoPausa()", null);
        }
        super.onStop();
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (web != null && enPausa) {
            enPausa = false;
            web.evaluateJavascript("window.pepitoSeguir && window.pepitoSeguir()", null);
        }
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            setContentView(new View(this));
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    /* ---------- Control remoto ---------- */

    private static String nombreTecla(int codigo) {
        switch (codigo) {
            case KeyEvent.KEYCODE_DPAD_UP: return "ArrowUp";
            case KeyEvent.KEYCODE_DPAD_DOWN: return "ArrowDown";
            case KeyEvent.KEYCODE_DPAD_LEFT: return "ArrowLeft";
            case KeyEvent.KEYCODE_DPAD_RIGHT: return "ArrowRight";
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_ENTER:
            case KeyEvent.KEYCODE_NUMPAD_ENTER:
            case KeyEvent.KEYCODE_BUTTON_A: return "Enter";
            case KeyEvent.KEYCODE_CHANNEL_UP:
            case KeyEvent.KEYCODE_PAGE_UP: return "ChannelUp";
            case KeyEvent.KEYCODE_CHANNEL_DOWN:
            case KeyEvent.KEYCODE_PAGE_DOWN: return "ChannelDown";
            default:
        }
        if (codigo >= KeyEvent.KEYCODE_0 && codigo <= KeyEvent.KEYCODE_9) {
            return String.valueOf(codigo - KeyEvent.KEYCODE_0);
        }
        if (codigo >= KeyEvent.KEYCODE_NUMPAD_0 && codigo <= KeyEvent.KEYCODE_NUMPAD_9) {
            return String.valueOf(codigo - KeyEvent.KEYCODE_NUMPAD_0);
        }
        return null;
    }

    // Las teclas van directo a la app: así el video de YouTube nunca se queda con el control.
    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        if (web == null) return super.dispatchKeyEvent(e);
        int codigo = e.getKeyCode();
        if (codigo == KeyEvent.KEYCODE_BACK || codigo == KeyEvent.KEYCODE_ESCAPE) {
            if (e.getAction() == KeyEvent.ACTION_UP && !e.isCanceled()) atras();
            return true;
        }
        String tecla = nombreTecla(codigo);
        if (tecla == null) return super.dispatchKeyEvent(e);
        if (e.getAction() == KeyEvent.ACTION_DOWN || e.getAction() == KeyEvent.ACTION_UP) {
            String tipo = e.getAction() == KeyEvent.ACTION_DOWN ? "keydown" : "keyup";
            web.evaluateJavascript("window.pepitoTecla && window.pepitoTecla('" + tipo + "','" + tecla + "',"
                    + (e.getRepeatCount() > 0) + ")", null);
        }
        return true;
    }

    private void atras() {
        web.evaluateJavascript("!!(window.pepitoAtras && window.pepitoAtras())", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String respuesta) {
                if (!"true".equals(respuesta)) finish();
            }
        });
    }

    /* ---------- Abrir otras apps ---------- */

    private void abrirApp(String paquete, String nombre) {
        Intent i = null;
        if (!paquete.isEmpty()) {
            i = getPackageManager().getLeanbackLaunchIntentForPackage(paquete);
            if (i == null) i = getPackageManager().getLaunchIntentForPackage(paquete);
        }
        if (i == null) {
            Toast.makeText(this, nombre + " no está instalada. Te llevo a Play Store.", Toast.LENGTH_LONG).show();
            i = new Intent(Intent.ACTION_VIEW, Uri.parse(paquete.isEmpty()
                    ? "market://search?c=apps&q=" + Uri.encode(nombre)
                    : "market://details?id=" + Uri.encode(paquete)));
        }
        try {
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (RuntimeException e) {
            Toast.makeText(this, "No pude abrir " + nombre + ".", Toast.LENGTH_LONG).show();
        }
    }

    private class Cromo extends WebChromeClient {
        // Solo la propia app puede pedir que se abra otra; los videos insertados, no.
        @Override
        public boolean onJsPrompt(WebView v, String url, String mensaje, String datos, JsPromptResult r) {
            if (url != null && url.startsWith(ORIGEN) && PEDIDO_APP.equals(mensaje)) {
                try {
                    JSONObject o = new JSONObject(datos);
                    abrirApp(o.optString("paquete"), o.optString("nombre"));
                } catch (org.json.JSONException e) {
                    // pedido mal armado: no hacemos nada
                }
            }
            r.cancel();
            return true;
        }
    }

    /* ---------- Archivos de la app ---------- */

    private static String tipoDe(String archivo) {
        if (archivo.endsWith(".html")) return "text/html";
        if (archivo.endsWith(".js")) return "application/javascript";
        if (archivo.endsWith(".css")) return "text/css";
        if (archivo.endsWith(".json")) return "application/json";
        return "application/octet-stream";
    }

    private class Cliente extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest pedido) {
            Uri u = pedido.getUrl();
            if (!SERVIDOR.equals(u.getHost())) return null;
            String archivo = u.getPath() == null ? "" : u.getPath().replaceFirst("^/", "");
            try {
                return new WebResourceResponse(tipoDe(archivo), "utf-8", getAssets().open(archivo));
            } catch (IOException e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                        Collections.<String, String>emptyMap(), new java.io.ByteArrayInputStream(new byte[0]));
            }
        }

        // La pantalla principal nunca se va a otra página.
        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest pedido) {
            return pedido.isForMainFrame() && !SERVIDOR.equals(pedido.getUrl().getHost());
        }

        // Si el decodificador se queda sin memoria, la app se reinicia sola en vez de cerrarse.
        @Override
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detalle) {
            recreate();
            return true;
        }
    }
}
