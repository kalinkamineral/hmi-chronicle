package io.github.kalinkamineral.hmi.chronicle;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.provider.Settings;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebView;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.net.ssl.HttpsURLConnection;

final class ApkUpdater {
    static final int PERMISSION = 3;
    private static final String ROOT = "https://github.com/kalinkamineral/hmi-chronicle/releases/download/android-v";
    private static final Pattern ASSET = Pattern.compile("HMI-Chronicle-v([0-9]+\\.[0-9]+\\.[0-9]+)-([1-9][0-9]{0,9})\\.apk");
    private static final long LIMIT = 256L * 1024 * 1024;
    private final GameActivity activity;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private WebMessagePort port;
    private Future<?> download;
    private boolean ready;
    private int generation;

    ApkUpdater(GameActivity activity) { this.activity = activity; }

    void connect(WebView game) {
        reset();
        if (port != null) port.close();
        WebMessagePort[] pair = game.createWebMessageChannel();
        port = pair[0];
        port.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort sender, WebMessage message) {
                if (pair[0] != port) return;
                String command = message.getData();
                if ("cancel".equals(command)) reset();
                else if ("install".equals(command) && ready) install();
                else if (download == null && command != null) start(command);
            }
        });
        game.postWebMessage(new WebMessage("hmi-update-port", new WebMessagePort[]{pair[1]}), GameAssets.ORIGIN);
    }

    private void reset() {
        generation++;
        if (download != null) download.cancel(true);
        download = null;
        ready = false;
    }

    void close() {
        reset();
        if (port != null) port.close();
        worker.shutdownNow();
    }

    private void send(String value) { port.postMessage(new WebMessage(value)); }

    private void start(String name) {
        Matcher match = ASSET.matcher(name);
        if (!match.matches()) { send("error:安装包文件名无效。"); return; }
        String version = match.group(1);
        long code = Long.parseLong(match.group(2));
        ready = false;
        int id = ++generation;
        download = worker.submit(() -> {
            try {
                File file = UpdateProvider.apk(activity);
                if (!verified(file, version, code)) {
                    fetch(new URL(ROOT + version + "/" + name), file, id);
                    if (Thread.currentThread().isInterrupted()) return;
                    if (!verified(file, version, code)) throw new IOException("安装包损坏，或包名、签名、版本不匹配。已停止安装。");
                }
                activity.runOnUiThread(() -> {
                    if (id != generation) return;
                    download = null;
                    ready = true;
                    send("ready");
                });
            } catch (IOException | SecurityException | PackageManager.NameNotFoundException e) {
                activity.runOnUiThread(() -> {
                    if (id != generation) return;
                    download = null;
                    send("error:下载或验证失败。" + e.getMessage());
                });
            }
        });
    }

    @SuppressWarnings("deprecation") // Android 8 和新系统均可读取此应用的单一签名。
    private boolean verified(File file, String version, long code) throws PackageManager.NameNotFoundException {
        if (!file.isFile()) return false;
        PackageManager pm = activity.getPackageManager();
        PackageInfo installed = pm.getPackageInfo(activity.getPackageName(), PackageManager.GET_SIGNATURES);
        PackageInfo apk = pm.getPackageArchiveInfo(file.getPath(), PackageManager.GET_SIGNATURES);
        return apk != null && installed.packageName.equals(apk.packageName) && apk.versionCode == code
            && code > installed.versionCode && version.equals(apk.versionName) && apk.signatures != null
            && apk.signatures.length == 1 && Arrays.equals(installed.signatures, apk.signatures);
    }

    private void fetch(URL url, File file, int id) throws IOException {
        HttpsURLConnection http = (HttpsURLConnection) url.openConnection();
        http.setConnectTimeout(15000);
        http.setReadTimeout(30000);
        http.setRequestProperty("Accept-Encoding", "identity");
        try {
            int status = http.getResponseCode();
            if (status != 200) throw new IOException("GitHub HTTP " + status);
            long total = http.getContentLengthLong();
            if (total > LIMIT) throw new IOException("安装包超过 256 MiB。");
            try (InputStream in = http.getInputStream(); FileOutputStream out = new FileOutputStream(file)) {
                byte[] buffer = new byte[65536];
                long bytes = 0, last = 0;
                int count;
                while ((count = in.read(buffer)) != -1) {
                    if (Thread.currentThread().isInterrupted()) return;
                    bytes += count;
                    if (bytes > LIMIT) throw new IOException("安装包超过 256 MiB。");
                    out.write(buffer, 0, count);
                    long now = android.os.SystemClock.elapsedRealtime();
                    if (now - last >= 200 || bytes == total) {
                        last = now;
                        String progress = "bytes:" + bytes;
                        activity.runOnUiThread(() -> { if (id == generation) send(progress); });
                    }
                }
                if (total >= 0 && bytes != total) throw new IOException("安装包下载不完整。");
            }
        } finally { http.disconnect(); }
    }

    void permissionResult() {
        if (!ready) return;
        if (activity.getPackageManager().canRequestPackageInstalls()) install();
        else send("retry:尚未允许安装。可重试或从 GitHub 手动下载。");
    }

    private void install() {
        try {
            if (!activity.getPackageManager().canRequestPackageInstalls()) {
                activity.startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + activity.getPackageName())), PERMISSION);
                return;
            }
            if (!UpdateProvider.apk(activity).isFile()) { send("error:缓存已清理，请重新下载。"); return; }
            activity.startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(UpdateProvider.URI, UpdateProvider.MIME)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
        } catch (ActivityNotFoundException | SecurityException e) {
            send("retry:无法打开系统安装界面，请从 GitHub 手动下载。");
        }
    }
}
