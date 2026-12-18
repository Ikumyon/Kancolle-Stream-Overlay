import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateRecoveryMinutes, formatCountdown } from '../timerLogic.ts';
import { applyListTagTap, applyMagicWordsToList, normalizeListInput, parseListItems } from '../listParser.ts';
import { normalizeSettings } from '../settings.ts';
import { applyReaderEventToSettings } from '../readerEvents.ts';
import { getCardRotationEntries, getListRotationPages, moveInfoCard } from '../cardLayout.ts';

describe('timerLogic', () => {
  it('calculates normal fatigue recovery up to 49', () => {
    assert.equal(calculateRecoveryMinutes(33, 49, { portSupplyOn: false }), 18);
    assert.equal(calculateRecoveryMinutes(49, 49, { portSupplyOn: false }), 0);
    assert.equal(calculateRecoveryMinutes(40, 52, { portSupplyOn: false }), 0);
  });

  it('calculates port supply recovery above 49', () => {
    assert.equal(
      calculateRecoveryMinutes(49, 53, { portSupplyOn: true, interval: 15, amount: 2 }),
      30
    );
    assert.equal(
      calculateRecoveryMinutes(33, 52, { portSupplyOn: true, interval: 15, amount: 2 }),
      30
    );
  });

  it('formats countdown in MM:SS and HH:MM:SS', () => {
    assert.equal(formatCountdown(95), '01:35');
    assert.equal(formatCountdown(3665), '01:01:05');
  });
});

describe('listParser', () => {
  it('parses counters, escaped commas, and plain tags', () => {
    const items = parseListItems('出撃:+2/5, バケツ:-1/0, A\\,B');
    assert.equal(items.length, 3);
    assert.equal(items[0].isCounter, true);
    assert.equal(items[0].sign, '+');
    assert.equal(items[0].value, 2);
    assert.equal(items[0].limit, 5);
    assert.equal(items[2].isCounter, false);
    assert.equal(items[2].displayText, 'A,B');
  });

  it('increments, decrements, and removes tags at limits', () => {
    let raw = '出撃:+3/5, バケツ:-2/1, メモ';
    raw = applyListTagTap(raw, 0);
    assert.equal(raw, '出撃:+4/5, バケツ:-2/1, メモ');

    raw = applyListTagTap(raw, 0);
    assert.equal(raw, 'バケツ:-2/1, メモ');

    raw = applyListTagTap(raw, 0);
    assert.equal(raw, 'メモ');

    raw = applyListTagTap(raw, 0);
    assert.equal(raw, '');
  });

  it('normalizes full-width inputs and applies magic words', () => {
    const normalized = normalizeListInput(
      '１ー５：＋０／１０，　ボーキ：＋０，　ＢＯＳＳ　Ｓ：－３'
    );
    assert.equal(normalized, '1-5:+0/10, ボーキ:+0, BOSS S:-3');

    let next = applyMagicWordsToList(normalized, ['1-5', '周回']);
    assert.equal(next, '1-5:+1/10, ボーキ:+0, BOSS S:-3');

    next = applyMagicWordsToList(next, ['ボスS', 'BOSS S']);
    assert.equal(next, '1-5:+1/10, ボーキ:+0, BOSS S:-2');
  });
});

describe('settings normalization', () => {
  it('clamps values and ensures all 6 cards exist uniquely', () => {
    const normalized = normalizeSettings({
      bgOpacity: 5,
      blur: -10,
      cards: [
        { id: 'bgm', row: 2, flex: 1.5 },
        { id: 'bgm', row: 1, flex: 1 },
        { id: 'unknown' as never, row: 1, flex: 1 }
      ]
    });
    assert.equal(normalized.bgOpacity, 1);
    assert.equal(normalizeSettings({ bgOpacity: -1 }).bgOpacity, 0);
    assert.equal(normalized.blur, 0);
    assert.equal(normalized.cards.length, 6);
    assert.equal(normalized.cards[0].id, 'bgm');
    assert.equal(normalized.cards[0].row, 2);
    assert.equal(normalized.cards[0].flex, 1.5);
  });
});

describe('information card stacks', () => {
  it('expands the list slot when listDisplayMode is rotation', () => {
    const settings = normalizeSettings({
      activeListId: 'l2',
      listDisplayMode: 'rotation',
      lists: [
        { id: 'l1', rawTitle: '今日の目標', mapKey: null, title: '今日の目標', list: '', drops: [] },
        { id: 'l2', rawTitle: '[1-5] キラ付け周回 ⚓', mapKey: '1-5', title: 'キラ付け周回 ⚓', list: '', drops: [] }
      ]
    });
    const cards = ['bgm', 'list', 'text'] as const;
    const pages = getListRotationPages(settings);
    assert.deepEqual(pages, ['l1', 'l2']);
    assert.deepEqual(getCardRotationEntries([...cards], pages).map(entry => entry.key), ['bgm', 'list:l1', 'list:l2', 'text']);
    assert.deepEqual(
      getCardRotationEntries([...cards], getListRotationPages({ ...settings, listDisplayMode: 'sortie' })).map(entry => entry.key),
      [...cards]
    );
  });

  it('round-trips a stack and keeps its layout slot when the first card is removed', () => {
    const original = normalizeSettings();
    const pair = moveInfoCard(original, 'bgm', { row: 1, targetId: 'senka', placement: 'merge', autoWidth: 69 });
    const triple = moveInfoCard(pair, 'text', { row: 1, targetId: 'senka', placement: 'merge' });
    const configured = { ...triple.cardStacks[0], intervalSeconds: 7, effect: 'flip' as const };
    const reloaded = normalizeSettings({ ...triple, cardStacks: [configured] });
    assert.deepEqual(reloaded.cardStacks, [configured]);

    const detached = moveInfoCard(reloaded, 'senka', { row: 1, targetId: 'senka', placement: 'right' });
    assert.deepEqual(detached.cardStacks, [{ ...configured, members: ['bgm', 'text'] }]);
    assert.deepEqual(detached.cards.filter(card => card.row === 1).slice(0, 3).map(card => card.id), ['map', 'bgm', 'senka']);
    assert.equal(detached.cards.find(card => card.id === 'bgm')?.flex, null);

    const hidden = moveInfoCard(detached, 'text', { row: 0 });
    assert.deepEqual(hidden.cardStacks, []);
    assert.equal(hidden.cards.find(card => card.id === 'text')?.row, 0);
  });
});

