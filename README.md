# 幻萌入侵 · 独立前端

[在线试玩](https://kalinkamineral.github.io/hmi-chronicle/) · [瓜州试读](https://kalinkamineral.github.io/hmi-chronicle/?view=main&sample=lord) · [校场演武](https://kalinkamineral.github.io/hmi-chronicle/?view=main&sample=battle&tab=army) · [反馈问题](https://github.com/kalinkamineral/hmi-chronicle/issues)

这是非官方同人项目的静态试玩分支。选一个样例，点「长卷 → 美化」试用预设和正文助手，点「笺」翻阅、挂签。全图可拖动、缩放，点击地名读地志和人物。分享地址栏链接可定位样例，不包含临时战况、预设或个人设置。反馈时请写明浏览器、样例、操作和预期，不要附密钥、私聊或存档。

页面从本站加载公开样例、驿路示意图和世界书阅读数据，不连接本机游戏、云端模型或存档库。四个开局均为固定快照；试读篇章为网页示例，演武进度在切换样例后重置。网页用程序绘制的场景和棋子，不含商业音乐、游戏贴图及模组立绘。

## 正文助手

在正文预设里打开「正文助手」，可导入含 `extensions.tavern_helper.scripts` 的预设、单脚本或文件夹 JSON、自包含 JS。脚本默认不启用，先检查源码。只导入可信内容，勿包含密码、密钥或私密数据。预设和启停状态保存在此浏览器的站点存储中。脚本在隔离 Worker 中读取当前长卷；不支持宿主 DOM、远程依赖或完整酒馆扩展。

```js
replaceScriptButtons([{name:'读信',visible:true}]);
eventOnButton('读信',()=>HMI.panel('<p>'+HMI.escape(getChatMessages(HMI.sourceId)[0].message)+'</p>'));
```

正文模板可以使用 `<button data-hmi-script="驿报" data-hmi-button="读信">展开</button>` 连接名为「驿报」的已启用助手。点击后 `HMI.sourceId` 指向该篇正文。

## 开发与发布

`docs/` 就是可直接编辑的 HTML、CSS、ES 模块和静态 JSON，不需要安装依赖。用 `python -m http.server 8080 --directory docs --bind localhost` 浏览，不能直接双击 HTML。Node 运行 `node --test tests/plugins.test.mjs`。GitHub Pages 从 `main:/docs` 发布；更新推送后复用同一网页地址。此仓库由开发工程白名单同步，需保留的修改也要回到相应源文件中。

