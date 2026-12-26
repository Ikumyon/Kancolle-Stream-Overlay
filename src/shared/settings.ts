import type {
  CardConfig,
  CardId,
  CardRow,
  CardStack,
  CardStackEffect,
  CloudKindColors,
  DropRecord,
  ListPageData,
  OverlaySettings
} from './types.ts';
import { CARD_STACK_EFFECT_LABELS } from './types.ts';
import { parseListTitle } from './listParser.ts';

export const SETTINGS_STORAGE_KEY = 'kco_settings_v2';
const CARD_STACK_EFFECTS = Object.keys(CARD_STACK_EFFECT_LABELS) as CardStackEffect[];

export const CARD_IDS: readonly CardId[] = ['map', 'senka', 'bgm', 'list', 'text', 'drop'];

export const CARD_LABELS: Record<CardId, string> = {
  map: '海域',
  senka: '戦果',
  bgm: 'BGM',
  list: 'リスト',
  text: '自由記述',
  drop: 'ドロップ'
};

export function createDefaultCards(): CardConfig[] {
  return [
    { id: 'map', row: 1, flex: null },
    { id: 'senka', row: 1, flex: null },
    { id: 'bgm', row: 1, flex: 1 },
    { id: 'list', row: 2, flex: 1.4 },
    { id: 'text', row: 2, flex: 1 },
    { id: 'drop', row: 3, flex: 1 }
  ];
}

export const DEFAULT_CLOUD_COLORS: CloudKindColors = {
  akashi: '#6ee7b7',
  expedition: '#7dd3fc',
  repair: '#fdba74',
  build: '#c4b5fd',
  fatigue: '#fca5a5',
  manual: '#5eead4'
};

export const DEFAULT_NUMBER_INPUT = {
  numberInputMode: 'slide',
  slideReverse: false,
  slideAcceleration: true,
  slideStrength: 100,
  slideSensitivity: 100
} as const;

export const DEFAULT_SETTINGS: OverlaySettings = {
  timerVisible: true,
  infoVisible: true,
  controlVisible: true,
  timerFrame: true,
  infoFrame: true,
  controlFrame: true,
  timerClickThrough: false,
  timerMode: 'always',
  ...DEFAULT_NUMBER_INPUT,
  snapEnabled: true,
  bgOpacity: 0.64,
  blur: 16,
  scale: 1.0,
  accentColor: '#ffc494',
  panelBgColor: '#1a151a',
  textColor: '#fffaf6',
  cloudColors: { ...DEFAULT_CLOUD_COLORS },

  cards: createDefaultCards(),
  cardStacks: [],
  bgmEnabled: false,
  bgmHeader: '♪',
  bgmScrollMode: 'normal',
  freeText: '',
  freeTextScrollMode: 'normal',
  scrollSpeed: 50,

  lists: [],
  activeListId: null,
  listDisplayMode: 'rotation',
  listRotationSeconds: 4,
  autoCreateMapList: true,
  newMapListTemplate: '周回:+0, 撤退:+0, ボスS:+0, バケツ:+0',
  readerSyncEnabled: true,
  dropSortMode: 'count',
  dropRecentLimit: 5,

  timerPresets: [10, 15, 20, 30],
  timerNotify: false,
  portSupplyInterval: 15,
  portSupplyAmount: 2,

  cloudNotifyEnabled: false,
  cloudNotifyUrl: '',
  cloudDeviceName: '',
  cloudNotifyToken: ''
};

