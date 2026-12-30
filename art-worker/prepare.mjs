// Build only from the same catalog used to create the deployed ZIP_STORED packs.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const raw = gunzipSync(readFileSync(process.argv[2])).toString();
const { bootstrap, characters, gallery, paths, packs } = JSON.parse(raw);
function checkFields(list, fields) {
  const allowed = new Set(fields.split(' '));
  for (const rec of list) for (const key of Object.keys(rec)) {
    if (!allowed.has(key)) throw Error('未经审查的字段：' + key);
  }
}
const chars = Object.values(characters);
checkFields([bootstrap], 'available pythonReady mods counts lookupById lookupByName siteCgs regionCgs eventCgs');
checkFields(bootstrap.mods, 'id key label exists');
checkFields([...Object.values(bootstrap.lookupById), ...Object.values(bootstrap.lookupByName)], 'id p n m f sc oc lc');
checkFields(chars, 'id pool name nation hull quote defaultMod defaultPath skinCount hasBreak oathCount letterCount skins oathCgs letterCgs');
checkFields(chars.flatMap(c => c.skins), 'code label mod normal damaged');
checkFields(chars.flatMap(c => [...c.oathCgs, ...c.letterCgs]), 'mod path label');
checkFields(Object.values(gallery).flat(), 'id mod path title category charId');
for (const group of [bootstrap.siteCgs,bootstrap.regionCgs,bootstrap.eventCgs]) {
  checkFields(Object.values(group), 'mod path title url');
  for (const cg of Object.values(group)) delete cg.url;
}
delete bootstrap.pythonReady;
if (/[a-z]:[\\/]|file:|\/Users\/|\/home\/|(?:api[_-]?key|token|password)"\s*:/i.test(raw)) throw Error('索引包含本机路径或私有配置');
if (!packs.every(p => /^pack-\d{4}\.zip$/.test(p))) throw Error('非法分卷名');
for (const [path, variants] of Object.entries(paths)) {
  if (!/^\d+\/gfx\/.+\.(dds|png)$/.test(path) || path.includes('..')) throw Error('非法图片路径：'+path);
  for (const [i, offset, length] of Object.values(variants)) {
    if (![i, offset, length].every(Number.isSafeInteger) || !packs[i] || offset < 0 || length < 12 || length > 1024*1024) throw Error('无效分卷定位：'+path);
  }
}
const out = new URL('./.cache/', import.meta.url);
mkdirSync(out, { recursive:true });
writeFileSync(new URL('catalog.txt',out), JSON.stringify({bootstrap,characters,gallery,paths,packs}));
console.log(`已检查 ${chars.length} 位角色，${Object.keys(paths).length} 张图片，${packs.length} 个分卷`);
