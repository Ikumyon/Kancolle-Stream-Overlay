import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateRecoveryMinutes, formatCountdown } from '../timerLogic.ts';
import { applyListTagTap, parseListItems } from '../listParser.ts';
import { normalizeSettings } from '../settings.ts';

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
});

describe('settings normalization', () => {
  it('clamps values and ensures all 5 cards exist uniquely', () => {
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
    assert.equal(normalized.cards.length, 5);
    assert.equal(normalized.cards[0].id, 'bgm');
    assert.equal(normalized.cards[0].row, 2);
    assert.equal(normalized.cards[0].flex, 1.5);
  });
});
