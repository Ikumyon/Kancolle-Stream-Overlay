export type CardId = 'map' | 'senka' | 'bgm' | 'list' | 'text';
export type CardRow = 0 | 1 | 2 | 3;

export interface CardConfig {
  id: CardId;
  row: CardRow;
  /** null = 内容幅に自動フィット, number = 相対 flex 比率 */
  flex: number | null;
}

export type ScrollMode = 'normal' | 'circular';
export type TimerMode = 'always' | 'auto';
export type Difficulty = 'kou' | 'otsu' | 'hei' | 'tei' | 'none';
export type MapStatus = 'gimmick' | 'chip' | 'last' | 'farm' | 'none';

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
  numpadEnabled: boolean;
  snapEnabled: boolean;
  bgOpacity: number; // 0 - 1
  blur: number; // 0 - 20
  scale: number; // 0.5 - 1.5

  // 情報カード
  cards: CardConfig[];
  bgmEnabled: boolean;
  bgmHeader: string;
  bgmScrollMode: ScrollMode;
  freeText: string;
  freeTextScrollMode: ScrollMode;
  customTitle: string;
  customList: string;
  scrollSpeed: number; // 1 - 100

  // タイマー・疲労回復
  timerPresets: [number | null, number | null, number | null, number | null];
  timerNotify: boolean;
  portSupplyInterval: number;
  portSupplyAmount: number;

  // Cloudflare (kancolle-notify)
  cloudNotifyEnabled: boolean;
  cloudNotifyUrl: string;
  cloudNotifyToken: string;
}

export interface PageState {
  isEvent: boolean;
  mapMajor: string;
  mapMinor: string;
  diff: Difficulty;
  status: MapStatus;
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
  slot?: number | string;
  state?: string;
  endAt: number;
  notifyAt?: number;
}

export interface NowPlayingData {
  title?: string;
  [key: string]: unknown;
}
