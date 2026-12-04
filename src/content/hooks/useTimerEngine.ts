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
  const [selectedCloudTimer, setSelectedCloudTimer] = useState<CloudTimerItem | null>(null);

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
    (endAt: number, label: string, completeText: string) => {
      clearTick();
      endAtRef.current = endAt;
      completeTextRef.current = completeText;
      setRunState('running');
      setStatusLabel(label);
      setEndTimeText(`終了時刻は ${formatClockHHMM(endAt)}`);

      const tick = () => {
        if (endAtRef.current === null) return;
        const remainingSeconds = Math.ceil((endAtRef.current - Date.now()) / 1000);
        if (remainingSeconds <= 0) {
          clearTick();
          endAtRef.current = null;
          setRunState('complete');
          setCountdownText('00:00');
          setEndTimeText(completeTextRef.current);
          setStatusLabel('完了');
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
      if (cur.cloudNotifyEnabled && cur.cloudNotifyUrl) {
        const requestId = `overlay-${Date.now()}`;
        const manualItem: CloudTimerItem = {
          id: `manual:${requestId}`,
          requestId,
          kind: 'manual',
          name: label,
          endAt
        };
        setSelectedCloudTimer(manualItem);
        void postManualCloudTimer(
          {
            enabled: cur.cloudNotifyEnabled,
            url: cur.cloudNotifyUrl,
            token: cur.cloudNotifyToken
          },
          requestId,
          label,
          endAt
        );
      } else {
        setSelectedCloudTimer(null);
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
    endAtRef.current = null;
    setRunState('idle');
    setCountdownText('00:00');
    setEndTimeText('--:--');
    setStatusLabel('待機中');

    // 停止時の安全分岐: 手動タイマーのみクラウド削除、遠征・入渠等はローカル解除のみ
    const active = selectedCloudRef.current;
    const cur = settingsRef.current;
    if (active && active.kind === 'manual' && active.requestId && cur.cloudNotifyEnabled && cur.cloudNotifyUrl) {
      void deleteManualCloudTimer(
        {
          enabled: cur.cloudNotifyEnabled,
          url: cur.cloudNotifyUrl,
          token: cur.cloudNotifyToken
        },
        active.requestId
      );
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
    selectedCloudTimer,
    startMinutes,
    selectCloudTimer,
    stopTimer
  };
}
