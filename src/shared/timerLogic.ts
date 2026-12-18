import type { CloudTimerItem } from './types.ts';

export interface RecoveryOptions {
  portSupplyOn?: boolean;
  interval?: number;
  amount?: number;
}

export function calculateRecoveryMinutes(
  current: number,
  target: number,
  options: RecoveryOptions = {}
): number {
  if (!Number.isFinite(current) || !Number.isFinite(target) || target <= current) return 0;

  const portSupplyOn = options.portSupplyOn === true;
  const interval = Math.max(1, Number(options.interval) || 15);
  const amount = Math.max(1, Number(options.amount) || 2);
  let minutes = 0;
  let value = current;

  while (value < target && minutes < 60) {
    minutes += 3;
    if (value < 49) value = Math.min(value + 3, 49);
    if (portSupplyOn && minutes % interval === 0) {
      value = Math.min(value + amount, 54);
    }
  }
  return value >= target ? minutes : 0;
}

export function formatCountdown(remainingSeconds: number): string {
  const clamped = Math.max(0, Math.floor(remainingSeconds));
  const totalMinutes = Math.floor(clamped / 60);
  const secondsPart = String(clamped % 60).padStart(2, '0');
  if (totalMinutes >= 60) {
    const hoursPart = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
    const minutesPart = String(totalMinutes % 60).padStart(2, '0');
    return `${hoursPart}:${minutesPart}:${secondsPart}`;
  }
  return `${String(totalMinutes).padStart(2, '0')}:${secondsPart}`;
}

export function formatClockHHMM(timestamp: number): string {
  const d = new Date(timestamp);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function getCloudTargetTime(t: CloudTimerItem): number {
  return Number.isSafeInteger(t.notifyAt) ? (t.notifyAt as number) : t.endAt;
}

export type CloudTimerKindKey =
  | 'expedition'
  | 'repair'
  | 'akashi'
  | 'build'
  | 'fatigue'
  | 'manual'
  | 'other';

export interface CloudTimerDisplayParts {
  kindKey: CloudTimerKindKey;
  kindLabel: string;
  name: string;
  endTime: string;
  remaining: string;
}

export function getCloudTimerParts(t: CloudTimerItem, now = Date.now()): CloudTimerDisplayParts {
  const targetTime = getCloudTargetTime(t);
  const remainingSec = Math.max(0, Math.ceil((targetTime - now) / 1000));
  const endTime = formatClockHHMM(targetTime);

  let remaining: string;
  if (remainingSec >= 3600) {
    const h = Math.floor(remainingSec / 3600);
    const m = Math.floor((remainingSec % 3600) / 60);
    remaining = `残り${h}時間${m}分`;
  } else {
    const m = Math.floor(remainingSec / 60);
    const s = remainingSec % 60;
    remaining = `残り${m}分${s}秒`;
  }

  let kindKey: CloudTimerKindKey = 'other';
  let kindLabel = '他';
  let name = t.name || 'タイマー';
  if (t.kind === 'expedition') {
    kindKey = 'expedition';
    kindLabel = '遠征';
    name = t.name || `第${t.slot ?? ''}艦隊`;
  } else if (t.kind === 'repair') {
    kindKey = 'repair';
    kindLabel = '入渠';
    name = t.name || `第${t.slot ?? ''}ドック`;
  } else if (t.kind === 'akashi') {
    kindKey = 'akashi';
    kindLabel = '泊地';
    name = t.name || '泊地修理';
  } else if (t.kind === 'build') {
    kindKey = 'build';
    kindLabel = '建造';
    name = t.name || '建造';
  } else if (t.kind === 'fatigue') {
    kindKey = 'fatigue';
    kindLabel = '疲労';
    name = t.name || '疲労回復';
  } else if (t.kind === 'manual') {
    kindKey = 'manual';
    kindLabel = '指定';
    name = t.name || 'タイマー';
  }

  return { kindKey, kindLabel, name, endTime, remaining };
}

export function getCloudTimerLabel(t: CloudTimerItem, now = Date.now()): string {
  const parts = getCloudTimerParts(t, now);
  return `[${parts.kindLabel}] ${parts.name} ${parts.endTime} (${parts.remaining})`;
}

export function getCloudTimerTitle(t: CloudTimerItem): string {
  if (t.kind === 'expedition') return t.name ? `遠征: ${t.name}` : '遠征中';
  if (t.kind === 'repair') return t.name ? `入渠: ${t.name}` : '入渠中';
  if (t.kind === 'akashi') return '泊地修理中';
  if (t.kind === 'build') return '建造中';
  if (t.kind === 'fatigue') return '疲労回復中';
  return t.name || '疲労抜き中';
}
