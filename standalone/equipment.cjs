'use strict';
const { need, strategy } = require('./rules.cjs');

const SIX_STATS = strategy.SIX_STATS || ['外交', '军事', '管理', '谋略', '学识', '勇武'];

const SLOTS = [
  { id: 'weapon', label: '武器', group: 'gear', category: 'weapon', emptyHint: '佩刀、长剑、弓弩等随身兵刃' },
  { id: 'armor', label: '甲胄', group: 'gear', category: 'armor', emptyHint: '札甲、战袍、披风或礼服' },
  { id: 'crown', label: '冠冕', group: 'gear', category: 'crown', emptyHint: '冠冕、头盔、发簪或首饰' },
  { id: 'regalia', label: '印信', group: 'gear', category: 'regalia', emptyHint: '令牌、官印、鱼符或权杖' },
  { id: 'trinket1', label: '饰品一', group: 'trinket', category: 'trinket', emptyHint: '罗盘、图册、佩玉或随身器物' },
  { id: 'trinket2', label: '饰品二', group: 'trinket', category: 'trinket', emptyHint: '账册、护符、印匣或随身珍玩' },
  { id: 'trinket3', label: '饰品三', group: 'trinket', category: 'trinket', emptyHint: '典籍、墨宝、香囊或随身器物' },
  { id: 'trinket4', label: '饰品四', group: 'trinket', category: 'trinket', emptyHint: '徽章、怀表、舆图或随身珍玩' },
];

const SLOT_BY_ID = new Map(SLOTS.map((s) => [s.id, s]));

// 开局与名器静态配置：张长春开局自带百辟刀，仅加勇武/军事，不改变学识(11)与管理(14)基线。
const PRESET_ITEMS = {
  百辟刀: {
    category: 'weapon',
    rarity: 'masterwork',
    bonuses: { 勇武: 2, 军事: 1 },
    note: '叔父张议潮所赠唐刀，临阵督战与近身搏杀俱增锋芒。',
  },
  圣火令: {
    category: 'regalia',
    rarity: 'masterwork',
    bonuses: { 勇武: 2, 谋略: 1 },
    note: '抵抗之弧信物，兼顾近战奇招与暗线统御。',
  },
  战狼号: {
    equippable: false,
    note: '大型拆解攻城器械部件，非随身装备。',
  },
  河西客卿铜鱼符: {
    category: 'regalia',
    rarity: 'fine',
    bonuses: { 外交: 1, 管理: 1 },
    note: '瓜州军府客卿印信，核验驿路与通商税册颇具分量。',
  },
  商号验契铜印: {
    category: 'regalia',
    rarity: 'fine',
    bonuses: { 管理: 1, 外交: 1 },
    note: '丝路行商铜印，议价核账与交涉周旋俱得便利。',
  },
  旧黄铜指南针: {
    category: 'trinket',
    rarity: 'common',
    bonuses: { 军事: 1 },
    note: '便携黄铜罗盘，长途行军辨向颇为顺手。',
  },
  旅队账册与路引: {
    category: 'trinket',
    rarity: 'common',
    bonuses: { 管理: 1 },
    note: '夹带旧过所与账簿，便于核账筹算。',
  },
  旧大陆行旅路图: {
    category: 'trinket',
    rarity: 'fine',
    bonuses: { 学识: 1, 谋略: 1 },
    note: '羊皮驿道与风信图册，博闻广识且利于预判路势。',
  },
  旧行囊与水囊: {
    category: 'trinket',
    rarity: 'common',
    bonuses: { 勇武: 1 },
    note: '结实耐用的牛皮行囊与水囊，跋涉风霜更添韧性。',
  },
  干粮与盐袋: { equippable: false, note: '行旅消耗品，不可佩戴。' },
  行军干粮包: { equippable: false, note: '行旅消耗品，不可佩戴。' },
  行商备用药匣: { equippable: false, note: '行旅医药消耗品，不可佩戴。' },
  抽卡平替资材包: { equippable: false, note: '召唤耗材包，不可佩戴。' },
};

const CONSUMABLE_RE = /干粮|盐袋|药匣|药包|资材包|口粮|粮草|酒水|茶饼|茶砖|火药|硝石|原料|货箱|物资包|消耗品/;
const WEAPON_RE = /刀|剑|枪|矛|戟|弓|弩|斧|锤|鞭|匕|刃|铳|火枪|太刀|横刀|长兵|短兵|兵刃/;
const ARMOR_RE = /甲|铠|胄|盾|披风|斗篷|战袍|戎服|大氅|礼服|重衣|朝服|护肩|护腕|战靴|制服/;
const CROWN_RE = /冠|冕|头饰|发簪|发冠|兜鍪|头盔|毡帽|金钗|步摇|礼帽|王冠/;
const REGALIA_RE = /印|符|令|玺|杖|笏|节|幡|旗|虎符|腰牌|令牌|权杖|玉圭|铭牌/;

