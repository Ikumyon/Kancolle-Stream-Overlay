export interface ParsedListTag {
  raw: string;
  name: string;
  sign: '+' | '-' | '';
  value: number | null;
  limit: number | null;
  isCounter: boolean;
  displayText: string;
}

const COUNTER_REGEX = /^(.+?):([+-]?)(\d+)(?:\/(\d+))?/;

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

export function parseListItems(raw: string): ParsedListTag[] {
  return splitRawList(raw).map((token) => {
    const unescaped = token.replace(/\\,/g, ',');
    const match = unescaped.match(COUNTER_REGEX);
    if (!match) {
      return {
        raw: token,
        name: unescaped,
        sign: '',
        value: null,
        limit: null,
        isCounter: false,
        displayText: unescaped
      };
    }

    const name = match[1];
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
      displayText: `${name}: ${value}`
    };
  });
}

export function applyListTagTap(raw: string, index: number): string {
  const items = splitRawList(raw);
  if (index < 0 || index >= items.length) return raw;

  const target = items[index];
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
