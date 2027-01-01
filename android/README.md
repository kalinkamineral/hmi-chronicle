# 幻萌入侵 Android 版

APK 将网页版的规则、地图和基础美术一起装入手机。首次启动即可离线建档、行旅和游玩战略部分。图鉴扩展图库、检查更新和 AI 需要网络。AI 沿用网页直连方式，需要支持跨域的 HTTPS 接口。密钥保存在应用的 WebView 本地存储，导出进度不会带出密钥。

安装要求为 Android 8.0 或更高版本。游戏使用系统 WebView，请保持 Android System WebView 或提供该组件的 Chrome 处于可用的更新版本。

## 存档和升级

1. 在网页的「存档」中选择「导出 JSON」，保存到手机能访问的位置。
2. 打开 APK，点主菜单「存档 → 导入 JSON」，用系统文件管理器选中备份。导入会建立新世界线。
3. 要转回网页，在应用中导出 JSON，然后在网页中导入。网页版、APK 和本机 SQLite 版分别保存进度。JSON 仅用于前两者，进度不会自动同步。

局内也能从「更多 → 存档/分支」操作。请先备份再换设备、卸载或清除应用数据。后续更新请直接安装同包名、同签名的新版 APK。GitHub 的游戏版本检查仅供核对内容版本。

## 重新打包

本目录是独立的 Android 工程，包名为 `io.github.kalinkamineral.hmi.chronicle`。在 Windows 上使用 PowerShell 7.4+、Node.js 24.14、JDK 17、Android SDK Platform 36 和 Build Tools 36.0.0。将 `ANDROID_HOME` 和 `JAVA_HOME` 分别指向 SDK 与 JDK，或传入 `-SdkRoot` 和 `-JavaHome`。

在仓库根执行以下命令，输出目录须存在。

```powershell
node web/build.mjs --check
./android/build.ps1 -Output "$env:USERPROFILE/Downloads/HMI-Chronicle.apk"
```

只有首次创建独立签名时才加 `-CreateKey`。脚本将 PKCS#12 密钥和经 Windows DPAPI 保护的口令写入 `%LOCALAPPDATA%\hmi-chronicle\android-signing`，只供当前 Windows 用户使用。不要提交或分发这些文件。迁移开发机前需要用原 Windows 用户解出密码，将密钥和密码分别安全备份，单独复制加密口令文件不能保证换机后可用。更新已有 APK 要复用原签名，并递增 `AndroidManifest.xml` 中的 `versionCode`。

`build.ps1` 校验 `docs/` 和网页源码一致，`stage.mjs` 在临时目录接入 Android 备份、返回操作和更新说明。站点文件仍由 `web/build.mjs` 维护。构建脚本使用 SDK 工具编译、对齐、签名和验证，最后复制 APK。签名材料和模拟器均不参与资源打包。

## 验收

用干净的 Android 模拟器或测试手机安装。关闭网络后冷启动，检查公告、新建游戏、舆图拖动、切换窗口和继续游戏。用系统文件管理器导入网页导出的备份，再导回网页核对历史和数据表。覆盖安装后再测一次继续游戏。在线图库和真实模型应单独验证。
