'use strict';
const { catalog, locations, locationRow, need, put, strategy } = require('./rules.cjs');
const { cities, roads, details } = require('./content/roads.json');
const { computeRoute } = require('./content/route.mjs').roadGraph(cities, roads, details);
const mail = require('./mail.cjs');

const DAY = 86400000;
const SIX_STATS = strategy.SIX_STATS || ['外交', '军事', '管理', '谋略', '学识', '勇武'];

const FEAST_TIERS = [
  { id: 'simple', label: '朴素家宴', cost: 20, duration: 3, stressRelief: 14, favorGain: 5, desc: '备齐本地酒馔与炭火，邀亲近诸将与同僚短聚三日，畅叙近况。' },
  { id: 'elegant', label: '雅集清宴', cost: 45, duration: 4, stressRelief: 22, favorGain: 9, desc: '设丝竹雅席四日，广邀麾下与相识舰娘共饮清谈，兼议风物军政。' },
  { id: 'grand', label: '盛筵大宴', cost: 80, duration: 5, stressRelief: 32, favorGain: 14, desc: '张灯结彩开席五日，盛情款待远近宾客，名望、情谊与席间风采尽显。' },
];

const STUDY_ACADEMIES = [
  {
    id: 'guazhou_naval',
    name: '瓜州海军学校',
    siteCode: 's_jinchang',
    siteName: '瓜州',
    days: 5,
    cost: 30,
    recommended: ['军事', '管理', '学识'],
    flavor: '沙洲渠岸旁的港区学舍，晨间演算海图弹道，傍晚同诸舰娘在市集喝胡辣汤论边防。',
  },
  {
    id: 'changan_guozijian',
    name: '长安国子监',
    siteCode: 's_changan',
    siteName: '长安',
    days: 6,
    cost: 45,
    recommended: ['学识', '外交', '管理'],
    flavor: '朱雀大街与东西两市之间，白日听大儒讲经论策，暮色里逛书肆曲江，体会盛唐余韵。',
  },
  {
    id: 'venezia_arsenal',
    name: '威尼斯海事学院',
    siteCode: 's_venezia',
    siteName: '威尼斯',
    days: 6,
    cost: 55,
    recommended: ['管理', '军事', '外交'],
    flavor: '潟湖船坞与商栈账房交错，既学造舰算账与航道法度，也能泛舟贡多拉看海港百态。',
  },
  {
    id: 'constantinople_pandidakterion',
    name: '君士坦丁堡帝国大学',
    siteCode: 's_constantinople',
    siteName: '君士坦丁堡',
    days: 7,
    cost: 60,
    recommended: ['外交', '谋略', '学识'],
    flavor: '金角湾畔的千年学府，藏书浩繁、各邦使节云集，极适合研习纵横捭阖与帝国典制。',
  },
  {
    id: 'baghdad_wisdom',
    name: '巴格达智慧宫',
    siteCode: 's_baghdad',
    siteName: '巴格达',
    days: 7,
    cost: 60,
    recommended: ['学识', '谋略', '管理'],
    flavor: '底格里斯河岸的译经与天文殿堂，与各方学者彻夜辩论星历算学，茶馆里听尽丝路奇闻。',
  },
  {
    id: 'kyo_daigakuryo',
    name: '平安京大学寮',
    siteCode: 's_kyo',
    siteName: '平安京',
    days: 6,
    cost: 50,
    recommended: ['外交', '学识', '勇武'],
    flavor: '鸭川水畔的典雅学寮，课余可在朱雀门外赏花赋诗、切磋剑道，体味东瀛风土人情。',
  },
];

const TIER_BY_ID = new Map(FEAST_TIERS.map((t) => [t.id, t]));
const ACADEMY_BY_ID = new Map(STUDY_ACADEMIES.map((a) => [a.id, a]));

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

