import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import {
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
  CardConfig,
  OverlaySettings,
  PageState,
  PanelId,
  WindowLayout
} from '../shared/types.ts';
import { ControlPanel } from './components/ControlPanel.tsx';
import { InfoPanel } from './components/InfoPanel.tsx';
import { TimerPanel } from './components/TimerPanel.tsx';
import { useMediaFeeds } from './hooks/useMediaFeeds.ts';
import { useTimerEngine } from './hooks/useTimerEngine.ts';

function getDefaultLayout(): Required<WindowLayout> {
  return {
    timer: { left: 20, top: 20, width: 240, height: 116 },
    info: { left: 20, top: 152, width: 640 },
    control: { left: 20, top: Math.max(20, window.innerHeight - 132) }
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
  const [isEditingInfo, setIsEditingInfo] = useState(false);

  // 初期設定ロード＆リアルタイム同期
  useEffect(() => {
    void loadSettings().then((loaded) => setSettings(loaded));
    return subscribeSettings((next) => setSettings(next));
  }, []);

  // 画面リサイズ時に全パネルを画面内へ補正
  useEffect(() => {
    const clampAll = () => {
      setLayout((prev) => {
        const next: Required<WindowLayout> = {
          timer: {
            ...prev.timer,
            ...clampPosition(
              prev.timer.left,
              prev.timer.top,
              (prev.timer.width ?? 240) * settings.scale,
              (prev.timer.height ?? 116) * settings.scale,
              window.innerWidth,
              window.innerHeight
            )
          },
          info: {
            ...prev.info,
            ...clampPosition(
              prev.info.left,
              prev.info.top,
              (prev.info.width ?? 640) * settings.scale,
              140 * settings.scale,
              window.innerWidth,
              window.innerHeight
            )
          },
          control: {
            ...prev.control,
            ...clampPosition(
              prev.control.left,
              prev.control.top,
              500 * settings.scale,
              108 * settings.scale,
              window.innerWidth,
              window.innerHeight
            )
          }
        };
        return next;
      });
    };
    clampAll();
    window.addEventListener('resize', clampAll);
    return () => window.removeEventListener('resize', clampAll);
  }, [settings.scale]);

  // Popup からのメッセージ受信（位置リセット・情報パネル編集モード切替）
  useEffect(() => {
    if (typeof globalThis.chrome === 'undefined' || !chrome.runtime?.onMessage) return;
    const handler = (message: { type?: string }) => {
      if (message?.type === 'RESET_POSITION') {
        clearWindowLayout();
        const reset: Required<WindowLayout> = {
          timer: {
            left: Math.max(0, Math.round((window.innerWidth - 240) / 2)),
            top: Math.max(0, Math.round((window.innerHeight - 116) / 2) - 90),
            width: 240,
            height: 116
          },
          info: {
            left: Math.max(0, Math.round((window.innerWidth - 640) / 2)),
            top: Math.max(0, Math.round((window.innerHeight - 136) / 2)),
            width: 640
          },
          control: {
            left: Math.max(0, Math.round((window.innerWidth - 500) / 2)),
            top: Math.max(0, Math.round((window.innerHeight - 108) / 2) + 120)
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
  }, []);

  const timer = useTimerEngine(settings);
  const { bgmText, senkaText } = useMediaFeeds(settings.bgmEnabled);

  const handleUpdatePageState = useCallback((patch: Partial<PageState>) => {
    setPageState((prev) => {
      const next = { ...prev, ...patch };
      savePageState(next);
      return next;
    });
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

  const handleUpdateCards = useCallback((cards: CardConfig[]) => {
    setSettings((prev) => ({ ...prev, cards }));
    void updateSettings({ cards });
  }, []);

  const handleUpdateList = useCallback((customList: string) => {
    setSettings((prev) => ({ ...prev, customList }));
    void updateSettings({ customList });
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

  const rootStyle = {
    '--kco-panel-alpha': String(settings.bgOpacity),
    '--kco-panel-blur': `${settings.blur}px`,
    '--kco-scale': String(settings.scale)
  } as CSSProperties;

  return (
    <div className="kco-overlay-root" style={rootStyle}>
      <TimerPanel
        visible={timerVisible}
        frame={settings.timerFrame}
        clickThrough={settings.timerClickThrough}
        scale={settings.scale}
        left={layout.timer.left}
        top={layout.timer.top}
        width={layout.timer.width ?? 240}
        height={layout.timer.height ?? 116}
        timer={timer}
        onPositionMove={(l, t) => updatePanelPos('timer', l, t, false)}
        onPositionEnd={(l, t) => updatePanelPos('timer', l, t, true)}
        onResizeChange={(w, h) => updateTimerSize(w, h, false)}
        onResizeEnd={(w, h) => updateTimerSize(w, h, true)}
      />

      <InfoPanel
        visible={settings.infoVisible}
        frame={settings.infoFrame}
        scale={settings.scale}
        left={layout.info.left}
        top={layout.info.top}
        width={layout.info.width ?? 640}
        isEditing={isEditingInfo}
        settings={settings}
        pageState={pageState}
        bgmText={bgmText}
        senkaText={senkaText}
        onToggleEdit={() => setIsEditingInfo((v) => !v)}
        onToggleSnap={handleToggleSnap}
        onUpdateCards={handleUpdateCards}
        onUpdateList={handleUpdateList}
        onPositionMove={(l, t) => updatePanelPos('info', l, t, false)}
        onPositionEnd={(l, t) => updatePanelPos('info', l, t, true)}
        onResizeChange={(w) => updateInfoWidth(w, false)}
        onResizeEnd={(w) => updateInfoWidth(w, true)}
      />

      <ControlPanel
        visible={settings.controlVisible}
        frame={settings.controlFrame}
        scale={settings.scale}
        left={layout.control.left}
        top={layout.control.top}
        settings={settings}
        pageState={pageState}
        timer={timer}
        onUpdatePageState={handleUpdatePageState}
        onPositionMove={(l, t) => updatePanelPos('control', l, t, false)}
        onPositionEnd={(l, t) => updatePanelPos('control', l, t, true)}
      />
    </div>
  );
}
