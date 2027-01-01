package io.github.kalinkamineral.hmi.chronicle;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.util.Log;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;

final class GameAssets extends WebViewClient {
    static final Uri ORIGIN = Uri.parse("https://appassets.androidplatform.net");
    private static final String BASE = "/hmi-chronicle/";
    static final String HOME = ORIGIN + BASE;
    private final GameActivity activity;

    GameAssets(GameActivity activity) { this.activity = activity; }

    private static boolean local(Uri uri) {
        return "https".equals(uri.getScheme()) && ORIGIN.getAuthority().equals(uri.getEncodedAuthority());
    }

    private static boolean gamePage(Uri uri) {
        String path = uri.getPath();
        return local(uri) && (BASE.equals(path) || (BASE + "index.html").equals(path)
            || (BASE + "backup.html").equals(path));
    }

    @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        if (!request.isForMainFrame()) return !local(uri) && !"about".equals(uri.getScheme());
        if (gamePage(uri)) return false;
        if (!local(uri) && request.hasGesture() && "https".equals(uri.getScheme())) {
            try {
                activity.startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE));
            } catch (ActivityNotFoundException e) {
                activity.notice("请安装浏览器后打开此链接。");
            }
        }
        return true;
    }

    @Override public void onPageFinished(WebView view, String url) {
        if (gamePage(Uri.parse(url)) && url.equals(view.getUrl())) activity.connectExport();
    }

    @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        if (!local(uri)) return request.isForMainFrame() ? error(403, "Forbidden") : null;
        String path = uri.getPath();
        if (!path.startsWith(BASE) || path.contains("/../") || path.indexOf('\\') >= 0) {
            return error(404, "Not Found");
        }
        if (BASE.equals(path)) path += "index.html";
        String mime;
        switch (path.substring(path.lastIndexOf('.') + 1)) {
            case "mjs": mime = "text/javascript"; break;
            case "html": mime = "text/html"; break;
            case "css": mime = "text/css"; break;
            case "json": mime = "application/json"; break;
            case "webp": mime = "image/webp"; break;
            case "png": mime = "image/png"; break;
            case "jpg": mime = "image/jpeg"; break;
            default: return error(404, "Not Found");
        }
        try {
            InputStream body = activity.getAssets().open(path.substring(1));
            return new WebResourceResponse(mime, mime.startsWith("image/") ? null : "UTF-8",
                200, "OK", Collections.singletonMap("Cache-Control", "no-store"), body);
        } catch (FileNotFoundException e) {
            Log.e("HmiAssets", "Missing packaged resource " + path, e);
            return error(404, "Not Found");
        } catch (IOException e) {
            Log.e("HmiAssets", "Cannot read " + path, e);
            return error(500, "Read Error");
        }
    }

    private static WebResourceResponse error(int code, String message) {
        return new WebResourceResponse("text/plain", "UTF-8", code, message, null, null);
    }
}
