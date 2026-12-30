import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LedgerView, normalizeMemoEntry, renderMemoItemHtml } from '../public/js/ledger.mjs';

test('真实存档长纪要备忘：正文突出详细描述，长任务名称转为前情附注，不输出原始 JSON', () => {
  const realMemos = [
    {
      row_id: 1,
      任务名称:
        '正月初一，张赤城抵瓜州行营向张长春拜年并搁下火漆文书；曹海圻奉茶，报冬衣粮草核账并置注有马料缺口与发饷日的纸条于案角。',
      详细描述:
        '张赤城将火漆封口文书搁于舆图中央，待暖身后与张长春细谈（另携白山陈酿尚挂于帐外马背）。',
      关联角色: '张长春; 张赤城; 曹海圻',
      任务时限: null,
      进度及后果: null,
    },
    {
      row_id: 2,
      任务名称:
        '张长春揉张赤城耳朵令其放松并问起正事；张赤城坦陈朝廷仅授空衔未拨兵粮，推近火漆文书待拆并唤值兵取酒，曹海圻挪正温壶。',
      详细描述:
        '待值兵自马背右鞍取入白山陈酿温酒后，张长春拆阅手边暗红火漆文书（内含原委、家书与白山被退回的驮队单据），再与张赤城细谈。',
      关联角色: '张长春; 张赤城; 曹海圻',
      任务时限: null,
      进度及后果: null,
    },
  ];

  const norm1 = normalizeMemoEntry(realMemos[0]);
  assert.equal(norm1.rowId, 1);
  assert.equal(norm1.title, '');
  assert.equal(norm1.body, realMemos[0].详细描述);
  assert.equal(norm1.summaryNote, realMemos[0].任务名称);
  assert.deepEqual(norm1.characters, ['张长春', '张赤城', '曹海圻']);
  assert.equal(norm1.deadline, '');
  assert.equal(norm1.progress, '');

  const html1 = renderMemoItemHtml(realMemos[0], 0);
  assert.match(html1, /备忘 #01/);
  assert.match(html1, /class="memo-body">张赤城将火漆封口文书/);
  assert.match(html1, /class="memo-context-label">前情/);
  assert.match(html1, /class="memo-char-chip">曹海圻/);
  assert.doesNotMatch(html1, /\{"row_id"/);
  assert.doesNotMatch(html1, /null/);

  const html2 = renderMemoItemHtml(realMemos[1], 1);
  assert.match(html2, /备忘 #02/);
  assert.doesNotMatch(html2, /\{"row_id"/);
});

test('短标题备忘展示粗体标题、时限徽章与进度后果', () => {
  const m = {
    row_id: 5,
    任务名称: '白山驮队核账',
    详细描述: '查验退回的驮队单据，确认发饷日前能否补齐马料缺口。',
    关联角色: '曹海圻，张赤城；曹海圻',
    任务时限: '正月十五前',
    进度及后果: '尚待拆阅火漆文书，若逾期将影响开春巡边。',
  };
  const norm = normalizeMemoEntry(m);
  assert.equal(norm.title, '白山驮队核账');
  assert.equal(norm.body, m.详细描述);
  assert.equal(norm.summaryNote, '');
  assert.deepEqual(norm.characters, ['曹海圻', '张赤城']);

  const html = renderMemoItemHtml(m, 0);
  assert.match(html, /class="memo-title">白山驮队核账/);
  assert.match(html, /class="hmi-badge warn memo-deadline">时限 · 正月十五前/);
  assert.match(html, /class="memo-progress-label">进度与后果/);
  assert.doesNotMatch(html, /memo-context/);
});

test('兼容旧字段、纯字符串、未知字段与 HTML 转义', () => {
  const legacy = renderMemoItemHtml({ 内容: '记得查收<script>alert(1)</script>', 事项: '军需核对', 备注来源: '账房' }, 2);
  assert.match(legacy, /备忘 #03/);
  assert.match(legacy, /军需核对/);
  assert.ok(legacy.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!legacy.includes('<script>'));
  assert.match(legacy, /class="memo-extra-key">备注来源/);
  assert.match(legacy, /class="memo-extra-val">账房/);
  assert.doesNotMatch(legacy, /\{"/);

  const plain = renderMemoItemHtml('夜半巡营时核对西门岗哨口令', 0);
  assert.match(plain, /夜半巡营时核对西门岗哨口令/);
});

test('_renderQuests 关系网络与备忘分组展示与立场色标', () => {
  const view = Object.create(LedgerView.prototype);
  view.catalog = { jobs: [] };
  const html = view._renderQuests({
    mode: 'preview',
    busy: false,
    inBattle: false,
    save: {
      tables: {
        quests: [],
        contracts: [],
        network: [
          {
            row_id: 1,
            名称: '河西张氏 · 瓜州议事',
            立场: '亲近',
            存在状态: '存续',
            关联角色: '张长春; 张赤城',
            关系说明: '岁首亲赴瓜州行营共商河西进退。',
          },
          {
            row_id: 2,
            名称: '凉州暗桩',
            立场: '戒备',
            存在状态: '暂离',
            关联角色: '张赤城',
            关系说明: '尚未明朗的旧部联络。',
          },
        ],
        memo: [
          {
            row_id: 1,
            任务名称: '火漆文书待拆',
            详细描述: '温酒后细谈白山陈酿与被退回的驮队单据。',
            关联角色: '张长春; 张赤城',
            任务时限: null,
            进度及后果: null,
          },
        ],
      },
    },
  });

  assert.match(html, /关系 2/);
  assert.match(html, /备忘 1/);
  assert.match(html, /class="ledger-subhead"><span>关系网络<\/span>/);
  assert.match(html, /class="ledger-subhead"><span>私人备忘<\/span>/);
  assert.match(html, /class="hmi-badge good">亲近/);
  assert.match(html, /class="hmi-badge dang">戒备/);
  assert.match(html, /class="hmi-badge norm">暂离/);
  assert.doesNotMatch(html, />存续</);
  assert.doesNotMatch(html, /\{"row_id"/);
});