import type { CardConfig, CardId, CardRow, OverlaySettings } from './types.ts';

export const SETTINGS_STORAGE_KEY = 'kco_settings_v2';

export const CARD_IDS: readonly CardId[] = ['map', 'senka', 'bgm', 'list', 'text'];

export const CARD_LABELS: Record<CardId, string> = {
  map: '海域',
  senka: '戦果',
  bgm: 'BGM',
  list: 'リスト',
  text: '自由記述'
};

export function createDefaultCards(): CardConfig[] {
  return [
    { id: 'map', row: 1, flex: null },
    { id: 'senka', row: 1, flex: null },
    { id: 'bgm', row: 1, flex: 1 },
    { id: 'list', row: 2, flex: 1.4 },
    { id: 'text', row: 2, flex: 1 }
  ];
}

export const DEFAULT_SETTINGS: OverlaySettings = {
  timerVisible: true,
  infoVisible: true,
  controlVisible: true,
  timerFrame: true,
  infoFrame: true,
  controlFrame: true,
  timerClickThrough: false,
  timerMode: 'always',
  numpadEnabled: true,
  snapEnabled: true,
  bgOpacity: 0.9,
  blur: 12,
  scale: 1.0,

  cards: createDefaultCards(),
  bgmEnabled: false,
  bgmHeader: '♪',
  bgmScrollMode: 'normal',
  freeText: '',
  freeTextScrollMode: 'normal',
  customTitle: '',
  customList: '',
  scrollSpeed: 50,

  timerPresets: [10, 15, 20, 30],
  timerNotify: false,
  portSupplyInterval: 15,
  portSupplyAmount: 2,

  cloudNotifyEnabled: false,
  cloudNotifyUrl: '',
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

export function normalizeSettings(input?: Partial<OverlaySettings> | Record<string, unknown>): OverlaySettings {
  const src = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  return {
    timerVisible: boolVal(src.timerVisible, DEFAULT_SETTINGS.timerVisible),
    infoVisible: boolVal(src.infoVisible, DEFAULT_SETTINGS.infoVisible),
    controlVisible: boolVal(src.controlVisible, DEFAULT_SETTINGS.controlVisible),
    timerFrame: boolVal(src.timerFrame, DEFAULT_SETTINGS.timerFrame),
    infoFrame: boolVal(src.infoFrame, DEFAULT_SETTINGS.infoFrame),
    controlFrame: boolVal(src.controlFrame, DEFAULT_SETTINGS.controlFrame),
    timerClickThrough: boolVal(src.timerClickThrough, DEFAULT_SETTINGS.timerClickThrough),
    timerMode: enumVal(src.timerMode, ['always', 'auto'], DEFAULT_SETTINGS.timerMode),
    numpadEnabled: boolVal(src.numpadEnabled, DEFAULT_SETTINGS.numpadEnabled),
    snapEnabled: boolVal(src.snapEnabled, DEFAULT_SETTINGS.snapEnabled),
    bgOpacity: clampNum(src.bgOpacity, DEFAULT_SETTINGS.bgOpacity, 0, 1),
    blur: clampNum(src.blur, DEFAULT_SETTINGS.blur, 0, 20),
    scale: clampNum(src.scale, DEFAULT_SETTINGS.scale, 0.5, 1.5),

    cards: normalizeCards(src.cards),
    bgmEnabled: boolVal(src.bgmEnabled, DEFAULT_SETTINGS.bgmEnabled),
    bgmHeader: strVal(src.bgmHeader, DEFAULT_SETTINGS.bgmHeader),
    bgmScrollMode: enumVal(src.bgmScrollMode, ['normal', 'circular'], DEFAULT_SETTINGS.bgmScrollMode),
    freeText: strVal(src.freeText, DEFAULT_SETTINGS.freeText),
    freeTextScrollMode: enumVal(src.freeTextScrollMode, ['normal', 'circular'], DEFAULT_SETTINGS.freeTextScrollMode),
    customTitle: strVal(src.customTitle, DEFAULT_SETTINGS.customTitle),
    customList: strVal(src.customList, DEFAULT_SETTINGS.customList),
    scrollSpeed: clampNum(src.scrollSpeed, DEFAULT_SETTINGS.scrollSpeed, 1, 100),

    timerPresets: normalizePresets(src.timerPresets),
    timerNotify: boolVal(src.timerNotify, DEFAULT_SETTINGS.timerNotify),
    portSupplyInterval: clampNum(src.portSupplyInterval, DEFAULT_SETTINGS.portSupplyInterval, 1, 60),
    portSupplyAmount: clampNum(src.portSupplyAmount, DEFAULT_SETTINGS.portSupplyAmount, 1, 54),

    cloudNotifyEnabled: boolVal(src.cloudNotifyEnabled, DEFAULT_SETTINGS.cloudNotifyEnabled),
    cloudNotifyUrl: strVal(src.cloudNotifyUrl, DEFAULT_SETTINGS.cloudNotifyUrl).trim().replace(/\/+$/, ''),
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

export async function updateSettings(patch: Partial<OverlaySettings>): Promise<OverlaySettings> {
  const current = await loadSettings();
  return saveSettings({ ...current, ...patch });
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
