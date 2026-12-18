export interface ParsedListTag {
  raw: string;
  name: string;
  sign: '+' | '-' | '';
  value: number | null;
  limit: number | null;
  isCounter: boolean;
  nodeFilter: string | null;
  displayText: string;
}

const COUNTER_REGEX = /^(.+?):([+-]?)(\d+)(?:\/(\d+))?/;
const PROB_REGEX = /^(.+?):(~?)(\d+(?:\.\d+)?)%(~?)(?:\/(\d+))?(?:\s*@\s*([A-Za-z]+\d*|ボス))?$/;
const INVALID_DECIMAL_REGEX = /^.+?:[+-]?\d+\.\d+/;

function unescapeListText(text: string): string {
  return text.replace(/\\([,@])/g, '$1');
}

function parseProbability(token: string) {
  const match = token.match(PROB_REGEX);
  if (!match) return null;

  const [, rawName, leadingTilde, rate, trailingTilde, count, nodeFilter] = match;
  const cumulativeOnly = leadingTilde === '~';
  const combined = !cumulativeOnly && trailingTilde === '~';
  if (nodeFilter && !cumulativeOnly && !combined) return null;

  return {
    rawName,
    rate,
    cumulativeOnly,
    combined,
    count: count === undefined ? 0 : Number.parseInt(count, 10),
    nodeFilter: nodeFilter ?? null
  };
}

function incrementProbability(probability: NonNullable<ReturnType<typeof parseProbability>>): string {
  const { rawName, rate, combined, count, nodeFilter } = probability;
  const body = combined ? `${rate}%~` : `~${rate}%`;
  return `${rawName}:${body}/${count + 1}${nodeFilter ? `@${nodeFilter}` : ''}`;
}

