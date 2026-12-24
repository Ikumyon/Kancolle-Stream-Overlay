import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { IconClose } from '../shared/Icons.tsx';
import { applyListTagTap } from '../shared/listParser.ts';
import { applyReaderEventToSettings } from '../shared/readerEvents.ts';
import type { CardLayoutUpdate } from '../shared/cardLayout.ts';
import {
  buildThemeCssVars,
  DEFAULT_SETTINGS,
  loadSettings,
  subscribeSettings,
  updateSettings
} from '../shared/settings.ts';
import {
  clampPosition,
  clearWindowLayout,
  loadPageState,
  loadWindowLayout,
  savePageState,
  saveWindowLayout
} from '../shared/storage.ts';
import type {
  OverlaySettings,
  PageState,
  PanelId,
  ReaderGameEvent,
  WindowLayout
} from '../shared/types.ts';
import { ControlPanel } from './components/ControlPanel.tsx';
import { InfoPanel } from './components/InfoPanel.tsx';
import { TimerPanel } from './components/TimerPanel.tsx';
import { useMediaFeeds } from './hooks/useMediaFeeds.ts';
import { useTimerEngine } from './hooks/useTimerEngine.ts';

const PANEL_BASE_SCALE = 2.0;

function getDefaultLayout(): Required<WindowLayout> {
  return {
    timer: { left: 20, top: 20, width: 232, height: 94 },
    info: { left: 20, top: 130, width: 640 },
    control: { left: 20, top: Math.max(20, window.innerHeight - 110) }
  };
}

function mergeWithDefaults(saved: WindowLayout): Required<WindowLayout> {
  const def = getDefaultLayout();
  return {
    timer: { ...def.timer, ...saved.timer },
    info: { ...def.info, ...saved.info },
    control: { ...def.control, ...saved.control }
  };
}

