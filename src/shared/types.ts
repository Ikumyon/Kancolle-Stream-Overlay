export type CardId = 'map' | 'senka' | 'bgm' | 'list' | 'text' | 'drop';
export type CardRow = 0 | 1 | 2 | 3;

export type DropSortMode = 'count' | 'recent';

export interface DropRecord {
  ship: string;
  at: number;
}

export type ListDisplayMode = 'rotation' | 'sortie';

export interface ListPageData {
  id: string;
  rawTitle: string;
  mapKey: string | null;
  title: string;
  list: string;
  drops: DropRecord[];
}

export type ReaderGameEvent =
  | { id: string; kind: 'sortieStart'; mapLabel: string; mapAreaId: number; mapNo: number; at: number }
  | { id: string; kind: 'nodeReached'; mapLabel: string; edgeId: number; nodeName: string | null; isBoss: boolean; at: number }
  | { id: string; kind: 'bossReached'; mapLabel: string; at: number }
  | {
      id: string;
      kind: 'battleResult';
      mapLabel: string;
      isBoss: boolean;
      winRank: string;
      dropShipName: string;
      at: number;
    }
  | { id: string; kind: 'retreat'; mapLabel: string; at: number }
  | { id: string; kind: 'bucket'; mapLabel: string; at: number };

export interface CardConfig {
  id: CardId;
  row: CardRow;
  /** null = 内容幅に自動フィット, number = 相対 flex 比率 */
  flex: number | null;
}

export const CARD_STACK_EFFECT_LABELS = {
  fade: 'フェード',
  flip: '横フリップ',
  'flip-vertical': '縦フリップ',
  'slide-horizontal': '横スライド',
  'slide-vertical': '縦スライド',
  'stretch-vertical': '縦伸び',
  'flip-3d': '3Dフリップ',
  'split-flap': 'パタパタ',
  none: '演出なし'
} as const;

export type CardStackEffect = keyof typeof CARD_STACK_EFFECT_LABELS;

export interface CardStack {
  id: string;
  members: CardId[];
  intervalSeconds: number;
  effect: CardStackEffect;
  autoWidth: number | null;
}

export type ScrollMode = 'normal' | 'circular';
export type TimerMode = 'always' | 'auto';
export type Difficulty = 'kou' | 'otsu' | 'hei' | 'tei' | 'none';
export type MapStatus = 'gimmick' | 'chip' | 'last' | 'farm' | 'none';
export type GaugeType = 'combat' | 'transport' | 'none';

export interface CloudKindColors {
  akashi: string;
  expedition: string;
  repair: string;
  build: string;
  fatigue: string;
  manual: string;
}

export interface OverlaySettings {
  // パネル表示・外観
  timerVisible: boolean;
  infoVisible: boolean;
  controlVisible: boolean;
  timerFrame: boolean;
  infoFrame: boolean;
  controlFrame: boolean;
  timerClickThrough: boolean;
  timerMode: TimerMode;
  numberInputMode: 'slide' | 'numpad' | 'off';
  slideReverse: boolean;
  slideAcceleration: boolean;
  slideStrength: number;
  slideSensitivity: number;
  snapEnabled: boolean;
  bgOpacity: number; // 0 - 1
  blur: number; // 0 - 20
  scale: number; // 0.5 - 1.5
  accentColor: string; // #rrggbb
  panelBgColor: string; // #rrggbb
  textColor: string; // #rrggbb
  cloudColors: CloudKindColors;

  // 情報カード
  cards: CardConfig[];
  cardStacks: CardStack[];
  bgmEnabled: boolean;
  bgmHeader: string;
  bgmScrollMode: ScrollMode;
  freeText: string;
  freeTextScrollMode: ScrollMode;
  scrollSpeed: number; // 1 - 100

  // リスト管理・表示モード・リーダー自動連携・ドロップ記録
  lists: ListPageData[];
  activeListId: string | null;
  listDisplayMode: ListDisplayMode;
  listRotationSeconds: number;
  autoCreateMapList: boolean;
  newMapListTemplate: string;
  readerSyncEnabled: boolean;
  dropSortMode: DropSortMode;
  dropRecentLimit: number;

  // タイマー・疲労回復
  timerPresets: [number | null, number | null, number | null, number | null];
  timerNotify: boolean;
  portSupplyInterval: number;
  portSupplyAmount: number;

  // Cloudflare (kancolle-notify)
  cloudNotifyEnabled: boolean;
  cloudNotifyUrl: string;
  cloudDeviceName: string;
  cloudNotifyToken: string;
}

export interface PageState {
  isEvent: boolean;
  mapMajor: string;
  mapMinor: string;
  mapSub: string;
  diff: Difficulty;
  status: MapStatus;
  gaugeType: GaugeType;
  portSupplyOn: boolean;
}

export interface PanelPosition {
  left: number;
  top: number;
  width?: number;
  height?: number;
}

export type PanelId = 'timer' | 'info' | 'control';

export type WindowLayout = Partial<Record<PanelId, PanelPosition>>;

export type CloudTimerKind =
  | 'expedition'
  | 'repair'
  | 'akashi'
  | 'build'
  | 'fatigue'
  | 'manual'
  | string;

export interface CloudTimerItem {
  id: string;
  requestId?: string;
  kind: CloudTimerKind;
  name?: string;
  slot?: number | string | null;
  state?: string;
  endAt: number;
  notifyAt?: number | null;
}

export interface NowPlayingData {
  title?: string;
  [key: string]: unknown;
}
