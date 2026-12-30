# 十字军之王 · 幻萌入侵 867｜本机独立版

[下载独立版 ZIP](https://github.com/kalinkamineral/hmi-chronicle/archive/refs/heads/main.zip) · [原版前端](standalone-frontend/public/) · [行旅图](output/map-only/) · [旧网页版存档导出](https://kalinkamineral.github.io/hmi-chronicle/)

这是本机运行的独立版，不是静态网页改编版。解压整个仓库并保持目录相邻，使用 Node.js 24.14.0 或更高版本。无需安装 npm 依赖，无需执行构建。

## 启动

Windows 下先双击 `standalone/启动后端.bat`，再双击 `standalone-frontend/启动前端预览.bat`，保留两个终端窗口。也可以在仓库根目录分两个终端运行：

```sh
node --env-file-if-exists=standalone/.env standalone/server.cjs
```

```sh
node standalone-frontend/serve.mjs 18671
```

打开 <http://127.0.0.1:18671/>。只开前端可看样例；正式建档请先启动后端。独立版使用本地 SQLite，模型设置、密钥和存档只留在自己电脑上。请勿将本机服务转发到公网。需要单独体验河湟战役可运行 `standalone-frontend/预览河湟战役.bat`。

## 美术

- `standalone-frontend/public/assets/`：菜单轮播、战阵、庄园、行旅、地图图层；`output/map-only/assets/`：底图、地点、头像、兵种、城池与船只；`standalone/content/art.json` 和 `assets.json`：军籍、营造、地形与开局图片。请保留这些路径。
- 图鉴、换装及额外 CG 沿用原前端的本机读取方式。需安装 Python 和 Pillow，必要时将 `HMI_PYTHON` 指向安装了 Pillow 的 Python 程序，将 `CK3_STEAMAPPS` 指向自己的 `steamapps` 文件夹，再启动前端。程序读取 `workshop/content/1158310` 下已有的模组，按需生成本机缓存。
- 对应模组编号：2973143830（主扩展）、2224124758（角色包）、3009113176（婚舰）、3818986521（誓约场景）、2824455388（少女前线）、2839796643（明日方舟）。本仓库不包含 Steam 模组库、转换缓存或商业菜单配乐。未提供配乐时菜单音乐不可用。字体仍按原页面从外部加载。
- 已配置私有 Cloudflare R2 图库的维护者，可将 `HMI_R2_PROJECT` 设为解压后的仓库根目录，再从私有工具目录运行 `node start-r2.mjs`，访问 <http://127.0.0.1:19671/>。这只替换本次启动的模组取图方式。私有启动器、图库与访问凭据不随 ZIP 分发，普通启动不需要 Cloudflare 账号。

## 版本说明

`standalone-frontend/` 保留本机界面与服务，`standalone/` 提供运行所需的后端、内容和预览样例。此处是直接运行的快照，不含制卡母工程、素材源包、依赖私人路径的离线战阵制图脚本或旧网页发布器。子目录原始说明中涉及母工程、重新制图、构建和旧网页发布的章节不适用于此仓库。

河湟战役预览沿用原工程的临时目录规则：相对 `standalone-frontend/` 在 `../../../output/temp/` 新建 `hmi-hehuang-*` 目录。运行该预览时请确保上级路径可写；正常游戏不使用这个目录。

旧静态改编版已归档到 [legacy-web-18f735c](https://github.com/kalinkamineral/hmi-chronicle/tree/legacy-web-18f735c)。原 Pages 地址仅提供下载说明和旧浏览器进度的只读导出，不运行游戏。旧网页 JSON 不是独立版 SQLite 存档，请自行保存备份，不要公开上传。