function cleanStr(v) {
  return v === null || v === undefined ? '' : String(v).trim();
}

function emptyBonuses() {
  return Object.fromEntries(SIX_STATS.map((k) => [k, 0]));
}

function formatBonusesText(bonuses) {
  if (!bonuses || typeof bonuses !== 'object') return '';
  return SIX_STATS.filter((k) => Number(bonuses[k]) > 0)
    .map((k) => `${k} +${Number(bonuses[k])}`)
    .join(' · ');
}

function classifyItem(row) {
  const name = cleanStr(row?.物品名称);
  const desc = cleanStr(row?.描述);
  const state = cleanStr(row?.状态);
  const qty = Number(row?.数量 ?? 0);
  if (!name || qty <= 0) {
    return { name, equippable: false, category: null, rarity: 'common', bonuses: {}, note: '数量不足，无法穿戴。' };
  }
  if (Object.hasOwn(PRESET_ITEMS, name)) {
    const spec = PRESET_ITEMS[name];
    if (spec.equippable === false) {
      return { name, equippable: false, category: null, rarity: 'common', bonuses: {}, note: spec.note || '不可穿戴。' };
    }
    return {
      name,
      equippable: true,
      category: spec.category,
      rarity: spec.rarity || 'common',
      bonuses: { ...spec.bonuses },
      note: spec.note || desc,
    };
  }
  const text = `${name} ${desc}`;
  const forceEquip = /^已装备/.test(state);
  if (!forceEquip && CONSUMABLE_RE.test(name)) {
    return { name, equippable: false, category: null, rarity: 'common', bonuses: {}, note: '消耗品或资材，不可佩戴。' };
  }
  if (WEAPON_RE.test(name)) {
    return { name, equippable: true, category: 'weapon', rarity: 'fine', bonuses: { 勇武: 1, 军事: 1 }, note: desc || '随身兵刃，提升临阵勇武与统军战意。' };
  }
  if (ARMOR_RE.test(name)) {
    const courtDress = /礼服|重衣|朝服|长袍|大氅|制服/.test(name);
    return {
      name,
      equippable: true,
      category: 'armor',
      rarity: 'fine',
      bonuses: courtDress ? { 外交: 1, 管理: 1 } : { 勇武: 2 },
      note: desc || (courtDress ? '仪容服饰，提升朝堂威仪。' : '护身甲胄，增强临阵存护。'),
    };
  }
  if (CROWN_RE.test(name)) {
    return { name, equippable: true, category: 'crown', rarity: 'fine', bonuses: { 外交: 1, 学识: 1 }, note: desc || '冠冕首饰，彰显身份气度。' };
  }
  if (REGALIA_RE.test(name)) {
    return { name, equippable: true, category: 'regalia', rarity: 'fine', bonuses: { 外交: 1, 管理: 1 }, note: desc || '凭证印信，便于号令交涉。' };
  }
  let bonuses = { 外交: 1 };
  if (/图|册|书|卷|经|录|笔|砚|诗|典|学|仪/.test(text)) bonuses = { 学识: 1 };
  else if (/账|契|商|算|秤|戥|市|库/.test(text)) bonuses = { 管理: 1 };
  else if (/密|谍|暗|毒|镜|钥|潜|影/.test(text)) bonuses = { 谋略: 1 };
  else if (/军|旗|号|哨|马|骑|罗盘|指南针|望远/.test(text)) bonuses = { 军事: 1 };
  else if (/护符|骨|牙|筋|石|铁/.test(text)) bonuses = { 勇武: 1 };
  return {
    name,
    equippable: true,
    category: 'trinket',
    rarity: /御赐|传世|秘宝|圣|金|玉/.test(name) ? 'fine' : 'common',
    bonuses,
    note: desc || '可佩戴于饰品栏的随身器物。',
  };
}

function allowedSlotsForCategory(category) {
  if (!category) return [];
  if (category === 'trinket') return ['trinket1', 'trinket2', 'trinket3', 'trinket4'];
  return SLOT_BY_ID.has(category) ? [category] : [];
}