describe('probability tags', () => {
  it('parses fixed and cumulative probability tags and validates decimals', async () => {
    const { parseListItems, incrementCumulativeProbTags, validateListSyntax } = await import('../listParser.ts');
    const items = parseListItems('単発:0.81%, 上位:~0.81%/30, Independence:0.81%~/30');
    assert.equal(items[0].displayText, '単発: 0.81%');
    assert.equal(items[1].displayText, '上位: 21.7%');
    assert.equal(items[2].displayText, 'Independence: 0.81% / 上位 21.7%');

    const incremented = incrementCumulativeProbTags('単発:0.81%, 上位:~0.81%, Independence:0.81%~');
    assert.equal(incremented, '単発:0.81%, 上位:~0.81%/1, Independence:0.81%~/1');

    assert.equal(validateListSyntax('単発:0.81%, 上位:~0.81%/1'), null);
    assert.ok(validateListSyntax('周回:+1.5')?.includes('構文エラー'));
  });

  it('preserves escapes and the filter during formatting and counting', async () => {
    const { incrementCumulativeProbTags, validateListSyntax } = await import('../listParser.ts');
    const raw = normalizeListInput('大鯨\\,予備\\@印：１．５％～／０＠ｑ１， メモ\\@Q');
    assert.equal(raw, '大鯨\\,予備\\@印:1.5%~/0@q1, メモ\\@Q');
    assert.equal(validateListSyntax(raw), null);
    const [tag, memo] = parseListItems(raw);
    assert.equal(tag.nodeFilter, 'Q1');
    assert.equal(tag.displayText, '大鯨,予備@印: 1.5% / 上位 0.0%');
    assert.equal(memo.displayText, 'メモ@Q');
    assert.equal(memo.nodeFilter, null);

    const incremented = '大鯨\\,予備\\@印:1.5%~/1@q1, メモ\\@Q';
    assert.equal(applyListTagTap(raw, 0), incremented);
    assert.equal(incrementCumulativeProbTags(raw, { nodeName: 'Q1', isBoss: false }), incremented);
    assert.equal(incrementCumulativeProbTags(raw, { nodeName: 'Q', isBoss: true }), raw);
    assert.equal(incrementCumulativeProbTags(raw), raw);
  });
});

describe('reader list updates', () => {
  it('updates every matching list and counts each targeted arrival once', () => {
    const list = '出撃:~1%, 大鯨:1.5%~/0@Q, 到達:~2%@ボス, S勝利:+0';
    const other = { id: 'other', rawTitle: '[1-4] 他海域', list };
    const settings = normalizeSettings({
      readerSyncEnabled: true,
      listDisplayMode: 'sortie',
      activeListId: other.id,
      lists: [other, { id: 'first', rawTitle: '[4-5] 周回', list }, { id: 'second', rawTitle: '[4-5] 記録', list }]
    });

    let next = applyReaderEventToSettings(settings, {
      id: 'start', kind: 'sortieStart', mapLabel: '4-5', mapAreaId: 4, mapNo: 5, at: 1
    });
    assert.equal(next.activeListId, 'first');
    next = applyReaderEventToSettings(next, {
      id: 'arrival', kind: 'nodeReached', mapLabel: '4-5', edgeId: 17, nodeName: 'Q', isBoss: false, at: 1
    });
    next = applyReaderEventToSettings(next, {
      id: 'unknown', kind: 'nodeReached', mapLabel: '4-5', edgeId: 999, nodeName: null, isBoss: true, at: 2
    });
    next = applyReaderEventToSettings(next, { id: 'boss', kind: 'bossReached', mapLabel: '4-5', at: 2 });
    next = applyReaderEventToSettings(next, {
      id: 'battle', kind: 'battleResult', mapLabel: '4-5', isBoss: true, winRank: 'S', dropShipName: '大鯨', at: 3
    });

    assert.equal(next.lists[0], settings.lists[0]);
    for (const page of next.lists.slice(1)) {
      assert.equal(page.list, '出撃:~1%/1, 大鯨:1.5%~/1@Q, 到達:~2%/1@ボス, S勝利:+1');
      assert.deepEqual(page.drops, [{ ship: '大鯨', at: 3 }]);
    }
  });
});