function clampNum(value: unknown, fallback: number, min: number, max: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function boolVal(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function strVal(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function enumVal<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function normalizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim().toLowerCase();
  return /^#[0-9a-f]{6}$/.test(trimmed) ? trimmed : fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function buildThemeCssVars(
  settings: Pick<OverlaySettings, 'accentColor' | 'panelBgColor' | 'textColor' | 'cloudColors'>
): Record<string, string> {
  const accent = normalizeHexColor(settings.accentColor, DEFAULT_SETTINGS.accentColor);
  const panelBg = normalizeHexColor(settings.panelBgColor, DEFAULT_SETTINGS.panelBgColor);
  const text = normalizeHexColor(settings.textColor, DEFAULT_SETTINGS.textColor);
  const cc = settings.cloudColors ?? DEFAULT_CLOUD_COLORS;
  const [ar, ag, ab] = hexToRgb(accent);
  const [br, bg, bb] = hexToRgb(panelBg);
  const accentInk = 0.299 * ar + 0.587 * ag + 0.114 * ab >= 155 ? '#341f13' : '#fffaf6';
  return {
    '--kco-accent': accent,
    '--kco-accent-hover': `color-mix(in srgb, ${accent} 82%, white)`,
    '--kco-accent-ink': accentInk,
    '--kco-selection': `rgba(${ar}, ${ag}, ${ab}, 0.33)`,
    '--kco-panel-bg-rgb': `${br}, ${bg}, ${bb}`,
    '--kco-popup-base': panelBg,
    '--kco-popup-bg': `rgba(${br}, ${bg}, ${bb}, 0.86)`,
    '--kco-float-bg': `rgba(${br}, ${bg}, ${bb}, 0.96)`,
    '--kco-tray-bg': `rgba(${br}, ${bg}, ${bb}, 0.93)`,
    '--kco-text-primary': text,
    '--kco-text-secondary': `color-mix(in srgb, ${text} 88%, ${accent})`,
    '--kco-cloud-akashi': normalizeHexColor(cc.akashi, DEFAULT_CLOUD_COLORS.akashi),
    '--kco-cloud-expedition': normalizeHexColor(cc.expedition, DEFAULT_CLOUD_COLORS.expedition),
    '--kco-cloud-repair': normalizeHexColor(cc.repair, DEFAULT_CLOUD_COLORS.repair),
    '--kco-cloud-build': normalizeHexColor(cc.build, DEFAULT_CLOUD_COLORS.build),
    '--kco-cloud-fatigue': normalizeHexColor(cc.fatigue, DEFAULT_CLOUD_COLORS.fatigue),
    '--kco-cloud-manual': normalizeHexColor(cc.manual, DEFAULT_CLOUD_COLORS.manual)
  };
}

export function normalizeCards(input: unknown): CardConfig[] {
  const fallback = createDefaultCards();
  if (!Array.isArray(input)) return fallback;

  const seen = new Set<CardId>();
  const result: CardConfig[] = [];

  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const rec = raw as Record<string, unknown>;
    const id = rec.id;
    if (typeof id !== 'string' || !(CARD_IDS as readonly string[]).includes(id)) continue;
    const cardId = id as CardId;
    if (seen.has(cardId)) continue;
    seen.add(cardId);

    const rowNum = Number(rec.row);
    const row: CardRow = rowNum === 0 || rowNum === 1 || rowNum === 2 || rowNum === 3
      ? (rowNum as CardRow)
      : 1;

    let flex: number | null = null;
    if (rec.flex !== null && rec.flex !== undefined) {
      const parsed = Number(rec.flex);
      if (Number.isFinite(parsed) && parsed > 0) {
        flex = Math.min(20, Math.max(0.2, Math.round(parsed * 100) / 100));
      }
    }
    result.push({ id: cardId, row, flex });
  }

  for (const def of fallback) {
    if (!seen.has(def.id)) {
      result.push({ ...def });
    }
  }
  return result;
}

function normalizeCardStacks(input: unknown, cards: CardConfig[]): CardStack[] {
  if (!Array.isArray(input)) return [];
  const rows = new Map(cards.map(({ id, row }) => [id, row]));
  const usedCards = new Set<CardId>();
  const ids = new Set<string>();
  const stacks: CardStack[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const { id, members, intervalSeconds, effect, autoWidth } = raw as Record<string, unknown>;
    if (typeof id !== 'string' || !id || ids.has(id) || !Array.isArray(members)) continue;
    const valid = [...new Set(members.filter((member): member is CardId => rows.has(member) && !usedCards.has(member)))];
    const row = rows.get(valid[0]);
    if (!row) continue;
    const sameRow = valid.filter(member => rows.get(member) === row);
    if (sameRow.length < 2) continue;
    stacks.push({
      id,
      members: sameRow,
      intervalSeconds: Math.round(clampNum(intervalSeconds ?? 4, 4, 1, 60)),
      effect: enumVal(effect, CARD_STACK_EFFECTS, 'fade'),
      autoWidth: typeof autoWidth === 'number' && Number.isFinite(autoWidth) && autoWidth > 0 ? autoWidth : null
    });
    ids.add(id);
    sameRow.forEach(member => usedCards.add(member));
  }
  return stacks;
}

export function normalizePresets(
  input: unknown
): [number | null, number | null, number | null, number | null] {
  const src = Array.isArray(input) ? input : DEFAULT_SETTINGS.timerPresets;
  const out = Array.from({ length: 4 }, (_, idx) => {
    const val = src[idx];
    if (val === null || val === undefined || val === '') return null;
    const parsed = Number.parseInt(String(val), 10);
    return Number.isFinite(parsed) && parsed > 0 ? Math.min(999, parsed) : null;
  });
  return [out[0], out[1], out[2], out[3]];
}

function normalizeDrops(input: unknown): DropRecord[] {
  if (!Array.isArray(input)) return [];
  const out: DropRecord[] = [];
  for (const item of input) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.ship !== 'string' || !rec.ship.trim()) continue;
    const at = Number(rec.at);
    out.push({
      ship: rec.ship.trim(),
      at: Number.isFinite(at) ? at : 0
    });
  }
  return out.slice(-500);
}

