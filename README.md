# 十字军之王 · 幻萌入侵 867

**[下载 Android APK](https://github.com/kalinkamineral/hmi-chronicle/releases) · [在线游玩](https://kalinkamineral.github.io/hm-invasion/)** · [原入口](https://kalinkamineral.github.io/hmi-chronicle/) · [只读备份存档](https://kalinkamineral.github.io/hmi-chronicle/backup.html) · [下载本机版 ZIP](https://github.com/kalinkamineral/hmi-chronicle/archive/refs/heads/main.zip)

网页版是主版本。打开网址，点「开始游戏」，在舆图选择特殊领主、受召提督或无地冒险者，确认建档即可启程。玩家不需要下载程序、安装 Node.js 或启动服务器。

不配模型也能游玩战略部分，包括行旅、领地治理、庄园与行营、募兵、三池召集、校场演武和战役。页面保留原版菜单、地图、战阵动画、书信和世界书。共享规则在浏览器内运行，GitHub Pages 提供静态文件，不负责保管玩家存档或转发模型请求。

## 存档和换设备

- 进度自动写入当前浏览器的 IndexedDB。「继续游戏」读取最近更新的进度，主菜单「存档」或局内「更多 → 存档/分支」可以选档、从第 0 版分支、导入和导出 JSON。
- 旧网页存档沿用原数据库。导入备份会建立新世界线，不覆盖原档。仅导入可信文件。若游戏启动失败，可用上方的只读备份页单独导出。
- **换设备、换浏览器或清理网站数据前，请先导出 JSON。** 隐私窗口关闭后可能丢失进度。不要在多个标签页同时操作同一档；遇到冲突请刷新。备份含剧情与书信，不含模型设置，请勿公开上传。
- 本机版使用独立的 SQLite 存档，不与网页自动同步，不能直接使用网页版 JSON。

## 正文与 AI 书信

在主菜单「设置」或局内「更多 → API设置」填写支持浏览器跨域访问（CORS）的 HTTPS 兼容接口、自己的 API Key 和模型 ID。支持 `/v1` 基址或完整 `/chat/completions` 地址；可拉取模型或手填，测试后保存。默认模型可用于全部阶段，也可以单独指定选书、剧情推进、正文、事实提取、场外推演、书信模型。

模型请求和相关剧情从浏览器直接发给你指定的服务，费用由该服务收取。密钥以明文保存在浏览器 localStorage，同源网页也可读取；只在可信设备和站点上使用，建议使用限额密钥，不需要时点「清空配置」。接口不支持跨域时可改用支持直连的服务或下方本机版。

## 舆图

[单独查看行旅图](https://kalinkamineral.github.io/hmi-chronicle/map-only/showcase.html)可预览城镇和交通。进入游戏后，舆图还会显示存档中的旅团、人物、城市归属、商路与铁路。

手机用单指拖动、双指缩放，电脑用鼠标拖动、滚轮缩放。先显示全境底图，放大后按视口补齐区域和高清瓦片。网络较慢时仍可在底图上定位。点击城标查看地点，点击头像查看人物。原势力版图、法理分区和静态王国界已移除，城市仍以势力色和光环显示归属和易主情况。

## 网页开发和发布

`standalone-frontend/public/` 是两版共用的界面，`standalone/` 提供游戏规则与内容，`output/map-only/` 提供地图。`web/` 负责浏览器存储、模型直连和打包。改这些源文件，不要直接维护 `docs/` 中的生成文件。

使用 Node.js 24.14.0，在仓库根目录执行（无需安装 npm 依赖）：

```sh
node web/build.mjs
node web/build.mjs --check
node --test "standalone-frontend/tests/*.test.mjs" "standalone-frontend/tools/*.test.mjs" "standalone/tests/*.test.cjs" "web/*.test.mjs" "art-worker/*.test.mjs"
node web/preview.mjs
```

预览地址为 <http://127.0.0.1:19682/hmi-chronicle/>。这是静态文件服务，不连接本机游戏后端。将源码和生成的 `docs/` 一起提交到 `main`，GitHub Pages 从 `main/docs` 发布，站点子路径为 `/hmi-chronicle/`。`/hm-invasion/` 是同域快捷入口，直接加载这份发布内容，两者共用存档和换装偏好。

## 可选：本机独立版

解压整个仓库并保持目录相邻，使用 Node.js 24.14.0 或更高版本。无需构建网页。

Windows 下先双击 `standalone/启动后端.bat`，再双击 `standalone-frontend/启动前端预览.bat`，保留两个终端窗口。也可以在仓库根目录分两个终端运行：

```sh
node --env-file-if-exists=standalone/.env standalone/server.cjs
```

```sh
node standalone-frontend/serve.mjs 18671
```

打开 <http://127.0.0.1:18671/>。只开前端可看样例；正式建档请先启动后端。独立版使用本地 SQLite，模型设置、密钥和存档只留在自己电脑上。请勿将本机服务转发到公网。需要单独体验河湟战役可运行 `standalone-frontend/预览河湟战役.bat`。

## 美术

- `standalone-frontend/public/assets/`：菜单轮播、战阵、庄园、行旅精灵、聚落与路网；`output/map-only/assets/`：地形瓦片、地点、头像、兵种、城池与船只；`standalone/content/art.json` 和 `assets.json`：军籍、营造、地形与开局图片。请保留这些路径。
- 网页版在主菜单「图鉴」、局内「更多 → 图鉴」或开局「立绘 / 换装」查看角色、誓约和情书 CG。选中装扮及常态或大破后，点击「设为游戏内立绘」。偏好按角色保存在当前浏览器中，跨存档生效，不随存档 JSON 迁移。在线索引不可用时仍可使用基础头像游玩。
- 在线图库由 `art-worker/` 只读提供，R2 桶保持私有。更新图包时，维护者使用与桶内分卷配套的索引执行 `node art-worker/prepare.mjs <catalog.json.gz 的路径>`，再运行 `wrangler deploy --config art-worker/wrangler.toml`。索引只在本机生成并随 Worker 部署，不提交图包、生成索引或凭据。普通网页构建不依赖 Wrangler。
- 本机版读取本地模组，需安装 Python 和 Pillow，必要时将 `HMI_PYTHON` 指向安装了 Pillow 的 Python 程序，将 `CK3_STEAMAPPS` 指向自己的 `steamapps` 文件夹，再启动前端。程序读取 `workshop/content/1158310` 下已有的模组，按需生成本机缓存。
- 对应模组编号：2973143830（主扩展）、2224124758（角色包）、3009113176（婚舰）、3818986521（誓约场景）、2824455388（少女前线）、2839796643（明日方舟）。本仓库不包含 Steam 模组库、转换缓存或商业菜单配乐。未提供配乐时菜单音乐不可用。字体仍按原页面从外部加载。
- 已配置私有 Cloudflare R2 图库的维护者，可将 `HMI_R2_PROJECT` 设为解压后的仓库根目录，再从私有工具目录运行 `node start-r2.mjs`，访问 <http://127.0.0.1:19671/>。这只替换本次启动的模组取图方式。私有启动器、图库与访问凭据不随 ZIP 分发，普通启动不需要 Cloudflare 账号。

## 版本说明

`standalone-frontend/` 保留本机界面与服务，`standalone/` 提供运行所需的后端、内容和预览样例。仓库不含制卡母工程、素材源包、依赖私人路径的离线战阵制图脚本或旧网页发布器。[地形瓦片和聚落生成说明](standalone-frontend/README.md#行旅图与路网)列出了仓库自带的离线制图工具。普通网页构建直接使用已生成的资源。

河湟战役预览沿用原工程的临时目录规则：相对 `standalone-frontend/` 在 `../../../output/temp/` 新建 `hmi-hehuang-*` 目录。运行该预览时请确保上级路径可写；正常游戏不使用这个目录。

旧静态改编版已归档到 [legacy-web-18f735c](https://github.com/kalinkamineral/hmi-chronicle/tree/legacy-web-18f735c)。当前网页直接使用本机版的前端和规则，不再运行旧网页发布器。