export function OverlayApp() {
  const [settings, setSettings] = useState<OverlaySettings>(DEFAULT_SETTINGS);
  const [pageState, setPageState] = useState<PageState>(() => loadPageState());
  const [layout, setLayout] = useState<Required<WindowLayout>>(() =>
    mergeWithDefaults(loadWindowLayout())
  );
  const [viewport, setViewport] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight
  }));
  const [isEditingInfo, setIsEditingInfo] = useState(false);
  const processedEventIdsRef = useRef<Set<string>>(new Set());
  const processedEventQueueRef = useRef<string[]>([]);
  const panelScale = settings.scale * PANEL_BASE_SCALE;

  // 初期設定ロード＆リアルタイム同期
  useEffect(() => {
    void loadSettings().then((loaded) => setSettings(loaded));
    return subscribeSettings((next) => setSettings(next));
  }, []);

  // 表示時だけ画面内へ補正し、保存する座標は維持する。
  useEffect(() => {
    const updateViewport = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', updateViewport);
    updateViewport();
    return () => window.removeEventListener('resize', updateViewport);
  }, []);

  // Popup からのメッセージ受信（位置リセット・情報パネル編集モード切替）
  useEffect(() => {
    if (typeof globalThis.chrome === 'undefined' || !chrome.runtime?.onMessage) return;
    const handler = (message: { type?: string }) => {
      if (message?.type === 'RESET_POSITION') {
        clearWindowLayout();
        const reset: Required<WindowLayout> = {
          timer: {
            left: Math.max(0, Math.round((window.innerWidth - 232 * panelScale) / 2)),
            top: Math.max(0, Math.round((window.innerHeight - 94 * panelScale) / 2) - 90),
            width: 232,
            height: 94
          },
          info: {
            left: Math.max(0, Math.round((window.innerWidth - 640 * panelScale) / 2)),
            top: Math.max(0, Math.round((window.innerHeight - 128 * panelScale) / 2)),
            width: 640
          },
          control: {
            left: Math.max(0, Math.round((window.innerWidth - 520 * panelScale) / 2)),
            top: Math.max(0, Math.round((window.innerHeight - 96 * panelScale) / 2) + 120)
          }
        };
        setLayout(reset);
        saveWindowLayout(reset);
      } else if (message?.type === 'TOGGLE_INFO_EDIT') {
        setIsEditingInfo((prev) => !prev);
      }
    };
    chrome.runtime.onMessage.addListener(handler);
    return () => chrome.runtime.onMessage.removeListener(handler);
  }, [panelScale]);

  const timer = useTimerEngine(settings);
  const { bgmText, senkaText } = useMediaFeeds(settings.bgmEnabled);

  const handleUpdatePageState = useCallback((patch: Partial<PageState>) => {
    setPageState((prev) => {
      const next = { ...prev, ...patch };
      savePageState(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const data = event.data as
        | { source?: string; type?: string; mapAreaId?: number; mapNo?: number }
        | undefined;
      if (data?.source !== 'kco-reader' || data.type !== 'map') return;

      const { mapAreaId, mapNo } = data;
      if (typeof mapAreaId !== 'number' || typeof mapNo !== 'number' || mapAreaId <= 0 || mapNo <= 0) {
        return;
      }

      const patch: Partial<PageState> =
        mapAreaId >= 10
          ? { isEvent: true, mapMajor: String(mapNo) }
          : { isEvent: false, mapMajor: String(mapAreaId), mapMinor: String(mapNo) };

      handleUpdatePageState(patch);
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [handleUpdatePageState]);

  useEffect(() => {
    const onReaderEvent = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const data = event.data as
        | { source?: string; type?: string; version?: number; event?: ReaderGameEvent }
        | undefined;
      if (data?.source !== 'kco-reader' || data?.type !== 'event' || data?.version !== 1) return;
      const gameEvent = data.event;
      if (!gameEvent || typeof gameEvent.id !== 'string' || !gameEvent.id) return;

      if (processedEventIdsRef.current.has(gameEvent.id)) return;
      processedEventIdsRef.current.add(gameEvent.id);
      processedEventQueueRef.current.push(gameEvent.id);
      if (processedEventQueueRef.current.length > 200) {
        const oldest = processedEventQueueRef.current.shift();
        if (oldest) processedEventIdsRef.current.delete(oldest);
      }

      void updateSettings((current) => applyReaderEventToSettings(current, gameEvent)).then(setSettings);
    };

    window.addEventListener('message', onReaderEvent);
    return () => window.removeEventListener('message', onReaderEvent);
  }, []);

  const updatePanelPos = useCallback((id: PanelId, left: number, top: number, persist: boolean) => {
    setLayout((prev) => {
      const next: Required<WindowLayout> = {
        ...prev,
        [id]: { ...prev[id], left, top }
      };
      if (persist) saveWindowLayout(next);
      return next;
    });
  }, []);

  const updateTimerSize = useCallback((width: number, height: number, persist: boolean) => {
    setLayout((prev) => {
      const next: Required<WindowLayout> = {
        ...prev,
        timer: { ...prev.timer, width, height }
      };
      if (persist) saveWindowLayout(next);
      return next;
    });
  }, []);

  const updateInfoWidth = useCallback((width: number, persist: boolean) => {
    setLayout((prev) => {
      const next: Required<WindowLayout> = {
        ...prev,
        info: { ...prev.info, width }
      };
      if (persist) saveWindowLayout(next);
      return next;
    });
  }, []);

  const handleUpdateCards = useCallback(({ cards, cardStacks }: CardLayoutUpdate) => {
    const patch = cardStacks ? { cards, cardStacks } : { cards };
    setSettings((prev) => ({ ...prev, ...patch }));
    void updateSettings((current) => {
      if (!cardStacks) return patch;
      const savedStacks = new Map(current.cardStacks.map(stack => [stack.id, stack]));
      return {
        cards,
        cardStacks: cardStacks.map(stack => {
          const saved = savedStacks.get(stack.id);
          return saved ? { ...stack, intervalSeconds: saved.intervalSeconds, effect: saved.effect } : stack;
        })
      };
    });
  }, []);

  const handleUpdateList = useCallback((listId: string, itemIndex: number) => {
    void updateSettings((prev) => {
      const idx = prev.lists.findIndex(item => item.id === listId);
      if (idx < 0) return {};
      const nextList = applyListTagTap(prev.lists[idx].list, itemIndex);
      const lists = prev.lists.map((item, i) => (i === idx ? { ...item, list: nextList } : item));
      return { lists };
    }).then(setSettings);
  }, []);

  const handleToggleSnap = useCallback(() => {
    setSettings((prev) => {
      const nextSnap = !prev.snapEnabled;
      void updateSettings({ snapEnabled: nextSnap });
      return { ...prev, snapEnabled: nextSnap };
    });
  }, []);

  const timerVisible =
    settings.timerVisible &&
    (settings.timerMode === 'always' || timer.runState === 'running');

  const getDisplayPosition = (id: PanelId, width: number, height: number) =>
    clampPosition(
      layout[id].left,
      layout[id].top,
      width * panelScale,
      height * panelScale,
      viewport.width,
      viewport.height
    );

  const rootStyle = {
    '--kco-panel-alpha': String(settings.bgOpacity),
    '--kco-panel-blur': `${settings.blur}px`,
    '--kco-scale': String(panelScale),
    ...buildThemeCssVars(settings)
  } as CSSProperties;

  const handleTimerMove = useCallback((l: number, t: number) => updatePanelPos('timer', l, t, false), [updatePanelPos]);
  const handleTimerEnd = useCallback((l: number, t: number) => updatePanelPos('timer', l, t, true), [updatePanelPos]);
  const handleTimerResizeChange = useCallback((w: number, h: number) => updateTimerSize(w, h, false), [updateTimerSize]);
  const handleTimerResizeEnd = useCallback((w: number, h: number) => updateTimerSize(w, h, true), [updateTimerSize]);
  const handleToggleEdit = useCallback(() => setIsEditingInfo((v) => !v), []);
  const handleInfoMove = useCallback((l: number, t: number) => updatePanelPos('info', l, t, false), [updatePanelPos]);
  const handleInfoEnd = useCallback((l: number, t: number) => updatePanelPos('info', l, t, true), [updatePanelPos]);
  const handleInfoResizeChange = useCallback((w: number) => updateInfoWidth(w, false), [updateInfoWidth]);
  const handleInfoResizeEnd = useCallback((w: number) => updateInfoWidth(w, true), [updateInfoWidth]);
  const handleControlMove = useCallback((l: number, t: number) => updatePanelPos('control', l, t, false), [updatePanelPos]);
  const handleControlEnd = useCallback((l: number, t: number) => updatePanelPos('control', l, t, true), [updatePanelPos]);

  return (
    <div className="kco-overlay-root" style={rootStyle}>
      {timer.cloudWarning && (
        <div className="kco-cloud-warning" role="alert">
          {timer.cloudWarning}
          <button type="button" aria-label="警告を閉じる" onClick={timer.dismissCloudWarning}>
            <IconClose size={14} />
          </button>
        </div>
      )}
      <TimerPanel
        visible={timerVisible}
        frame={settings.timerFrame}
        clickThrough={settings.timerClickThrough}
        scale={panelScale}
        {...getDisplayPosition('timer', layout.timer.width ?? 232, layout.timer.height ?? 94)}
        width={layout.timer.width ?? 232}
        height={layout.timer.height ?? 94}
        timer={timer}
        onPositionMove={handleTimerMove}
        onPositionEnd={handleTimerEnd}
        onResizeChange={handleTimerResizeChange}
        onResizeEnd={handleTimerResizeEnd}
      />

      <InfoPanel
        visible={settings.infoVisible}
        frame={settings.infoFrame}
        scale={panelScale}
        {...getDisplayPosition('info', layout.info.width ?? 640, 140)}
        width={layout.info.width ?? 640}
        isEditing={isEditingInfo}
        settings={settings}
        pageState={pageState}
        bgmText={bgmText}
        senkaText={senkaText}
        onToggleEdit={handleToggleEdit}
        onToggleSnap={handleToggleSnap}
        onUpdateCards={handleUpdateCards}
        onUpdateList={handleUpdateList}
        onPositionMove={handleInfoMove}
        onPositionEnd={handleInfoEnd}
        onResizeChange={handleInfoResizeChange}
        onResizeEnd={handleInfoResizeEnd}
      />

      <ControlPanel
        visible={settings.controlVisible}
        frame={settings.controlFrame}
        scale={panelScale}
        {...getDisplayPosition('control', 520, 96)}
        settings={settings}
        pageState={pageState}
        timer={timer}
        onUpdatePageState={handleUpdatePageState}
        onPositionMove={handleControlMove}
        onPositionEnd={handleControlEnd}
      />
    </div>
  );
}
