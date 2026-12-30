'use strict';
const path = require('node:path');
const { Game } = require('./game.cjs');
const game = new Game(process.env.HMI_SAVES || path.join(__dirname, 'saves'));
const [action, arg, target] = process.argv.slice(2);
if (action === 'list') console.table(game.list());
else if (action === 'backup' && arg && target) console.log('备份已保存：', game.backup(arg, target));
else if (action === 'restore' && arg) console.log('已恢复至新存档：', game.restore(arg).id);
else throw Error('用法：npm run saves -- list | backup 存档编号 文件.hmi | restore 文件.hmi');
