import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent
} from 'react';
import { IconBackspace, IconClose, IconCloud, IconControl } from '../../shared/Icons.tsx';
import { fetchActiveCloudTimers } from '../../shared/cloudApi.ts';
import { calculateRecoveryMinutes, getCloudTimerLabel, getCloudTimerParts } from '../../shared/timerLogic.ts';
import type {
  CloudTimerItem,
  Difficulty,
  MapStatus,
  OverlaySettings,
  PageState
} from '../../shared/types.ts';
import { usePointerDrag } from '../hooks/usePointerDrag.ts';
import type { TimerEngineState } from '../hooks/useTimerEngine.ts';

type InputTargetId = 'manual' | 'condCurr' | 'condTgt' | 'mapMajor' | 'mapMinor';

const INPUT_LABELS: Record<InputTargetId, string> = {
  manual: 'タイマー (分)',
  condCurr: '疲労 (現在)',
  condTgt: '疲労 (目標)',
  mapMajor: '海域 (大)',
  mapMinor: '海域 (小)'
};

const DIFF_OPTIONS: ReadonlyArray<{ val: Difficulty; label: string; fullLabel: string }> = [
  { val: 'kou', label: '甲', fullLabel: '難易度: 甲' },
  { val: 'otsu', label: '乙', fullLabel: '難易度: 乙' },
  { val: 'hei', label: '丙', fullLabel: '難易度: 丙' },
  { val: 'tei', label: '丁', fullLabel: '難易度: 丁' },
  { val: 'none', label: '無', fullLabel: '難易度: 指定なし' }
];

const STATUS_OPTIONS: ReadonlyArray<{ val: MapStatus; label: string; fullLabel: string }> = [
  { val: 'gimmick', label: 'ギ', fullLabel: '状態: ギミック' },
  { val: 'chip', label: '削', fullLabel: '状態: 削り' },
  { val: 'last', label: 'ラ', fullLabel: '状態: ラストダンス' },
  { val: 'farm', label: '掘', fullLabel: '状態: 掘り' },
  { val: 'none', label: '無', fullLabel: '状態: 指定なし' }
];

interface ControlPanelProps {
  visible: boolean;
  frame: boolean;
  scale: number;
  left: number;
  top: number;
  settings: OverlaySettings;
  pageState: PageState;
  timer: TimerEngineState;
  onUpdatePageState: (patch: Partial<PageState>) => void;
  onPositionMove: (left: number, top: number) => void;
  onPositionEnd: (left: number, top: number) => void;
}