function parseDateMs(raw) {
  const s = String(raw || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return 0;
  return Date.parse(s + 'T00:00:00Z') || 0;
}

function addDaysIso(dateStr, days) {
  const ms = parseDateMs(dateStr);
  if (!ms) return String(dateStr || '').slice(0, 10);
  return new Date(ms + days * DAY).toISOString().slice(0, 10);
}

function diffDays(fromDate, toDate) {
  const a = parseDateMs(fromDate);
  const b = parseDateMs(toDate);
  if (!a || !b) return 0;
  return Math.round((b - a) / DAY);
}

function safeRoute(fromCode, toCode) {
  if (!fromCode || !toCode || fromCode === toCode) {
    return { km: 0, days: 0, stops: [locations.get(toCode)?.name || ''] };
  }
  try {
    const path = computeRoute(fromCode, toCode, []);
    if (path) {
      return {
        km: path.totalKm,
        days: Math.max(1, Math.ceil(path.totalDays)),
        stops: path.stops,
      };
    }
  } catch {
    // fall through to coordinate distance estimate
  }
  const a = locations.get(fromCode)?.xy;
  const b = locations.get(toCode)?.xy;
  if (a && b) {
    const dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const km = Math.max(80, Math.round(dist * 6));
    return { km, days: Math.max(2, Math.ceil(km / 140)), stops: [] };
  }
  return { km: 400, days: 4, stops: [] };
}

function findSiteCodeByName(tables, name) {
  const s = String(name || '').trim();
  if (!s) return '';
  const row = (tables.strongholds || []).find((x) => x.据点名称 === s || s.startsWith(x.据点名称));
  if (row) return row.据点编号;
  const cat = catalog.sites.find((x) => x.name === s || s.startsWith(x.name));
  return cat ? cat.code : '';
}

function listFeastInvitees(tables, meta) {
  const heroName = tables.protagonist?.[0]?.姓名 || '';
  const hostCode = meta.siteCode || 's_jinchang';
  const seen = new Set([heroName]);
  const out = [];

  // 1. 重要角色表中的人物（优先在场与同城，异地封臣/随员按路程计算）
  for (const c of tables.characters || []) {
    if (!c.姓名 || seen.has(c.姓名)) continue;
    seen.add(c.姓名);
    const present = c.在场状态 === '在场';
    const vassal = (meta.vassals || []).find((v) => v.holder === c.姓名);
    const fromCode = present ? hostCode : vassal?.code || findSiteCodeByName(tables, c.所在地点) || hostCode;
    const r = present ? { km: 0, days: 0 } : safeRoute(fromCode, hostCode);
    const fromName = present ? locationRow(tables, hostCode)?.据点名称 || '当地' : locationRow(tables, fromCode)?.据点名称 || c.所在地点 || '外地';
    out.push({
      id: 'char:' + c.姓名,
      name: c.姓名,
      source: present ? '在场同僚' : vassal ? '封臣' : '旅团成员',
      fromCode,
      fromName,
      km: r.km,
      travelDays: r.days,
      present,
    });
  }

  // 2. 已相识的远方舰娘领主（书信初始相识、已通信或关系网提及）
  const knownNames = new Set(mail.getInitialKnownLordNames({ tables, ...meta }, heroName));
  for (const n of tables.network || []) {
    for (const part of String(n.关联角色 || '').split(/[;；、,，]/)) {
      const clean = part.trim();
      if (clean) knownNames.add(clean);
    }
  }
  for (const [code, lord] of Object.entries(catalog.lords || {})) {
    if (seen.has(lord.name) || !knownNames.has(lord.name)) continue;
    seen.add(lord.name);
    const r = safeRoute(code, hostCode);
    out.push({
      id: 'lord:' + lord.name,
      name: lord.name,
      source: `远方舰娘领主 · ${locationRow(tables, code)?.据点名称 || lord.title}`,
      fromCode: code,
      fromName: locationRow(tables, code)?.据点名称 || '',
      km: r.km,
      travelDays: r.days,
      present: false,
    });
  }
  return out;
}

function syncAfterAdvance(tables, meta) {
  const act = meta?.activity;
  if (!act || act.status === 'finished') return null;
  const curDate = String(tables.global?.[0]?.当前时间 || '0867-01-01').slice(0, 10);

  if (act.kind === 'feast') {
    let allArrived = true;
    for (const g of act.guests || []) {
      if (g.arrived) continue;
      if (curDate >= g.arrivalDate) {
        g.arrived = true;
        g.daysLeft = 0;
        act.log.push(`${curDate}：${g.name}自${g.fromName}风尘仆仆抵达${act.hostSiteName}赴宴。`);
      } else {
        g.daysLeft = Math.max(1, diffDays(curDate, g.arrivalDate));
        allArrived = false;
      }
    }
    if (act.phase === 'waiting' && allArrived) {
      act.phase = 'active';
      act.startedDate = curDate;
      act.endDate = addDaysIso(curDate, act.durationDays);
      act.log.push(`${curDate}：受邀宾客齐至，${act.title}正式开席（共 ${act.durationDays} 日，至 ${act.endDate}）。`);
    } else if (act.phase === 'active') {
      act.daysElapsed = Math.max(0, diffDays(act.startedDate, curDate));
    }
    act.log = act.log.slice(-12);
    return act;
  }

  if (act.kind === 'study') {
    if (act.phase === 'traveling' && curDate >= act.arrivalDate) {
      act.phase = 'active';
      act.startedDate = curDate;
      act.endDate = addDaysIso(curDate, act.durationDays);
      act.log.push(`${curDate}：抵达${act.academyName}（${act.siteName}），开始为期 ${act.durationDays} 日的港区研学。`);
    } else if (act.phase === 'active') {
      act.daysElapsed = Math.max(0, diffDays(act.startedDate, curDate));
    }
    act.log = act.log.slice(-12);
    return act;
  }

  return act;
}

function heroStatRow(tables) {
  const heroName = tables.protagonist?.[0]?.姓名 || '';
  const row = (tables.stats || []).find((r) => r.角色姓名 === heroName);
  need(row, '主角账目缺失');
  return { heroName, row };
}

function boostGuestBond(tables, guestName, favorDelta, trustDelta) {
  const st = (tables.stats || []).find((r) => r.角色姓名 === guestName);
  if (!st) return false;
  st.好感度 = clamp((Number(st.好感度) || 0) + favorDelta, 0, 100);
  st.信任度 = clamp((Number(st.信任度) || 0) + trustDelta, 0, 100);
  return true;
}

function finishActivity(tables, meta, curDate) {
  const act = meta.activity;
  need(act, '当前没有进行中的活动');
  const { heroName, row: statRow } = heroStatRow(tables);
  meta.activityHistory = meta.activityHistory || [];

  if (act.kind === 'feast') {
    const tier = TIER_BY_ID.get(act.tierId) || FEAST_TIERS[0];
    const stressBefore = Number(statRow.压力) || 0;
    const relief = Math.max(6, Math.round(tier.stressRelief * (act.phase === 'active' ? 1 : 0.4)));
    statRow.压力 = clamp(stressBefore - relief, 0, 100);
    const arrivedGuests = (act.guests || []).filter((g) => g.arrived);
    for (const g of arrivedGuests) {
      boostGuestBond(tables, g.name, tier.favorGain, Math.ceil(tier.favorGain * 0.7));
    }
    const summary = `${curDate} 结宴「${act.title}」（${act.hostSiteName}）：到场 ${arrivedGuests.length} 位宾客，压力 -${stressBefore - statRow.压力}，宾客好感 +${tier.favorGain}。`;
    meta.activityHistory.unshift({ date: curDate, kind: 'feast', title: act.title, summary });
    meta.activityHistory = meta.activityHistory.slice(0, 12);
    delete meta.activity;
    tables.global[0].全局状态 = `${act.hostSiteName} · 宴散归常`;
    return { kind: 'feast', finished: true, stressRelief: stressBefore - statRow.压力, guestCount: arrivedGuests.length, message: summary };
  }

  if (act.kind === 'study') {
    const statName = act.focusStat;
    const skillIdx = (tables.skills || []).findIndex((s) => s.角色姓名 === heroName && s.技能 === statName);
    let prevVal = 10;
    let nextVal = 11;
    if (skillIdx >= 0) {
      prevVal = Number(tables.skills[skillIdx].数值) || 10;
      nextVal = Math.min(30, prevVal + 1);
      put(tables, '才艺技能表', skillIdx + 1, { 数值: nextVal });
    }
    const stressBefore = Number(statRow.压力) || 0;
    statRow.压力 = clamp(stressBefore - 8, 0, 100);
    if (act.companion) boostGuestBond(tables, act.companion, 6, 5);
    const gainText = nextVal > prevVal ? `${statName} ${prevVal} → ${nextVal}` : `${statName}已达上限 30`;
    const summary = `${curDate} 完成「${act.academyName}」港区研学：${gainText}，压力 -${stressBefore - statRow.压力}${act.companion ? `，同窗${act.companion}好感 +6` : ''}。`;
    meta.activityHistory.unshift({ date: curDate, kind: 'study', title: act.academyName, summary });
    meta.activityHistory = meta.activityHistory.slice(0, 12);
    delete meta.activity;
    tables.global[0].全局状态 = `${locationRow(tables, meta.siteCode)?.据点名称 || act.siteName} · 研学归来`;
    return { kind: 'study', finished: true, focusStat: statName, prevVal, nextVal, message: summary };
  }

  delete meta.activity;
  return { finished: true, message: '活动已结束。' };
}

function advanceDaysChunked(tables, meta, totalDays, read, advanceFn) {
  let left = Math.max(0, Math.round(totalDays));
  const receipts = [];
  while (left > 0) {
    const step = Math.min(31, left);
    receipts.push(advanceFn(tables, meta, step, read));
    left -= step;
  }
  return receipts;
}

function collectCompletedProjects(receipts) {
  return (receipts || []).flatMap((r) => (Array.isArray(r?.completedProjects) ? r.completedProjects : []));
}

function formatCompletedProjectsNote(list) {
  return list.length ? `；自动完工：${list.map((p) => p.label).join('、')}` : '';
}

function executeActivity(tables, meta, a, { read, advanceFn }) {
  need(!meta.battle, '战斗期间不可举办或推进活动');
  need(!meta.campaign, '出征期间请先收兵再举办活动');
  const mode = String(a.mode || '').trim();
  const curDate = String(tables.global?.[0]?.当前时间 || '0867-01-01').slice(0, 10);

  if (mode === 'start_feast') {
    need(!meta.activity, '当前已有进行中的活动，请先结束或取消');
    const tier = TIER_BY_ID.get(a.tierId || 'elegant');
    need(tier, '未知的宴会规格');
    const { row: statRow } = heroStatRow(tables);
    const money = Number(statRow.金钱) || 0;
    need(money >= tier.cost, `金币不足，举办${tier.label}需 ${tier.cost} 金（当前 ${money} 金）`);

    const invitees = listFeastInvitees(tables, meta);
    const requested = Array.isArray(a.guests) && a.guests.length ? a.guests : invitees.slice(0, 3).map((g) => g.name);
    const guestEntries = [];
    for (const name of requested) {
      const info = invitees.find((g) => g.name === name);
      if (!info) continue;
      const arrivalDate = info.travelDays > 0 ? addDaysIso(curDate, info.travelDays) : curDate;
      guestEntries.push({
        name: info.name,
        source: info.source,
        fromCode: info.fromCode,
        fromName: info.fromName,
        km: info.km,
        travelDays: info.travelDays,
        daysLeft: info.travelDays,
        arrivalDate,
        arrived: info.travelDays === 0,
      });
    }
    need(guestEntries.length > 0, '请至少邀请 1 位宾客');

    statRow.金钱 = money - tier.cost;
    const hostSite = locationRow(tables, meta.siteCode);
    const maxTravel = guestEntries.reduce((m, g) => Math.max(m, g.travelDays), 0);
    const phase = maxTravel > 0 ? 'waiting' : 'active';
    const startedDate = phase === 'active' ? curDate : addDaysIso(curDate, maxTravel);
    const endDate = addDaysIso(startedDate, tier.duration);
    const title = `${hostSite.据点名称} · ${tier.label}`;
    meta.activity = {
      kind: 'feast',
      tierId: tier.id,
      tierLabel: tier.label,
      title,
      hostSiteCode: meta.siteCode,
      hostSiteName: hostSite.据点名称,
      phase,
      createdDate: curDate,
      startedDate,
      endDate,
      durationDays: tier.duration,
      daysElapsed: 0,
      maxTravelDays: maxTravel,
      guests: guestEntries,
      interactions: 0,
      log: [
        phase === 'waiting'
          ? `${curDate}：发出${tier.label}请柬（-${tier.cost} 金），共邀 ${guestEntries.length} 位宾客，最远在途需 ${maxTravel} 日。`
          : `${curDate}：${title}开席（-${tier.cost} 金），受邀 ${guestEntries.length} 位宾客齐聚，预计持续 ${tier.duration} 日。`,
      ],
    };
    tables.global[0].全局状态 = phase === 'waiting' ? `${hostSite.据点名称} · 设宴候客` : `${hostSite.据点名称} · ${tier.label}进行中`;
    if (tables.camp?.[0]) tables.camp[0].收支凭据 = `${curDate} ${title} -${tier.cost} 金`;
    return {
      activity: meta.activity,
      cost: tier.cost,
      nextMoney: statRow.金钱,
      message: meta.activity.log[0],
    };
  }

  if (mode === 'wait_guests') {
    const act = meta.activity;
    need(act && act.kind === 'feast' && act.phase === 'waiting', '当前不在宴会候客期');
    const daysToWait = Math.max(1, ...act.guests.filter((g) => !g.arrived).map((g) => g.daysLeft || 1));
    const completedProjects = collectCompletedProjects(advanceDaysChunked(tables, meta, daysToWait, read, advanceFn));
    syncAfterAdvance(tables, meta);
    tables.global[0].全局状态 = `${act.hostSiteName} · ${act.tierLabel}开席`;
    return {
      days: daysToWait,
      activity: meta.activity,
      ...(completedProjects.length ? { completedProjects } : {}),
      message: `静候 ${daysToWait} 日，远道受邀的舰娘宾客悉数抵达${act.hostSiteName}，${act.title}正式开席！${formatCompletedProjectsNote(completedProjects)}`,
    };
  }

  if (mode === 'start_study') {
    need(!meta.activity, '当前已有进行中的活动，请先结束或取消');
    const academy = ACADEMY_BY_ID.get(a.academyId || 'guazhou_naval');
    need(academy, '未知的港区研学地点');
    const focusStat = SIX_STATS.includes(a.focusStat) ? a.focusStat : academy.recommended[0];
    const { row: statRow } = heroStatRow(tables);
    const money = Number(statRow.金钱) || 0;
    need(money >= academy.cost, `金币不足，前往${academy.name}研学需束脩与旅资 ${academy.cost} 金（当前 ${money} 金）`);

    const companion = a.companion && (tables.characters || []).some((c) => c.姓名 === a.companion) ? a.companion : '';
    const r = safeRoute(meta.siteCode, academy.siteCode);
    statRow.金钱 = money - academy.cost;
    const phase = r.days > 0 ? 'traveling' : 'active';
    const arrivalDate = r.days > 0 ? addDaysIso(curDate, r.days) : curDate;
    const endDate = addDaysIso(arrivalDate, academy.days);
    meta.activity = {
      kind: 'study',
      academyId: academy.id,
      academyName: academy.name,
      siteCode: academy.siteCode,
      siteName: academy.siteName,
      flavor: academy.flavor,
      focusStat,
      companion,
      phase,
      createdDate: curDate,
      arrivalDate,
      startedDate: arrivalDate,
      endDate,
      travelDays: r.days,
      travelKm: r.km,
      durationDays: academy.days,
      daysElapsed: 0,
      progress: 0,
      interactions: 0,
      log: [
        r.days > 0
          ? `${curDate}：启程赴${academy.name}（${academy.siteName}，距 ${r.km} 公里 / ${r.days} 日）研学「${focusStat}」（-${academy.cost} 金）。`
          : `${curDate}：入驻${academy.name}开展为期 ${academy.days} 日的「${focusStat}」研学（-${academy.cost} 金）。`,
      ],
    };
    let completedProjects = [];
    if (r.days > 0) {
      // 直接快进至抵达学府，避免卡在旅途等待
      completedProjects = collectCompletedProjects(advanceDaysChunked(tables, meta, r.days, read, advanceFn));
      syncAfterAdvance(tables, meta);
    }
    tables.global[0].全局状态 = `${academy.siteName} · ${academy.name}研学中`;
    if (tables.camp?.[0]) tables.camp[0].收支凭据 = `${curDate} ${academy.name}研学 -${academy.cost} 金`;
    return {
      activity: meta.activity,
      cost: academy.cost,
      nextMoney: statRow.金钱,
      days: r.days,
      ...(completedProjects.length ? { completedProjects } : {}),
      message: `${meta.activity.log.at(-1)}${formatCompletedProjectsNote(completedProjects)}`,
    };
  }

  if (mode === 'interact') {
    const act = meta.activity;
    need(act && act.phase === 'active', '活动尚未进入进行阶段');
    const action = String(a.action || '').trim();

    if (act.kind === 'feast') {
      const completedProjects = collectCompletedProjects(advanceDaysChunked(tables, meta, 1, read, advanceFn));
      syncAfterAdvance(tables, meta);
      const nowDate = String(tables.global?.[0]?.当前时间 || curDate).slice(0, 10);
      act.interactions = (act.interactions || 0) + 1;
      let note = '';
      if (action === 'toast') {
        const { row: statRow } = heroStatRow(tables);
        statRow.压力 = clamp((Number(statRow.压力) || 0) - 5, 0, 100);
        for (const g of act.guests || []) if (g.arrived) boostGuestBond(tables, g.name, 3, 2);
        note = `${nowDate}：举杯祝酒联欢，席间笑语盈堂（压力 -5，宾客好感 +3）。`;
      } else if (action === 'chat') {
        const target = a.guestName || act.guests.find((g) => g.arrived)?.name || '';
        if (target) boostGuestBond(tables, target, 8, 6);
        note = `${nowDate}：与${target || '宾客'}移席私谈叙旧，倾听近况与心事（${target || '宾客'}好感 +8 / 信任 +6）。`;
      } else if (action === 'council') {
        const dom = (tables.domains || []).find((d) => d.据点编号 === act.hostSiteCode) || tables.domains?.[0];
        if (dom) {
          dom.民众好感 = clamp((Number(dom.民众好感) || 0) + 4, -100, 100);
          dom.控制力 = clamp((Number(dom.控制力) || 0) + 4, 0, 100);
        }
        note = `${nowDate}：借宴席之便与幕僚同僚商议政务，${dom ? `${dom.领地名}民心与控制各 +4` : '理顺了诸项事务'}。`;
      } else {
        need(false, '未知的宴会互动');
      }
      act.log.push(note);
      if (act.daysElapsed >= act.durationDays) {
        const done = finishActivity(tables, meta, nowDate);
        return {
          ...done,
          note,
          ...(completedProjects.length ? { completedProjects } : {}),
          message: `${note} ${done.message}${formatCompletedProjectsNote(completedProjects)}`,
        };
      }
      return {
        activity: act,
        days: 1,
        ...(completedProjects.length ? { completedProjects } : {}),
        message: `${note}${formatCompletedProjectsNote(completedProjects)}`,
      };
    }

    if (act.kind === 'study') {
      const stepDays = action === 'seminar' ? 1 : 2;
      const completedProjects = collectCompletedProjects(advanceDaysChunked(tables, meta, stepDays, read, advanceFn));
      syncAfterAdvance(tables, meta);
      const nowDate = String(tables.global?.[0]?.当前时间 || curDate).slice(0, 10);
      act.interactions = (act.interactions || 0) + 1;
      let note = '';
      if (action === 'lecture') {
        act.progress = Math.min(100, (act.progress || 0) + 40);
        note = `${nowDate}：在${act.academyName}听讲研习「${act.focusStat}」并整理札记（研学进度 ${act.progress}%）。`;
      } else if (action === 'explore') {
        act.progress = Math.min(100, (act.progress || 0) + 35);
        const { row: statRow } = heroStatRow(tables);
        statRow.压力 = clamp((Number(statRow.压力) || 0) - 6, 0, 100);
        note = `${nowDate}：课余游历${act.siteName}坊市巷陌，体味当地风土人情（压力 -6，研学进度 ${act.progress}%）。`;
      } else if (action === 'seminar') {
        act.progress = Math.min(100, (act.progress || 0) + 30);
        if (act.companion) boostGuestBond(tables, act.companion, 5, 4);
        note = `${nowDate}：与${act.companion || '学舍同窗'}挑灯夜话、切磋所见（研学进度 ${act.progress}%）。`;
      } else {
        need(false, '未知的研学互动');
      }
      act.log.push(note);
      if (act.progress >= 100 || act.daysElapsed >= act.durationDays) {
        const done = finishActivity(tables, meta, nowDate);
        return {
          ...done,
          note,
          ...(completedProjects.length ? { completedProjects } : {}),
          message: `${note} ${done.message}${formatCompletedProjectsNote(completedProjects)}`,
        };
      }
      return {
        activity: act,
        days: stepDays,
        ...(completedProjects.length ? { completedProjects } : {}),
        message: `${note}${formatCompletedProjectsNote(completedProjects)}`,
      };
    }
  }

  if (mode === 'finish') {
    return finishActivity(tables, meta, curDate);
  }

  if (mode === 'cancel') {
    need(meta.activity, '当前没有进行中的活动');
    const title = meta.activity.title || meta.activity.academyName;
    delete meta.activity;
    return { cancelled: true, message: `已提前结束「${title}」。` };
  }

  need(false, '未知的活动指令');
}

function activityState(tables, meta) {
  const curSite = meta?.siteCode || 's_jinchang';
  const heroName = tables?.protagonist?.[0]?.姓名 || '';
  const heroSix = {};
  for (const k of SIX_STATS) heroSix[k] = 10;
  for (const row of tables?.skills || []) {
    if (row.角色姓名 === heroName && SIX_STATS.includes(row.技能)) {
      heroSix[row.技能] = Number(row.数值) || 10;
    }
  }
  const invitees = listFeastInvitees(tables, meta);
  const academies = STUDY_ACADEMIES.map((ac) => {
    const r = safeRoute(curSite, ac.siteCode);
    return { ...ac, travelKm: r.km, travelDays: r.days };
  });
  const companions = (tables?.characters || [])
    .filter((c) => c.姓名 && c.姓名 !== heroName && c.在场状态 === '在场')
    .map((c) => c.姓名);
  return {
    active: meta?.activity || null,
    history: (meta?.activityHistory || []).slice(0, 8),
    feastTiers: FEAST_TIERS,
    invitees,
    academies,
    companions,
    heroSix,
    blockedReason: meta?.battle ? '战中不可举办活动' : meta?.campaign ? '出征期间请先收兵' : '',
  };
}

module.exports = {
  FEAST_TIERS,
  STUDY_ACADEMIES,
  syncAfterAdvance,
  executeActivity,
  activityState,
};