function resolveEquippedMap(tables, meta) {
  const items = Array.isArray(tables?.items) ? tables.items : [];
  const byName = new Map();
  for (const it of items) {
    const name = cleanStr(it?.物品名称);
    if (name && Number(it?.数量 ?? 0) > 0) byName.set(name, it);
  }
  const map = Object.fromEntries(SLOTS.map((s) => [s.id, null]));
  const used = new Set();

  if (meta && meta.equipment && typeof meta.equipment === 'object') {
    for (const slot of SLOTS) {
      const raw = cleanStr(meta.equipment[slot.id]);
      if (!raw || used.has(raw) || !byName.has(raw)) continue;
      const spec = classifyItem(byName.get(raw));
      if (!spec.equippable || !allowedSlotsForCategory(spec.category).includes(slot.id)) continue;
      map[slot.id] = raw;
      used.add(raw);
    }
    return map;
  }

  // 旧档或刚开局尚未保存 meta.equipment 时，按物品状态「随身装备 / 已装备」自动落位。
  for (const it of items) {
    const name = cleanStr(it?.物品名称);
    if (!name || used.has(name) || !byName.has(name)) continue;
    const st = cleanStr(it?.状态);
    if (!/^(?:随身装备|已装备)/.test(st)) continue;
    const spec = classifyItem(it);
    if (!spec.equippable) continue;
    const candidates = allowedSlotsForCategory(spec.category);
    const free = candidates.find((id) => !map[id]);
    if (free) {
      map[free] = name;
      used.add(name);
    }
  }
  return map;
}

function resolveEquipment(tables, meta) {
  const items = Array.isArray(tables?.items) ? tables.items : [];
  const byName = new Map(items.map((it) => [cleanStr(it?.物品名称), it]));
  const equippedMap = resolveEquippedMap(tables, meta);
  const bonuses = emptyBonuses();
  const equippedByName = new Map();

  const slots = SLOTS.map((slot) => {
    const itemName = equippedMap[slot.id] || null;
    const row = itemName ? byName.get(itemName) || null : null;
    const spec = row ? classifyItem(row) : null;
    if (itemName && spec && spec.equippable) {
      equippedByName.set(itemName, slot.id);
      for (const stat of SIX_STATS) {
        bonuses[stat] += Number(spec.bonuses[stat] || 0);
      }
    }
    return {
      id: slot.id,
      label: slot.label,
      group: slot.group,
      category: slot.category,
      emptyHint: slot.emptyHint,
      itemName,
      rowId: row ? Number(row.row_id) : null,
      rarity: spec?.rarity || null,
      bonuses: spec ? { ...spec.bonuses } : {},
      bonusText: spec ? formatBonusesText(spec.bonuses) : '',
      desc: row ? cleanStr(row.描述) : '',
      note: spec?.note || '',
    };
  });

  const inventory = items.map((row) => {
    const name = cleanStr(row?.物品名称);
    const spec = classifyItem(row);
    const equippedSlot = equippedByName.get(name) || null;
    const allowed = allowedSlotsForCategory(spec.category);
    const preferredSlot = equippedSlot || allowed.find((id) => !equippedMap[id]) || allowed[0] || null;
    return {
      rowId: Number(row.row_id),
      name,
      qty: Number(row.数量 ?? 0),
      state: cleanStr(row.状态),
      desc: cleanStr(row.描述),
      equippable: spec.equippable,
      category: spec.category,
      rarity: spec.rarity,
      bonuses: { ...spec.bonuses },
      bonusText: formatBonusesText(spec.bonuses),
      note: spec.note,
      equippedSlot,
      equippedSlotLabel: equippedSlot ? SLOT_BY_ID.get(equippedSlot)?.label || '' : '',
      allowedSlots: allowed,
      preferredSlot,
    };
  });

  const equippedCount = slots.filter((s) => Boolean(s.itemName)).length;
  return {
    slots,
    equippedMap,
    bonuses,
    bonusSummary: formatBonusesText(bonuses),
    equippedCount,
    inventory,
  };
}

function computeBonuses(tables, meta) {
  return resolveEquipment(tables, meta).bonuses;
}

function isEquipped(tables, meta, itemName) {
  const name = cleanStr(itemName);
  if (!name) return false;
  const map = resolveEquippedMap(tables, meta);
  return Object.values(map).includes(name);
}

function summaryForContext(tables, meta) {
  const view = resolveEquipment(tables, meta);
  const worn = view.slots
    .filter((s) => s.itemName)
    .map((s) => ({
      slot: s.label,
      name: s.itemName,
      bonuses: s.bonusText || '无数值加成',
    }));
  if (!worn.length) return null;
  return {
    worn,
    totalBonuses: view.bonusSummary || '无',
  };
}