export const ControlPanel = memo(function ControlPanel({
  visible,
  frame,
  scale,
  left,
  top,
  settings,
  pageState,
  timer,
  onUpdatePageState,
  onPositionMove,
  onPositionEnd
}: ControlPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const numpadRef = useRef<HTMLDivElement>(null);
  const cloudRef = useRef<HTMLDivElement>(null);
  const cloudBtnRef = useRef<HTMLButtonElement>(null);
  const cloudRequestId = useRef(0);

  const inputRefs = useRef<Record<InputTargetId, HTMLInputElement | null>>({
    manual: null,
    condCurr: null,
    condTgt: null,
    mapMajor: null,
    mapMinor: null
  });

  const [manualText, setManualText] = useState<string>('');
  const [condCurrText, setCondCurrText] = useState<string>('');
  const [condTgtText, setCondTgtText] = useState<string>('49');

  const [activeInput, setActiveInput] = useState<InputTargetId | null>(null);
  const [numpadPos, setNumpadPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });

  const [cloudOpen, setCloudOpen] = useState(false);
  const [cloudPos, setCloudPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudTimers, setCloudTimers] = useState<CloudTimerItem[]>([]);
  const [cloudTick, setCloudTick] = useState<number>(Date.now());

  const dragHandlers = usePointerDrag({
    panelRef,
    scale,
    left,
    top,
    onMove: onPositionMove,
    onEnd: onPositionEnd
  });

  // 疲労値検証＆49超え時の自動給糧艦ON
  const applyConditionValidation = useCallback(
    (nextCurr: string, nextTgt: string, forcePortSupply?: boolean) => {
      let currNum = Number.parseInt(nextCurr, 10);
      let tgtNum = Number.parseInt(nextTgt, 10);
      let portOn = forcePortSupply ?? pageState.portSupplyOn;

      if ((!Number.isNaN(currNum) && currNum > 49) || (!Number.isNaN(tgtNum) && tgtNum > 49)) {
        if (!portOn) {
          portOn = true;
          onUpdatePageState({ portSupplyOn: true });
        }
      }

      const limit = portOn ? 54 : 49;
      let fixedCurr = nextCurr;
      let fixedTgt = nextTgt;
      if (!Number.isNaN(currNum) && currNum > limit) {
        currNum = limit;
        fixedCurr = String(limit);
      }
      if (!Number.isNaN(tgtNum) && tgtNum > limit) {
        tgtNum = limit;
        fixedTgt = String(limit);
      }
      setCondCurrText(fixedCurr);
      setCondTgtText(fixedTgt);
    },
    [onUpdatePageState, pageState.portSupplyOn]
  );

  // テンキー位置計算（scale を考慮して画面内にクランプ）
  const positionNumpadFor = useCallback(
    (id: InputTargetId) => {
      const el = inputRefs.current[id];
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const numW = 164 * scale;
      const numH = 236 * scale;
      const aboveTop = rect.top - numH - 6;
      const belowTop = rect.bottom + 6;
      const topPos = aboveTop >= 8 ? aboveTop : Math.max(8, Math.min(window.innerHeight - numH - 8, belowTop));
      const leftPos = Math.min(
        window.innerWidth - numW - 8,
        Math.max(8, rect.left + rect.width / 2 - numW / 2)
      );
      setNumpadPos({ left: Math.round(leftPos), top: Math.round(topPos) });
    },
    [scale]
  );

  const openNumpad = useCallback(
    (id: InputTargetId) => {
      if (!settings.numpadEnabled) return;
      setCloudOpen(false);
      setActiveInput(id);
      positionNumpadFor(id);
    },
    [positionNumpadFor, settings.numpadEnabled]
  );

  useLayoutEffect(() => {
    if (activeInput && settings.numpadEnabled) {
      positionNumpadFor(activeInput);
    }
  }, [activeInput, left, top, positionNumpadFor, settings.numpadEnabled]);

  useEffect(() => {
    if (!settings.numpadEnabled && activeInput) {
      setActiveInput(null);
    }
  }, [activeInput, settings.numpadEnabled]);

  // クラウド一覧 1秒毎ライブ更新
  useEffect(() => {
    if (!cloudOpen) return;
    setCloudTick(Date.now());
    const id = setInterval(() => setCloudTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [cloudOpen]);

  // クラウド設定OFF時は閉じる
  const cloudAvailable = settings.cloudNotifyEnabled && Boolean(settings.cloudNotifyUrl && settings.cloudNotifyToken);
  useEffect(() => {
    if (!cloudAvailable && cloudOpen) {
      setCloudOpen(false);
    }
  }, [cloudAvailable, cloudOpen]);

  // Escape キーでポップオーバーを閉じ、元の要素へフォーカスを戻す
  useEffect(() => {
    if (!activeInput && !cloudOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      if (activeInput) {
        const targetEl = inputRefs.current[activeInput];
        setActiveInput(null);
        targetEl?.focus();
      } else if (cloudOpen) {
        setCloudOpen(false);
        cloudBtnRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [activeInput, cloudOpen]);

  // ポップオーバー外側タップで閉じる（Shadow DOM 境界を越えるため composedPath 使用）
  useEffect(() => {
    if (!activeInput && !cloudOpen) return;
    const onGlobalPointerDown = (e: PointerEvent) => {
      const path = e.composedPath();
      const insideNumpad = numpadRef.current && path.includes(numpadRef.current);
      const insideInput = Object.values(inputRefs.current).some((el) => el && path.includes(el));
      if (activeInput && !insideNumpad && !insideInput) {
        setActiveInput(null);
      }

      const insideCloud = cloudRef.current && path.includes(cloudRef.current);
      const onCloudBtn = cloudBtnRef.current && path.includes(cloudBtnRef.current);
      if (cloudOpen && !insideCloud && !onCloudBtn) {
        setCloudOpen(false);
      }
    };
    window.addEventListener('pointerdown', onGlobalPointerDown, true);
    return () => window.removeEventListener('pointerdown', onGlobalPointerDown, true);
  }, [activeInput, cloudOpen]);

  const handleManualStart = useCallback(() => {
    const mins = Number.parseInt(manualText, 10);
    if (Number.isFinite(mins) && mins > 0) {
      timer.startMinutes(mins, '指定タイマー');
    }
  }, [manualText, timer]);

  const handleCondStart = useCallback(() => {
    const curr = Number.parseInt(condCurrText, 10);
    const tgt = Number.parseInt(condTgtText, 10);
    const mins = calculateRecoveryMinutes(curr, tgt, {
      portSupplyOn: pageState.portSupplyOn,
      interval: settings.portSupplyInterval,
      amount: settings.portSupplyAmount
    });
    if (mins > 0) {
      timer.startMinutes(mins, '疲労回復');
    }
  }, [
    condCurrText,
    condTgtText,
    pageState.portSupplyOn,
    settings.portSupplyAmount,
    settings.portSupplyInterval,
    timer
  ]);

  const handleInputChange = useCallback(
    (id: InputTargetId, raw: string) => {
      const cleaned = raw.replace(/[^0-9]/g, '').slice(0, 3);
      if (id === 'manual') {
        setManualText(cleaned);
      } else if (id === 'condCurr') {
        applyConditionValidation(cleaned, condTgtText);
      } else if (id === 'condTgt') {
        applyConditionValidation(condCurrText, cleaned);
      } else if (id === 'mapMajor') {
        onUpdatePageState({ mapMajor: cleaned });
        if (cleaned.length >= 1) {
          inputRefs.current.mapMinor?.focus();
          if (settings.numpadEnabled) openNumpad('mapMinor');
        }
      } else if (id === 'mapMinor') {
        onUpdatePageState({ mapMinor: cleaned });
      }
    },
    [
      applyConditionValidation,
      condCurrText,
      condTgtText,
      onUpdatePageState,
      openNumpad,
      settings.numpadEnabled
    ]
  );

  const handleInputKeyDown = useCallback(
    (id: InputTargetId, e: ReactKeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        setActiveInput(null);
        if (id === 'manual') handleManualStart();
        else if (id === 'condCurr' || id === 'condTgt') handleCondStart();
      } else if (e.key === 'Tab' && !e.shiftKey && id === 'condCurr') {
        e.preventDefault();
        inputRefs.current.condTgt?.focus();
        openNumpad('condTgt');
      }
    },
    [handleCondStart, handleManualStart, openNumpad]
  );

  const handleNumpadDigit = useCallback(
    (digit: string) => {
      if (!activeInput) return;
      if (activeInput === 'mapMajor') {
        onUpdatePageState({ mapMajor: digit });
        inputRefs.current.mapMinor?.focus();
        openNumpad('mapMinor');
      } else if (activeInput === 'mapMinor') {
        onUpdatePageState({ mapMinor: digit });
        setActiveInput(null);
      } else if (activeInput === 'manual') {
        if (manualText.length < 3) setManualText(manualText + digit);
      } else if (activeInput === 'condCurr') {
        if (condCurrText.length < 3) applyConditionValidation(condCurrText + digit, condTgtText);
      } else if (activeInput === 'condTgt') {
        if (condTgtText.length < 3) applyConditionValidation(condCurrText, condTgtText + digit);
      }
    },
    [
      activeInput,
      applyConditionValidation,
      condCurrText,
      condTgtText,
      manualText,
      onUpdatePageState,
      openNumpad
    ]
  );

  const handleNumpadBackspace = useCallback(() => {
    if (!activeInput) return;
    if (activeInput === 'mapMajor') {
      onUpdatePageState({ mapMajor: pageState.mapMajor.slice(0, -1) });
    } else if (activeInput === 'mapMinor') {
      onUpdatePageState({ mapMinor: pageState.mapMinor.slice(0, -1) });
    } else if (activeInput === 'manual') {
      setManualText((v) => v.slice(0, -1));
    } else if (activeInput === 'condCurr') {
      applyConditionValidation(condCurrText.slice(0, -1), condTgtText);
    } else if (activeInput === 'condTgt') {
      applyConditionValidation(condCurrText, condTgtText.slice(0, -1));
    }
  }, [
    activeInput,
    applyConditionValidation,
    condCurrText,
    condTgtText,
    onUpdatePageState,
    pageState.mapMajor,
    pageState.mapMinor
  ]);

  const handleCloudBtnClick = useCallback(async () => {
    setActiveInput(null);
    if (cloudOpen) {
      setCloudOpen(false);
      return;
    }

    const btn = cloudBtnRef.current;
    if (btn) {
      const rect = btn.getBoundingClientRect();
      const popW = 296 * scale;
      const popH = 260 * scale;
      const aboveTop = rect.top - popH - 6;
      const topPos = aboveTop >= 8 ? aboveTop : Math.max(8, Math.min(window.innerHeight - popH - 8, rect.bottom + 6));
      const leftPos = Math.min(window.innerWidth - popW - 8, Math.max(8, rect.left - 100 * scale));
      setCloudPos({ left: Math.round(leftPos), top: Math.round(topPos) });
    }

    setCloudOpen(true);
    setCloudLoading(true);
    setCloudError(null);
    setCloudTimers([]);

    const requestId = ++cloudRequestId.current;
    const result = await fetchActiveCloudTimers({
      enabled: settings.cloudNotifyEnabled,
      url: settings.cloudNotifyUrl,
      token: settings.cloudNotifyToken
    });
    if (requestId !== cloudRequestId.current) return;
    setCloudLoading(false);
    if (!result.ok) {
      setCloudError(result.error || '取得失敗');
      return;
    }
    setCloudTimers(result.data || []);
  }, [
    cloudOpen,
    scale,
    settings.cloudNotifyEnabled,
    settings.cloudNotifyToken,
    settings.cloudNotifyUrl
  ]);

  useEffect(() => {
    cloudRequestId.current++;
    setCloudOpen(false);
    setCloudTimers([]);
  }, [settings.cloudNotifyUrl, settings.cloudNotifyToken]);

  if (!visible) return null;

  const validPresets = settings.timerPresets.filter(
    (p): p is number => typeof p === 'number' && Number.isFinite(p) && p > 0
  );

  const manualMins = Number.parseInt(manualText, 10);
  const manualValid = Number.isFinite(manualMins) && manualMins > 0;
  const condCurrNum = Number.parseInt(condCurrText, 10);
  const condTgtNum = Number.parseInt(condTgtText, 10);
  const condMinutes = calculateRecoveryMinutes(condCurrNum, condTgtNum, {
    portSupplyOn: pageState.portSupplyOn,
    interval: settings.portSupplyInterval,
    amount: settings.portSupplyAmount
  });
  const condValid = condMinutes > 0;

  const panelClasses = ['kco-panel', 'kco-control-panel', !frame ? 'is-no-frame' : '']
    .filter(Boolean)
    .join(' ');

  return (
    <>
      <div
        ref={panelRef}
        id="kco-panel-control"
        className={panelClasses}
        style={{ left: `${left}px`, top: `${top}px` }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <div className="kco-drag-bar" {...dragHandlers}>
          <span className="kco-grip-dots" aria-hidden="true" />
          <span className="kco-drag-icon">
            <IconControl size={11} />
          </span>
          <span className="kco-drag-title">CONTROL</span>
        </div>

        <div className="kco-ctrl-body">
          {/* 左カラム：タイマー操作・プリセット・疲労回復 */}
          <div className="kco-ctrl-col kco-ctrl-col-timer">
            <div className="kco-ctrl-row">
              <span className="kco-ctrl-tag">時間</span>
              <input
                ref={(el) => {
                  inputRefs.current.manual = el;
                }}
                type="text"
                inputMode="numeric"
                aria-label={INPUT_LABELS.manual}
                className={`kco-input kco-flex-1${activeInput === 'manual' ? ' is-numpad-target' : ''}`}
                placeholder="分"
                value={manualText}
                onPointerDown={() => openNumpad('manual')}
                onChange={(e) => handleInputChange('manual', e.target.value)}
                onKeyDown={(e) => handleInputKeyDown('manual', e)}
              />
              <button
                type="button"
                className="kco-btn kco-btn-primary kco-flex-1"
                disabled={!manualValid}
                title={manualValid ? `${manualMins}分でタイマー開始` : '1以上の分数を入力してください'}
                onClick={handleManualStart}
              >
                設定
              </button>
              <button
                type="button"
                className="kco-btn kco-btn-danger kco-flex-1"
                onClick={timer.stopTimer}
              >
                停止
              </button>
              {cloudAvailable ? (
                <button
                  ref={cloudBtnRef}
                  type="button"
                  className={`kco-btn kco-btn-toggle${timer.selectedCloudTimer ? ' is-active' : ''}`}
                  style={{ width: '30px', flexShrink: 0 }}
                  title="クラウドタイマー一覧"
                  aria-label="クラウドタイマー一覧"
                  aria-expanded={cloudOpen}
                  aria-haspopup="dialog"
                  onClick={() => void handleCloudBtnClick()}
                >
                  <IconCloud size={13} />
                </button>
              ) : null}
            </div>

            <div className="kco-ctrl-row">
              <span className="kco-ctrl-tag">定型</span>
              <div className="kco-btn-preset-group">
                {validPresets.map((min, idx) => (
                  <button
                    key={`${min}-${idx}`}
                    type="button"
                    className="kco-btn kco-btn-preset"
                    onClick={() => timer.startMinutes(min, '疲労回復')}
                  >
                    {min}m
                  </button>
                ))}
              </div>
            </div>

            <div className="kco-ctrl-row">
              <span className="kco-ctrl-tag">疲労</span>
              <button
                type="button"
                className={`kco-btn kco-btn-toggle is-warn${pageState.portSupplyOn ? ' is-active' : ''}`}
                style={{ width: '28px', flexShrink: 0 }}
                title="母港給糧艦システム (上限54)"
                aria-label="母港給糧艦システム (上限54)"
                aria-pressed={pageState.portSupplyOn}
                onClick={() => {
                  const nextOn = !pageState.portSupplyOn;
                  onUpdatePageState({ portSupplyOn: nextOn });
                  applyConditionValidation(condCurrText, condTgtText, nextOn);
                }}
              >
                給
              </button>
              <input
                ref={(el) => {
                  inputRefs.current.condCurr = el;
                }}
                type="text"
                inputMode="numeric"
                aria-label={INPUT_LABELS.condCurr}
                className={`kco-input kco-flex-1${activeInput === 'condCurr' ? ' is-numpad-target' : ''}`}
                placeholder="現"
                value={condCurrText}
                onPointerDown={() => openNumpad('condCurr')}
                onChange={(e) => handleInputChange('condCurr', e.target.value)}
                onKeyDown={(e) => handleInputKeyDown('condCurr', e)}
              />
              <span className="kco-sep">→</span>
              <input
                ref={(el) => {
                  inputRefs.current.condTgt = el;
                }}
                type="text"
                inputMode="numeric"
                aria-label={INPUT_LABELS.condTgt}
                className={`kco-input kco-flex-1${activeInput === 'condTgt' ? ' is-numpad-target' : ''}`}
                placeholder="目"
                value={condTgtText}
                onPointerDown={() => openNumpad('condTgt')}
                onChange={(e) => handleInputChange('condTgt', e.target.value)}
                onKeyDown={(e) => handleInputKeyDown('condTgt', e)}
              />
              <button
                type="button"
                className="kco-btn kco-btn-primary kco-flex-1"
                disabled={!condValid}
                title={condValid ? `${condMinutes}分で疲労回復タイマー開始` : '現在疲労 < 目標疲労 となるよう入力してください'}
                onClick={handleCondStart}
              >
                設定
              </button>
            </div>
          </div>

          {/* 右カラム：海域・難易度・状態 */}
          <div className="kco-ctrl-col kco-ctrl-col-map">
            <div className="kco-ctrl-row">
              <span className="kco-ctrl-tag">海域</span>
              <button
                type="button"
                className={`kco-btn kco-btn-toggle kco-flex-1${pageState.isEvent ? ' is-active' : ''}`}
                title="イベント海域"
                aria-label="イベント海域"
                aria-pressed={pageState.isEvent}
                onClick={() => {
                  onUpdatePageState({ isEvent: !pageState.isEvent });
                }}
              >
                E
              </button>
              <input
                ref={(el) => {
                  inputRefs.current.mapMajor = el;
                }}
                type="text"
                inputMode="numeric"
                aria-label={INPUT_LABELS.mapMajor}
                className={`kco-input kco-flex-1${activeInput === 'mapMajor' ? ' is-numpad-target' : ''}`}
                placeholder="1"
                value={pageState.mapMajor}
                onPointerDown={() => openNumpad('mapMajor')}
                onChange={(e) => handleInputChange('mapMajor', e.target.value)}
                onKeyDown={(e) => handleInputKeyDown('mapMajor', e)}
              />
              <span className="kco-sep">-</span>
              <input
                ref={(el) => {
                  inputRefs.current.mapMinor = el;
                }}
                type="text"
                inputMode="numeric"
                aria-label={INPUT_LABELS.mapMinor}
                className={`kco-input kco-flex-1${activeInput === 'mapMinor' ? ' is-numpad-target' : ''}`}
                placeholder="1"
                value={pageState.mapMinor}
                onPointerDown={() => openNumpad('mapMinor')}
                onChange={(e) => handleInputChange('mapMinor', e.target.value)}
                onKeyDown={(e) => handleInputKeyDown('mapMinor', e)}
              />
            </div>

            <div className="kco-ctrl-row">
              <span className="kco-ctrl-tag">難易</span>
              <div className="kco-btn-seg-group">
                {DIFF_OPTIONS.map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    title={opt.fullLabel}
                    aria-label={opt.fullLabel}
                    aria-pressed={pageState.diff === opt.val}
                    className={`kco-btn kco-btn-seg${pageState.diff === opt.val ? ' is-active' : ''}`}
                    onClick={() => onUpdatePageState({ diff: opt.val })}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="kco-ctrl-row">
              <span className="kco-ctrl-tag">状態</span>
              <div className="kco-btn-seg-group">
                {STATUS_OPTIONS.map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    title={opt.fullLabel}
                    aria-label={opt.fullLabel}
                    aria-pressed={pageState.status === opt.val}
                    className={`kco-btn kco-btn-seg${pageState.status === opt.val ? ' is-active' : ''}`}
                    onClick={() => onUpdatePageState({ status: opt.val })}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 画面内テンキーポップオーバー */}
      {activeInput && settings.numpadEnabled ? (
        <div
          ref={numpadRef}
          role="dialog"
          aria-label={`${INPUT_LABELS[activeInput]} テンキー`}
          className="kco-popover kco-numpad"
          style={{ left: `${numpadPos.left}px`, top: `${numpadPos.top}px` }}
        >
          <div className="kco-numpad-head">
            <span>{INPUT_LABELS[activeInput]}</span>
            <span>Enter確定</span>
          </div>
          <div className="kco-numpad-grid">
            {['7', '8', '9', '4', '5', '6', '1', '2', '3', '0'].map((d) => (
              <button
                key={d}
                type="button"
                className="kco-numpad-key"
                onClick={() => handleNumpadDigit(d)}
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              className="kco-numpad-key is-fn"
              title="消去"
              aria-label="1文字消去"
              onClick={handleNumpadBackspace}
            >
              <IconBackspace size={15} />
            </button>
            <button
              type="button"
              className="kco-numpad-key is-fn is-close"
              title="閉じる"
              aria-label="テンキーを閉じる"
              onClick={() => setActiveInput(null)}
            >
              <IconClose size={14} />
            </button>
            <button
              type="button"
              className="kco-numpad-key is-confirm"
              onClick={() => {
                if (activeInput === 'manual') handleManualStart();
                else if (activeInput === 'condCurr' || activeInput === 'condTgt') handleCondStart();
                setActiveInput(null);
              }}
            >
              {activeInput === 'manual' || activeInput === 'condCurr' || activeInput === 'condTgt' ? '開始 / 確定' : '確定'}
            </button>
          </div>
        </div>
      ) : null}

      {/* クラウドタイマー一覧ポップオーバー */}
      {cloudOpen ? (
        <div
          ref={cloudRef}
          role="dialog"
          aria-label="稼働中クラウドタイマー"
          className="kco-popover kco-cloud-popover"
          style={{ left: `${cloudPos.left}px`, top: `${cloudPos.top}px` }}
        >
          <div className="kco-cloud-head">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <IconCloud size={13} />
              <span>稼働中クラウドタイマー</span>
            </span>
            <button
              type="button"
              className="kco-btn"
              style={{ height: '24px', minWidth: '24px' }}
              aria-label="クラウドタイマー一覧を閉じる"
              onClick={() => setCloudOpen(false)}
            >
              <IconClose size={11} />
            </button>
          </div>
          {cloudLoading ? (
            <div className="kco-cloud-status">取得中...</div>
          ) : cloudError ? (
            <div className="kco-cloud-status">{cloudError}</div>
          ) : cloudTimers.length === 0 ? (
            <div className="kco-cloud-status">タイマーなし</div>
          ) : (
            <div className="kco-cloud-list">
              {cloudTimers.map((item) => {
                const label = getCloudTimerLabel(item, cloudTick);
                const parts = getCloudTimerParts(item, cloudTick);
                const selected = timer.selectedCloudTimer?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-kind={parts.kindKey}
                    className={`kco-cloud-item${selected ? ' is-selected' : ''}`}
                    title={label}
                    onClick={() => {
                      timer.selectCloudTimer(item);
                      setCloudOpen(false);
                    }}
                  >
                    <span className="kco-cloud-badge">{parts.kindLabel}</span>
                    <span className="kco-cloud-text">
                      <span className="kco-cloud-name">{parts.name}</span>{' '}
                      <span className="kco-cloud-meta">
                        {parts.endTime} ({parts.remaining})
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </>
  );
});
