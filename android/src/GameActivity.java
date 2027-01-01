package io.github.kalinkamineral.hmi.chronicle;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;

public final class GameActivity extends Activity {
    private static final int IMPORT = 1, EXPORT = 2;
    private WebView game;
    private final ApkUpdater updater = new ApkUpdater(this);
    private WebMessagePort savePort;
    private ValueCallback<Uri[]> picker;
    private String pendingSave;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root = new FrameLayout(this);
        game = new WebView(this);
        root.addView(game);
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 30) fitScreen(root);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        }

        WebSettings settings = game.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setDomStorageEnabled(true);
        settings.setJavaScriptEnabled(true);
        game.setBackgroundColor(0xff211b16);
        game.setWebViewClient(new GameAssets(this));
        game.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                                        FileChooserParams params) {
                if (picker != null) return false;
                // JSON、预设及脚本在不同文件管理器里可能被标记成普通文本。
                Intent choose = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                picker = callback;
                try {
                    startActivityForResult(choose, IMPORT);
                } catch (ActivityNotFoundException e) {
                    picker = null;
                    callback.onReceiveValue(null);
                    notice("无法导入，请检查系统文件管理器。");
                }
                return true;
            }
        });
        game.loadUrl(GameAssets.HOME);
    }

    private void fitScreen(FrameLayout root) {
        getWindow().setDecorFitsSystemWindows(false);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            Insets edges = insets.getInsets(WindowInsets.Type.systemBars()
                | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
            return WindowInsets.CONSUMED;
        });
    }

    @Override public void onBackPressed() { back(); }

    private void back() {
        game.evaluateJavascript("typeof hmiBack === 'function' && hmiBack()", handled -> {
            if (!"true".equals(handled)) moveTaskToBack(true);
        });
    }

    // 仅把备份和更新端口交给本地顶层页面，脚本沙箱和地图 iframe 无原生接口。
    void connectPage() {
        if (savePort != null) savePort.close();
        WebMessagePort[] pair = game.createWebMessageChannel();
        savePort = pair[0];
        savePort.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort port, WebMessage message) {
                exportSave(message.getData());
            }
        });
        game.postWebMessage(new WebMessage("hmi-save-port", new WebMessagePort[]{pair[1]}), GameAssets.ORIGIN);
        updater.connect(game);
    }

    private void exportSave(String message) {
        if (pendingSave != null) {
            notice("请先完成上一次导出。");
            return;
        }
        int split = message.indexOf('\n');
        if (split <= 0 || !message.substring(0, split).matches("hmi-[0-9a-f-]{36}-r[0-9]+\\.json")) {
            notice("无法导出，存档文件名无效。");
            return;
        }
        Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE).setType("application/json")
            .putExtra(Intent.EXTRA_TITLE, message.substring(0, split));
        pendingSave = message.substring(split + 1);
        try {
            startActivityForResult(create, EXPORT);
        } catch (ActivityNotFoundException e) {
            pendingSave = null;
            notice("无法导出，请检查系统文件管理器。");
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == ApkUpdater.PERMISSION) updater.permissionResult();
        else if (request == IMPORT && picker != null) {
            ArrayList<Uri> files = new ArrayList<>();
            if (result == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    for (int i = 0; i < data.getClipData().getItemCount(); ++i) {
                        files.add(data.getClipData().getItemAt(i).getUri());
                    }
                } else if (data.getData() != null) {
                    files.add(data.getData());
                }
            }
            for (Uri file : files) {
                if (file == null || !"content".equals(file.getScheme())) {
                    notice("请从系统文件管理器选择文件。");
                    files.clear();
                    break;
                }
            }
            ValueCallback<Uri[]> callback = picker;
            picker = null;
            callback.onReceiveValue(files.isEmpty() ? null : files.toArray(new Uri[0]));
        } else if (request == EXPORT) {
            String json = pendingSave;
            pendingSave = null;
            if (result != RESULT_OK) return;
            Uri file = data == null ? null : data.getData();
            if (json == null || file == null || !"content".equals(file.getScheme())) {
                notice("本次备份未写入，请重新导出。");
                return;
            }
            new Thread(() -> writeSave(file, json), "hmi-export").start();
        }
    }

    private void writeSave(Uri destination, String json) {
        try (OutputStream out = getContentResolver().openOutputStream(destination, "wt")) {
            if (out == null) throw new IOException("目标文件无法打开");
            out.write(json.getBytes(StandardCharsets.UTF_8));
        } catch (IOException | SecurityException e) {
            runOnUiThread(() -> notice("导出失败，" + e.getMessage()));
            return;
        }
        runOnUiThread(() -> notice("已导出存档备份。"));
    }

    void notice(String text) { Toast.makeText(this, text, Toast.LENGTH_LONG).show(); }

    @Override protected void onPause() {
        game.onPause();
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        game.onResume();
    }

    @Override protected void onDestroy() {
        updater.close();
        if (picker != null) picker.onReceiveValue(null);
        if (savePort != null) savePort.close();
        ((FrameLayout) game.getParent()).removeView(game);
        game.destroy();
        super.onDestroy();
    }
}
