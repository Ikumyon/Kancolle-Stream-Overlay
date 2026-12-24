import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteManualCloudTimer, postManualCloudTimer } from '../../shared/cloudApi.ts';
import {
  formatClockHHMM,
  formatCountdown,
  getCloudTargetTime,
  getCloudTimerTitle
} from '../../shared/timerLogic.ts';
import type { CloudTimerItem, OverlaySettings } from '../../shared/types.ts';

export type TimerRunState = 'idle' | 'running' | 'complete';

export interface TimerEngineState {
  runState: TimerRunState;
  countdownText: string;
  endTimeText: string;
  statusLabel: string;
  progress: number;
  cloudWarning: string;
  dismissCloudWarning: () => void;
  selectedCloudTimer: CloudTimerItem | null;
  startMinutes: (minutes: number, label?: string) => void;
  selectCloudTimer: (item: CloudTimerItem) => void;
  stopTimer: () => void;
}

export function useTimerEngine(settings: OverlaySettings): TimerEngineState {
  const [runState, setRunState] = useState<TimerRunState>('idle');
  const [countdownText, setCountdownText] = useState<string>('00:00');
  const [endTimeText, setEndTimeText] = useState<string>('--:--');
  const [statusLabel, setStatusLabel] = useState<string>('待機中');
  const [progress, setProgress] = useState<number>(0);
  const [cloudWarning, setCloudWarning] = useState('');
  const reservation = useRef<{ url: string; created?: Promise<boolean> } | null>(null);
  const [selectedCloudTimer, setSelectedCloudTimer] = useState<CloudTimerItem | null>(null);

  const startAtRef = useRef<number | null>(null);
  const endAtRef = useRef<number | null>(null);
  const completeTextRef = useRef<string>('回復完了');
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const settingsRef = useRef<OverlaySettings>(settings);
  settingsRef.current = settings;
  const selectedCloudRef = useRef<CloudTimerItem | null>(null);
  selectedCloudRef.current = selectedCloudTimer;

  const clearTick = useCallback(() => {
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const startWithEndTime = useCallback(
    (endAt: number, label: string, completeText: string, startAt = Date.now()) => {
      clearTick();
      startAtRef.current = startAt;
      endAtRef.current = endAt;
      completeTextRef.current = completeText;
      setRunState('running');
      setStatusLabel(label);
      setEndTimeText(`${formatClockHHMM(endAt)} 終了`);

      const tick = () => {
        if (endAtRef.current === null) return;
        const now = Date.now();
        const remainingSeconds = Math.ceil((endAtRef.current - now) / 1000);
        if (remainingSeconds <= 0) {
          clearTick();
          startAtRef.current = null;
          endAtRef.current = null;
          setRunState('complete');
          setCountdownText('00:00');
          setEndTimeText(completeTextRef.current);
          setStatusLabel('完了');
          setProgress(0);
          setSelectedCloudTimer(null);
          if (
            settingsRef.current.timerNotify &&
            typeof globalThis.chrome !== 'undefined' &&
            chrome.runtime?.sendMessage
          ) {
            chrome.runtime.sendMessage({ type: 'NOTIFY_TIMER_END' });
          }
          return;
        }
        const totalMs = Math.max(1, endAtRef.current - (startAtRef.current ?? now));
        const pct = Math.max(0, Math.min(100, ((endAtRef.current - now) / totalMs) * 100));
        setProgress(pct);
        setCountdownText(formatCountdown(remainingSeconds));
      };

      tick();
      intervalRef.current = setInterval(tick, 250);
    },
    [clearTick]
  );

  const startMinutes = useCallback(
    (minutes: number, label = '疲労回復') => {
      if (!Number.isFinite(minutes) || minutes <= 0) return;
      const endAt = Date.now() + minutes * 60000;
      startWithEndTime(endAt, label, '回復完了');

      const cur = settingsRef.current;
      reservation.current = null;
      if (cur.cloudNotifyEnabled && cur.cloudNotifyUrl && cur.cloudNotifyToken) {
        const requestId = `overlay-${Date.now()}`;
        const manualItem: CloudTimerItem = {
          id: `manual:${requestId}`,
          requestId,
          kind: 'manual',
          name: label,
          endAt
        };
        setSelectedCloudTimer(manualItem);
        const created = postManualCloudTimer(
          {
            enabled: cur.cloudNotifyEnabled,
            url: cur.cloudNotifyUrl,
            token: cur.cloudNotifyToken
          },
          requestId,
          label,
          endAt
        ).then(result => {
          if (!result.ok) {
            setCloudWarning(`クラウド予約を確認できません。外部通知が届かない可能性があります。\n${result.error}`);
            if (result.status && result.status < 500) {
              setSelectedCloudTimer(item => item === manualItem ? null : item);
              return false;
            }
          }
          // 通信が途切れた場合はサーバー側に予約が残っている可能性がある。
          return true;
        });
        reservation.current = { url: cur.cloudNotifyUrl, created };
      } else {
        setSelectedCloudTimer(null);
        if (cur.cloudNotifyEnabled) setCloudWarning('外部通知を利用するには設定から端末を登録してください。');
      }
    },
    [startWithEndTime]
  );

  const selectCloudTimer = useCallback(
    (item: CloudTimerItem) => {
      const normalized: CloudTimerItem = { ...item };
      if (normalized.kind === 'manual' && !normalized.requestId && normalized.id.startsWith('manual:')) {
        normalized.requestId = normalized.id.replace('manual:', '');
      }
      reservation.current = { url: settingsRef.current.cloudNotifyUrl };
      setSelectedCloudTimer(normalized);
      const targetTime = getCloudTargetTime(normalized);
      const title = getCloudTimerTitle(normalized);
      const completeMsg = normalized.kind === 'fatigue' || normalized.kind === 'manual' ? '回復完了' : '完了';
      startWithEndTime(targetTime, title, completeMsg);
    },
    [startWithEndTime]
  );

  const stopTimer = useCallback(() => {
    clearTick();
    startAtRef.current = null;
    endAtRef.current = null;
    setRunState('idle');
    setCountdownText('00:00');
    setEndTimeText('--:--');
    setStatusLabel('待機中');
    setProgress(0);

    // 停止時の安全分岐: 手動タイマーのみクラウド削除、遠征・入渠等はローカル解除のみ
    const active = selectedCloudRef.current;
    const source = reservation.current;
    reservation.current = null;
    if (active?.kind === 'manual' && active.requestId && source) {
      const requestId = active.requestId;
      // ローカル停止は即時に反映し、取消だけは作成応答を待つ。
      void (async () => {
        if (source.created && !(await source.created)) return;
        const cur = settingsRef.current;
        const result = source.url === cur.cloudNotifyUrl
          ? await deleteManualCloudTimer({
              enabled: cur.cloudNotifyEnabled,
              url: cur.cloudNotifyUrl,
              token: cur.cloudNotifyToken
            }, requestId)
          : { ok: false, error: '接続先が変更されています' };
        if (!result.ok) {
          setCloudWarning(`クラウド予約の取消を確認できません。外部通知が届く可能性があります。\n${result.error}`);
        }
      })();
    }
    setSelectedCloudTimer(null);
  }, [clearTick]);

  useEffect(() => {
    return () => clearTick();
  }, [clearTick]);

  return {
    runState,
    countdownText,
    endTimeText,
    statusLabel,
    progress,
    cloudWarning,
    dismissCloudWarning: () => setCloudWarning(''),
    selectedCloudTimer,
    startMinutes,
    selectCloudTimer,
    stopTimer
  };
}
