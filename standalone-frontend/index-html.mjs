import { readFileSync } from 'node:fs';

// 菜单音频是可选的本地文件，不随网页版发布。
export function renderIndexHtml({ menuMusic }) {
  const html = readFileSync(new URL('./public/index.html', import.meta.url), 'utf8');
  return menuMusic ? html : html.replace(/^.*id="(?:menu-music|btn-menu-music)".*\r?\n/gm, '');
}
