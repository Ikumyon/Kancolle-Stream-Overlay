import type { Difficulty, GaugeType, MapStatus, PageState, WindowLayout } from './types.ts';

export const PAGE_STATE_KEY = 'kco_page_state_v2';
export const WINDOW_LAYOUT_KEY = 'kco_window_layout_v2';

const DEFAULT_PAGE_STATE: PageState = {
  isEvent: false,
  mapMajor: '',
  mapMinor: '',
  mapSub: '',
  diff: 'none',
  status: 'none',
  gaugeType: 'none',
  portSupplyOn: false
};

const VALID_DIFFS: readonly Difficulty[] = ['kou', 'otsu', 'hei', 'tei', 'none'];
const VALID_STATUSES: readonly MapStatus[] = ['gimmick', 'chip', 'last', 'farm', 'none'];
const VALID_GAUGE_TYPES: readonly GaugeType[] = ['combat', 'transport', 'none'];

function readDigit(value: unknown): string {
  return typeof value === 'string' && /^[0-9]$/.test(value) ? value : '';
}

export function loadPageState(): PageState {
  try {
    const raw = globalThis.localStorage?.getItem(PAGE_STATE_KEY);
    if (!raw) return { ...DEFAULT_PAGE_STATE };
    const data = JSON.parse(raw) as Record<string, unknown>;
    return {
      isEvent: data.isEvent === true,
      mapMajor: readDigit(data.mapMajor),
      mapMinor: readDigit(data.mapMinor),
      mapSub: readDigit(data.mapSub),
      diff: VALID_DIFFS.includes(data.diff as Difficulty) ? (data.diff as Difficulty) : 'none',
      status: VALID_STATUSES.includes(data.status as MapStatus) ? (data.status as MapStatus) : 'none',
      gaugeType: VALID_GAUGE_TYPES.includes(data.gaugeType as GaugeType) ? (data.gaugeType as GaugeType) : 'none',
      portSupplyOn: data.portSupplyOn === true
    };
  } catch {
    return { ...DEFAULT_PAGE_STATE };
  }
}

export function savePageState(state: PageState): void {
  try {
    globalThis.localStorage?.setItem(PAGE_STATE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function loadWindowLayout(): WindowLayout {
  try {
    const raw = globalThis.localStorage?.getItem(WINDOW_LAYOUT_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as WindowLayout) : {};
  } catch {
    return {};
  }
}

export function saveWindowLayout(layout: WindowLayout): void {
  try {
    globalThis.localStorage?.setItem(WINDOW_LAYOUT_KEY, JSON.stringify(layout));
  } catch {
    // ignore storage errors
  }
}

export function clearWindowLayout(): void {
  try {
    globalThis.localStorage?.removeItem(WINDOW_LAYOUT_KEY);
  } catch {
    // ignore storage errors
  }
}

export function clampPosition(
  left: number,
  top: number,
  width: number,
  height: number,
  viewportW: number,
  viewportH: number
): { left: number; top: number } {
  const maxL = Math.max(0, viewportW - Math.min(width, viewportW));
  const maxT = Math.max(0, viewportH - Math.min(height, viewportH));
  return {
    left: Math.round(Math.min(maxL, Math.max(0, left))),
    top: Math.round(Math.min(maxT, Math.max(0, top)))
  };
}