function normalizeLists(input: unknown): ListPageData[] {
  if (!Array.isArray(input)) return [];
  const seenIds = new Set<string>();
  const result: ListPageData[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const rec = raw as Record<string, unknown>;
    const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : '';
    if (!id || seenIds.has(id)) continue;
    seenIds.add(id);

    const rawTitle = strVal(rec.rawTitle, '');
    const parsed = parseListTitle(rawTitle);
    result.push({
      id,
      rawTitle,
      mapKey: parsed.mapKey,
      title: parsed.title,
      list: strVal(rec.list, ''),
      drops: normalizeDrops(rec.drops)
    });
  }
  return result;
}

export function normalizeSettings(input?: Partial<OverlaySettings> | Record<string, unknown>): OverlaySettings {
  const src = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const lists = normalizeLists(src.lists);
  const rawActiveId = typeof src.activeListId === 'string' ? src.activeListId : null;
  const activeListId = rawActiveId && lists.some(item => item.id === rawActiveId)
    ? rawActiveId
    : (lists[0]?.id ?? null);
  const cards = normalizeCards(src.cards);

  return {
    timerVisible: boolVal(src.timerVisible, DEFAULT_SETTINGS.timerVisible),
    infoVisible: boolVal(src.infoVisible, DEFAULT_SETTINGS.infoVisible),
    controlVisible: boolVal(src.controlVisible, DEFAULT_SETTINGS.controlVisible),
    timerFrame: boolVal(src.timerFrame, DEFAULT_SETTINGS.timerFrame),
    infoFrame: boolVal(src.infoFrame, DEFAULT_SETTINGS.infoFrame),
    controlFrame: boolVal(src.controlFrame, DEFAULT_SETTINGS.controlFrame),
    timerClickThrough: boolVal(src.timerClickThrough, DEFAULT_SETTINGS.timerClickThrough),
    timerMode: enumVal(src.timerMode, ['always', 'auto'], DEFAULT_SETTINGS.timerMode),
    numberInputMode: enumVal(src.numberInputMode, ['slide', 'numpad', 'off'], DEFAULT_SETTINGS.numberInputMode),
    slideReverse: boolVal(src.slideReverse, DEFAULT_SETTINGS.slideReverse),
    slideAcceleration: boolVal(src.slideAcceleration, DEFAULT_SETTINGS.slideAcceleration),
    slideStrength: clampNum(src.slideStrength, DEFAULT_SETTINGS.slideStrength, 10, 200),
    slideSensitivity: clampNum(src.slideSensitivity, DEFAULT_SETTINGS.slideSensitivity, 50, 200),
    snapEnabled: boolVal(src.snapEnabled, DEFAULT_SETTINGS.snapEnabled),
    bgOpacity: clampNum(src.bgOpacity, DEFAULT_SETTINGS.bgOpacity, 0, 1),
    blur: clampNum(src.blur, DEFAULT_SETTINGS.blur, 0, 20),
    scale: clampNum(src.scale, DEFAULT_SETTINGS.scale, 0.1, 3.0),
    accentColor: normalizeHexColor(src.accentColor, DEFAULT_SETTINGS.accentColor),
    panelBgColor: normalizeHexColor(src.panelBgColor, DEFAULT_SETTINGS.panelBgColor),
    textColor: normalizeHexColor(src.textColor, DEFAULT_SETTINGS.textColor),
    cloudColors: (() => {
      const raw = (src.cloudColors && typeof src.cloudColors === 'object' ? src.cloudColors : {}) as Record<string, unknown>;
      return {
        akashi: normalizeHexColor(raw.akashi, DEFAULT_CLOUD_COLORS.akashi),
        expedition: normalizeHexColor(raw.expedition, DEFAULT_CLOUD_COLORS.expedition),
        repair: normalizeHexColor(raw.repair, DEFAULT_CLOUD_COLORS.repair),
        build: normalizeHexColor(raw.build, DEFAULT_CLOUD_COLORS.build),
        fatigue: normalizeHexColor(raw.fatigue, DEFAULT_CLOUD_COLORS.fatigue),
        manual: normalizeHexColor(raw.manual, DEFAULT_CLOUD_COLORS.manual)
      };
    })(),

    cards,
    cardStacks: normalizeCardStacks(src.cardStacks, cards),
    bgmEnabled: boolVal(src.bgmEnabled, DEFAULT_SETTINGS.bgmEnabled),
    bgmHeader: strVal(src.bgmHeader, DEFAULT_SETTINGS.bgmHeader),
    bgmScrollMode: enumVal(src.bgmScrollMode, ['normal', 'circular'], DEFAULT_SETTINGS.bgmScrollMode),
    freeText: strVal(src.freeText, DEFAULT_SETTINGS.freeText),
    freeTextScrollMode: enumVal(src.freeTextScrollMode, ['normal', 'circular'], DEFAULT_SETTINGS.freeTextScrollMode),
    scrollSpeed: clampNum(src.scrollSpeed, DEFAULT_SETTINGS.scrollSpeed, 1, 100),

    lists,
    activeListId,
    listDisplayMode: enumVal(src.listDisplayMode, ['rotation', 'sortie'], DEFAULT_SETTINGS.listDisplayMode),
    listRotationSeconds: Math.round(clampNum(src.listRotationSeconds ?? DEFAULT_SETTINGS.listRotationSeconds, DEFAULT_SETTINGS.listRotationSeconds, 1, 60)),
    autoCreateMapList: boolVal(src.autoCreateMapList, DEFAULT_SETTINGS.autoCreateMapList),
    newMapListTemplate: strVal(src.newMapListTemplate, DEFAULT_SETTINGS.newMapListTemplate),
    readerSyncEnabled: boolVal(src.readerSyncEnabled, DEFAULT_SETTINGS.readerSyncEnabled),
    dropSortMode: enumVal(src.dropSortMode, ['count', 'recent'], DEFAULT_SETTINGS.dropSortMode),
    dropRecentLimit: Math.round(clampNum(src.dropRecentLimit, DEFAULT_SETTINGS.dropRecentLimit, 1, 30)),

    timerPresets: normalizePresets(src.timerPresets),
    timerNotify: boolVal(src.timerNotify, DEFAULT_SETTINGS.timerNotify),
    portSupplyInterval: clampNum(src.portSupplyInterval, DEFAULT_SETTINGS.portSupplyInterval, 1, 60),
    portSupplyAmount: clampNum(src.portSupplyAmount, DEFAULT_SETTINGS.portSupplyAmount, 1, 54),

    cloudNotifyEnabled: boolVal(src.cloudNotifyEnabled, DEFAULT_SETTINGS.cloudNotifyEnabled),
    cloudNotifyUrl: strVal(src.cloudNotifyUrl, DEFAULT_SETTINGS.cloudNotifyUrl).trim().replace(/\/+$/, ''),
    cloudDeviceName: strVal(src.cloudDeviceName, DEFAULT_SETTINGS.cloudDeviceName).trim(),
    cloudNotifyToken: strVal(src.cloudNotifyToken, DEFAULT_SETTINGS.cloudNotifyToken).trim()
  };
}

