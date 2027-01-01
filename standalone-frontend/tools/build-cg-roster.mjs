// 根据 standalone/content/{warshipgirls,arknights,griffin}.json 生成精简三池名录供 cg-dna.mjs 离线推导 NAI 角色 Tag。
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const contentDir = join(root, 'standalone', 'content');
const outFile = join(root, 'standalone-frontend', 'public', 'js', 'cg-roster.mjs');

function readPool(filename) {
  const raw = JSON.parse(readFileSync(join(contentDir, filename), 'utf8'));
  return raw.map((item) => {
    const row = [String(item.id || '').trim(), String(item.name || '').trim()];
    const alias = String(item.alias || '').trim();
    if (alias && alias !== row[1]) row.push(alias);
    return row;
  });
}

export function buildCgRosterSource() {
  const wsg = readPool('warshipgirls.json');
  const ark = readPool('arknights.json');
  const gfl = readPool('griffin.json');
  const fmt = (rows) => rows.map((r) => `  ${JSON.stringify(r)},`).join('\n');
  return [
    '// 由 standalone-frontend/tools/build-cg-roster.mjs 自动生成，请勿手改。',
    '// 格式：[id, name] 或 [id, name, alias]',
    'export const WSG_ROSTER = Object.freeze([',
    fmt(wsg),
    ']);',
    '',
    'export const ARK_ROSTER = Object.freeze([',
    fmt(ark),
    ']);',
    '',
    'export const GFL_ROSTER = Object.freeze([',
    fmt(gfl),
    ']);',
    '',
  ].join('\n');
}

if (import.meta.main) {
  const src = buildCgRosterSource();
  writeFileSync(outFile, src, 'utf8');
  const lines = src.split('\n').length;
  console.log(`已生成 ${outFile}（${Buffer.byteLength(src, 'utf8')} 字节，${lines} 行）`);
}