export function splitRawList(raw: string): string[] {
  if (!raw) return [];
  try {
    return raw
      .split(/(?<!\\)[,，]/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  } catch {
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  }
}

export function validateListSyntax(raw: string): string | null {
  for (const token of splitRawList(raw)) {
    const unescaped = unescapeListText(token);
    if (parseProbability(token)) continue;
    if (INVALID_DECIMAL_REGEX.test(unescaped)) {
      return `構文エラー: カウンターに小数は使えません（確率は末尾に % を付けてください）: ${unescaped}`;
    }
  }
  return null;
}

export function parseListItems(raw: string): ParsedListTag[] {
  return splitRawList(raw).map((token) => {
    const probability = parseProbability(token);
    if (probability) {
      const { rawName, rate, cumulativeOnly, combined, count, nodeFilter } = probability;
      const name = unescapeListText(rawName);
      const cumulative = cumulativeOnly || combined;
      const pct = cumulative
        ? (1 - Math.pow(1 - Math.min(100, Math.max(0, Number(rate))) / 100, count)) * 100
        : Number(rate);
      const displayText = combined
        ? `${name}: ${rate}% / 上位 ${pct.toFixed(1)}%`
        : `${name}: ${cumulativeOnly ? pct.toFixed(1) : rate}%`;
      return {
        raw: token,
        name,
        sign: '',
        value: cumulative ? count : null,
        limit: null,
        isCounter: false,
        nodeFilter: nodeFilter?.toUpperCase() ?? null,
        displayText
      };
    }

    const match = token.match(COUNTER_REGEX);
    if (!match) {
      const unescaped = unescapeListText(token);
      return {
        raw: token,
        name: unescaped,
        sign: '',
        value: null,
        limit: null,
        isCounter: false,
        nodeFilter: null,
        displayText: unescaped
      };
    }

    const name = unescapeListText(match[1]);
    const sign = (match[2] === '+' || match[2] === '-' ? match[2] : '') as '+' | '-' | '';
    const value = Number.parseInt(match[3], 10);
    const limit = match[4] !== undefined ? Number.parseInt(match[4], 10) : null;
    return {
      raw: token,
      name,
      sign,
      value,
      limit,
      isCounter: true,
      nodeFilter: null,
      displayText: `${name}: ${value}`
    };
  });
}

export function applyListTagTap(raw: string, index: number): string {
  const items = splitRawList(raw);
  if (index < 0 || index >= items.length) return raw;

  const target = items[index];
  const probability = parseProbability(target);
  if (probability) {
    if (probability.cumulativeOnly || probability.combined) {
      items[index] = incrementProbability(probability);
    }
    return items.join(', ');
  }

  const match = target.match(COUNTER_REGEX);
  if (!match) {
    items.splice(index, 1);
    return items.join(', ');
  }

  const name = match[1];
  const sign = match[2];
  let val = Number.parseInt(match[3], 10);
  const limitStr = match[4];

  if (sign === '+') {
    val += 1;
    if (limitStr !== undefined && val >= Number.parseInt(limitStr, 10)) {
      items.splice(index, 1);
      return items.join(', ');
    }
  } else if (sign === '-') {
    val -= 1;
    const min = limitStr !== undefined ? Number.parseInt(limitStr, 10) : 0;
    if (val <= min) {
      items.splice(index, 1);
      return items.join(', ');
    }
  } else {
    // 符号なし数値表示タグは既存互換でそのまま維持するか変更なし
    return items.join(', ');
  }

  items[index] = `${name}:${sign}${val}${limitStr !== undefined ? `/${limitStr}` : ''}`;
  return items.join(', ');
}

/** 入力中のリアルタイム強制半角変換（文字長維持を優先しカーソル位置を壊さない） */
export function normalizeListChars(raw: string): string {
  return String(raw || '')
    .replace(/[！-～]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/[−―‐–—]/g, '-')
    .replace(/([A-Za-z0-9])ー([A-Za-z0-9])/g, '$1-$2')
    .replace(/、/g, ',')
    .replace(/　/g, ' ');
}

/** フォーカス外れ・保存・適用時の強制半角整形 */
export function normalizeListInput(raw: string): string {
  const normalized = normalizeListChars(raw)
    .replace(/\s*:\s*/g, ':')
    .replace(/:\s*([+-])\s*/g, ':$1')
    .replace(/\s*\/\s*/g, '/')
    .replace(/ {2,}/g, ' ');
  return splitRawList(normalized).join(', ');
}

function normalizeMatchKey(name: string): string {
  return name.trim().toUpperCase().replace(/\s+/g, '');
}

/** 予約文字列（マジックワード）に一致する項目を後ろから自動タップする */
export function applyMagicWordsToList(raw: string, keywords: string[], { skipCumulative = false } = {}): string {
  if (!raw || keywords.length === 0) return raw;
  const keySet = new Set(keywords.map(normalizeMatchKey).filter(Boolean));
  if (keySet.size === 0) return raw;

  let next = raw;
  const items = parseListItems(next);
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const item = items[i];
    if (item.nodeFilter || (skipCumulative && !item.isCounter && item.value !== null)) continue;
    if (keySet.has(normalizeMatchKey(item.name))) {
      next = applyListTagTap(next, i);
    }
  }
  return next;
}

const LIST_TITLE_KEY_REGEX = /^\s*\[([^\]]+)\]\s*(.*)$/;

/** 見出し文字列から先頭の [海域キー] と表示用見出しを抽出する */
export function parseListTitle(rawTitle: string): { mapKey: string | null; title: string } {
  const trimmed = String(rawTitle || '').trim();
  const match = trimmed.match(LIST_TITLE_KEY_REGEX);
  if (!match) {
    return { mapKey: null, title: trimmed };
  }
  const key = normalizeListInput(match[1]);
  if (!key) {
    return { mapKey: null, title: trimmed };
  }
  const rest = match[2].trim();
  return { mapKey: key, title: rest || key };
}

/** 累積確率タグ（名前:~数値%/回数 または 名前:数値%~/回数）の回数を +1 する */
export function incrementCumulativeProbTags(
  raw: string,
  arrival?: { nodeName: string | null; isBoss: boolean }
): string {
  const items = splitRawList(raw);
  const nodeName = arrival?.nodeName?.toUpperCase();
  let changed = false;
  const next = items.map((token) => {
    const probability = parseProbability(token);
    if (!probability || (!probability.cumulativeOnly && !probability.combined)) return token;
    const filter = probability.nodeFilter;
    const matches = arrival
      ? filter !== null && (filter === 'ボス' ? arrival.isBoss : filter.toUpperCase() === nodeName)
      : filter === null;
    if (!matches) return token;
    changed = true;
    return incrementProbability(probability);
  });
  return changed ? next.join(', ') : raw;
}