function syncItemStates(tables, prevMap, nextMap) {
  const prevSet = new Set(Object.values(prevMap).filter(Boolean));
  const nextSlotByName = new Map();
  for (const slot of SLOTS) {
    if (nextMap[slot.id]) nextSlotByName.set(nextMap[slot.id], slot);
  }
  for (const row of tables.items || []) {
    const name = cleanStr(row?.物品名称);
    const wornSlot = nextSlotByName.get(name);
    if (wornSlot) {
      row.状态 = `已装备·${wornSlot.label}`;
    } else if (prevSet.has(name) || /^已装备|^随身装备/.test(cleanStr(row?.状态))) {
      row.状态 = '在手';
    }
  }
}

function executeEquip(tables, meta, a) {
  const mode = cleanStr(a?.mode || (a?.unequip ? 'unequip' : 'equip'));
  need(['equip', 'unequip'].includes(mode), '无效的装备操作');
  const prevMap = resolveEquippedMap(tables, meta);
  const nextMap = { ...prevMap };

  if (mode === 'unequip') {
    let slotId = cleanStr(a?.slotId);
    if (!slotId && a?.rowId != null) {
      const row = (tables.items || []).find((r) => Number(r.row_id) === Number(a.rowId));
      need(row, '未找到对应行囊物品');
      slotId = Object.keys(nextMap).find((k) => nextMap[k] === cleanStr(row.物品名称)) || '';
    } else if (!slotId && a?.itemName) {
      const targetName = cleanStr(a.itemName);
      slotId = Object.keys(nextMap).find((k) => nextMap[k] === targetName) || '';
    }
    const slot = SLOT_BY_ID.get(slotId);
    need(slot, '请指定要卸下的装备槽位');
    const removed = nextMap[slot.id];
    need(removed, `${slot.label}当前为空`);
    nextMap[slot.id] = null;
    meta.equipment = nextMap;
    syncItemStates(tables, prevMap, nextMap);
    const after = resolveEquipment(tables, meta);
    return {
      mode: 'unequip',
      slotId: slot.id,
      slotLabel: slot.label,
      itemName: removed,
      bonuses: after.bonuses,
      message: `已从「${slot.label}」卸下【${removed}】${after.bonusSummary ? `（当前装备总加成：${after.bonusSummary}）` : '（当前无穿戴加成）'}。`,
    };
  }

  const items = tables.items || [];
  let row = null;
  if (a?.rowId != null) row = items.find((r) => Number(r.row_id) === Number(a.rowId));
  else if (a?.itemName) row = items.find((r) => cleanStr(r.物品名称) === cleanStr(a.itemName));
  need(row, '行囊中未找到该物品');
  const itemName = cleanStr(row.物品名称);
  const spec = classifyItem(row);
  need(spec.equippable, `【${itemName}】${spec.note || '不可穿戴'}`);
  const allowed = allowedSlotsForCategory(spec.category);
  need(allowed.length > 0, `【${itemName}】暂无匹配的装备栏位`);

  let targetSlotId = cleanStr(a?.slotId);
  if (targetSlotId) {
    need(allowed.includes(targetSlotId), `【${itemName}】不可穿戴在「${SLOT_BY_ID.get(targetSlotId)?.label || targetSlotId}」`);
  } else {
    targetSlotId = allowed.find((id) => !nextMap[id]) || allowed[0];
  }

  const alreadyIn = Object.keys(nextMap).find((k) => nextMap[k] === itemName) || '';
  if (alreadyIn === targetSlotId) {
    need(false, `【${itemName}】已穿戴在「${SLOT_BY_ID.get(targetSlotId).label}」`);
  }
  if (alreadyIn) nextMap[alreadyIn] = null;
  const replaced = nextMap[targetSlotId];
  nextMap[targetSlotId] = itemName;
  meta.equipment = nextMap;
  syncItemStates(tables, prevMap, nextMap);

  const slot = SLOT_BY_ID.get(targetSlotId);
  const after = resolveEquipment(tables, meta);
  const itemBonusText = formatBonusesText(spec.bonuses);
  const replaceNote = replaced ? `，替换下原装备【${replaced}】` : '';
  return {
    mode: 'equip',
    slotId: slot.id,
    slotLabel: slot.label,
    itemName,
    replaced: replaced || null,
    itemBonuses: spec.bonuses,
    bonuses: after.bonuses,
    message: `已在「${slot.label}」穿戴【${itemName}】${itemBonusText ? `（${itemBonusText}）` : ''}${replaceNote}。`,
  };
}

module.exports = {
  SLOTS,
  PRESET_ITEMS,
  classifyItem,
  resolveEquipment,
  computeBonuses,
  isEquipped,
  summaryForContext,
  executeEquip,
  formatBonusesText,
};