function hasChromeStorage(): boolean {
  return typeof globalThis.chrome !== 'undefined' && Boolean(globalThis.chrome?.storage?.local);
}

export function loadSettings(): Promise<OverlaySettings> {
  if (!hasChromeStorage()) {
    try {
      const raw = globalThis.localStorage?.getItem(SETTINGS_STORAGE_KEY);
      return Promise.resolve(normalizeSettings(raw ? JSON.parse(raw) : undefined));
    } catch {
      return Promise.resolve(normalizeSettings());
    }
  }
  return new Promise((resolve) => {
    chrome.storage.local.get([SETTINGS_STORAGE_KEY], (result) => {
      resolve(normalizeSettings(result?.[SETTINGS_STORAGE_KEY]));
    });
  });
}

export function saveSettings(input: Partial<OverlaySettings>): Promise<OverlaySettings> {
  const normalized = normalizeSettings(input);
  if (!hasChromeStorage()) {
    try {
      globalThis.localStorage?.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // ignore storage quota errors
    }
    return Promise.resolve(normalized);
  }
  return new Promise((resolve) => {
    chrome.storage.local.set({ [SETTINGS_STORAGE_KEY]: normalized }, () => {
      resolve(normalized);
    });
  });
}

let pendingSettingsUpdate: Promise<unknown> = Promise.resolve();

export function updateSettings(
  patch: Partial<OverlaySettings> | ((current: OverlaySettings) => Partial<OverlaySettings>)
): Promise<OverlaySettings> {
  const update = pendingSettingsUpdate.then(async () => {
    const current = await loadSettings();
    return saveSettings({ ...current, ...(typeof patch === 'function' ? patch(current) : patch) });
  });
  pendingSettingsUpdate = update.catch(() => undefined);
  return update;
}

export function subscribeSettings(listener: (next: OverlaySettings) => void): () => void {
  if (!hasChromeStorage() || !chrome.storage?.onChanged) {
    return () => {};
  }
  const handler = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string
  ) => {
    if (areaName !== 'local' || !changes[SETTINGS_STORAGE_KEY]) return;
    listener(normalizeSettings(changes[SETTINGS_STORAGE_KEY].newValue));
  };
  chrome.storage.onChanged.addListener(handler);
  return () => chrome.storage.onChanged.removeListener(handler);
}
