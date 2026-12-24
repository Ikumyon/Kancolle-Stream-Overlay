import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent
} from 'react';
import { CloudKindIcon, IconBackspace, IconClose, IconCloud, IconTimer } from '../../shared/Icons.tsx';
import { fetchActiveCloudTimers } from '../../shared/cloudApi.ts';
import { calculateRecoveryMinutes, getCloudTimerLabel, getCloudTimerParts } from '../../shared/timerLogic.ts';
import type {
  CloudTimerItem,
  Difficulty,
  GaugeType,
  MapStatus,
  OverlaySettings,
  PageState
} from '../../shared/types.ts';
import { usePointerDrag } from '../hooks/usePointerDrag.ts';
import type { TimerEngineState } from '../hooks/useTimerEngine.ts';

type InputTargetId = 'manual' | 'condCurr' | 'condTgt' | 'mapMajor' | 'mapMinor' | 'mapSub';

const INPUT_LABELS: Record<InputTargetId, string> = {
  manual: 'タイマー分数',
  condCurr: '現在疲労',
  condTgt: '目標疲労',
  mapMajor: '海域 大',
  mapMinor: '海域 中',
  mapSub: 'ゲージ番号'
};

const DIFF_OPTIONS: ReadonlyArray<{ val: Exclude<Difficulty, 'none'>; label: string }> = [
  { val: 'kou', label: '甲' },
  { val: 'otsu', label: '乙' },
  { val: 'hei', label: '丙' },
  { val: 'tei', label: '丁' }
];

const STATUS_OPTIONS: ReadonlyArray<{ val: Exclude<MapStatus, 'none'>; label: string }> = [
  { val: 'farm', label: '掘' },
  { val: 'chip', label: '削' },
  { val: 'last', label: 'ラ' },
  { val: 'gimmick', label: 'ギ' }
];

const GAUGE_OPTIONS: ReadonlyArray<{ val: Exclude<GaugeType, 'none'>; label: string; fullLabel: string }> = [
  { val: 'combat', label: '戦', fullLabel: '戦力ゲージ' },
  { val: 'transport', label: '輸', fullLabel: '輸送ゲージ' }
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
    mapMinor: null,
    mapSub: null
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
      const numW = 200 * scale;
      const numH = 190 * scale;
      const aboveTop = rect.top - numH - 5;
      const belowTop = rect.bottom + 5;
      const topPos =
        belowTop + numH <= window.innerHeight - 4
          ? belowTop
          : Math.max(4, aboveTop);
      const leftPos = Math.max(4, Math.min(window.innerWidth - numW - 4, rect.left));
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

  const cloudAvailable = settings.cloudNotifyEnabled && Boolean(settings.cloudNotifyUrl && settings.cloudNotifyToken);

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
    const onWindowBlur = () => {
      setActiveInput(null);
      setCloudOpen(false);
    };
    window.addEventListener('pointerdown', onGlobalPointerDown, true);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('pointerdown', onGlobalPointerDown, true);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [activeInput, cloudOpen]);

  useEffect(() => {
    if (cloudOpen) {
      cloudRef.current?.focus({ preventScroll: true });
    }
  }, [cloudOpen]);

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
      const maxLen = id === 'manual' ? 3 : 2;
      const cleaned = raw.normalize('NFKC').replace(/\D/g, '').slice(0, maxLen);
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
      } else if (id === 'mapSub') {
        onUpdatePageState({ mapSub: cleaned });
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
      } else if (activeInput === 'mapSub') {
        onUpdatePageState({ mapSub: digit });
        setActiveInput(null);
      } else if (activeInput === 'manual') {
        if (manualText.length < 3) setManualText(manualText + digit);
      } else if (activeInput === 'condCurr') {
        if (condCurrText.length < 2) applyConditionValidation(condCurrText + digit, condTgtText);
      } else if (activeInput === 'condTgt') {
        if (condTgtText.length < 2) applyConditionValidation(condCurrText, condTgtText + digit);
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
    } else if (activeInput === 'mapSub') {
      onUpdatePageState({ mapSub: pageState.mapSub.slice(0, -1) });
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
    pageState.mapMinor,
    pageState.mapSub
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
      const popW = 286 * scale;
      const popH = 220 * scale;
      const belowTop = rect.bottom + 5;
      const aboveTop = rect.top - popH - 5;
      const topPos =
        belowTop + popH <= window.innerHeight - 4
          ? belowTop
          : Math.max(4, aboveTop);
      const leftPos = Math.max(4, Math.min(window.innerWidth - popW - 4, rect.left - 180 * scale));
      setCloudPos({ left: Math.round(leftPos), top: Math.round(topPos) });
    }

    setCloudOpen(true);
    if (!cloudAvailable) {
      setCloudLoading(false);
      setCloudError(null);
      setCloudTimers([]);
      return;
    }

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
    cloudAvailable,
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
        <div className="kco-grip" {...dragHandlers} />
        <div className="kco-ctrl-cols">
          {/* 左カラム: タイマー系 (3行) */}
          <div className="kco-ctrl-col is-timer">
            <div className="kco-ctrl-row">
              <span className="kco-ctrl-tag is-icon">
                <IconTimer size={15} className="kco-accent-icon" />
              </span>
              <input
                ref={(el) => {
                  inputRefs.current.manual = el;
                }}
                type="text"
                inputMode="numeric"
                maxLength={3}
                aria-label={INPUT_LABELS.manual}
                className={`kco-ctrl-input is-minutes${activeInput === 'manual' ? ' is-numpad-target' : ''}`}
                placeholder="分"
                value={manualText}
                onPointerDown={() => openNumpad('manual')}
                onClick={(e) => e.currentTarget.select()}
                onChange={(e) => handleInputChange('manual', e.target.value)}
                onKeyDown={(e) => handleInputKeyDown('manual', e)}
              />
              <span>分</span>
              <button
                type="button"
                className="kco-btn kco-btn-primary kco-ctrl-action"
                disabled={!manualValid}
                title={manualValid ? `${manualMins}分でタイマー開始` : '1以上の分数を入力してください'}
                onClick={handleManualStart}
              >
                開始
              </button>
              <button
                type="button"
                className="kco-btn kco-ctrl-action"
                onClick={timer.stopTimer}
              >
                停止
              </button>
              <div className="kco-grow" />
              <button
                ref={cloudBtnRef}
                type="button"
                className={`kco-btn kco-ctrl-btn-sq${timer.selectedCloudTimer ? ' is-on' : ''}`}
                title="クラウドタイマー一覧"
                aria-label="クラウドタイマー一覧"
                aria-expanded={cloudOpen}
                aria-haspopup="dialog"
                onClick={() => void handleCloudBtnClick()}
              >
                <IconCloud size={15} />
              </button>
            </div>

            <div className="kco-ctrl-row">
              <span className="kco-ctrl-tag">定型</span>
              <div className="kco-quick-group">
                {validPresets.map((min, idx) => (
                  <button
                    key={`${min}-${idx}`}
                    type="button"
                    className="kco-btn kco-quick-btn"
                    onClick={() => timer.startMinutes(min, '疲労回復')}
                  >
                    {min}
                  </button>
                ))}
              </div>
            </div>

            <div className="kco-ctrl-row">
              <span className="kco-ctrl-tag">疲労</span>
              <button
                type="button"
                className={`kco-btn kco-ctrl-btn-sq${pageState.portSupplyOn ? ' is-on' : ''}`}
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
                maxLength={2}
                aria-label={INPUT_LABELS.condCurr}
                className={`kco-ctrl-input is-cond${activeInput === 'condCurr' ? ' is-numpad-target' : ''}`}
                placeholder="現"
                value={condCurrText}
                onPointerDown={() => openNumpad('condCurr')}
                onClick={(e) => e.currentTarget.select()}
                onChange={(e) => handleInputChange('condCurr', e.target.value)}
                onKeyDown={(e) => handleInputKeyDown('condCurr', e)}
              />
              <span>→</span>
              <input
                ref={(el) => {
                  inputRefs.current.condTgt = el;
                }}
                type="text"
                inputMode="numeric"
                maxLength={2}
                aria-label={INPUT_LABELS.condTgt}
                className={`kco-ctrl-input is-cond${activeInput === 'condTgt' ? ' is-numpad-target' : ''}`}
                placeholder="目"
                value={condTgtText}
                onPointerDown={() => openNumpad('condTgt')}
                onClick={(e) => e.currentTarget.select()}
                onChange={(e) => handleInputChange('condTgt', e.target.value)}
                onKeyDown={(e) => handleInputKeyDown('condTgt', e)}
              />
              <button
                type="button"
                className="kco-btn kco-ctrl-action"
                disabled={!condValid}
                title={condValid ? `${condMinutes}分で疲労回復タイマー開始` : '現在疲労 < 目標疲労 となるよう入力してください'}
                onClick={handleCondStart}
              >
                開始
              </button>
            </div>
          </div>

          {/* 右カラム: 海域系 (3行) */}
          <div className="kco-ctrl-col is-map">
            <div className="kco-ctrl-row">
              <span className="kco-ctrl-tag">海域</span>
              <button
                type="button"
                className={`kco-btn kco-ctrl-btn-sq${pageState.isEvent ? ' is-on' : ''}`}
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
                maxLength={2}
                aria-label={INPUT_LABELS.mapMajor}
                className={`kco-ctrl-input is-map${activeInput === 'mapMajor' ? ' is-numpad-target' : ''}`}
                placeholder="1"
                value={pageState.mapMajor}
                onPointerDown={() => openNumpad('mapMajor')}
                onClick={(e) => e.currentTarget.select()}
                onChange={(e) => handleInputChange('mapMajor', e.target.value)}
                onKeyDown={(e) => handleInputKeyDown('mapMajor', e)}
              />
              <span>−</span>
              <input
                ref={(el) => {
                  inputRefs.current.mapMinor = el;
                }}
                type="text"
                inputMode="numeric"
                maxLength={2}
                aria-label={INPUT_LABELS.mapMinor}
                className={`kco-ctrl-input is-map${activeInput === 'mapMinor' ? ' is-numpad-target' : ''}`}
                placeholder="1"
                value={pageState.mapMinor}
                onPointerDown={() => openNumpad('mapMinor')}
                onClick={(e) => e.currentTarget.select()}
                onChange={(e) => handleInputChange('mapMinor', e.target.value)}
                onKeyDown={(e) => handleInputKeyDown('mapMinor', e)}
              />
              <span className="kco-ctrl-sep" aria-hidden="true" />
              <div className="kco-gauge-wrap">
                <div className="kco-gauge-group">
                  {GAUGE_OPTIONS.map((opt) => {
                    const active = pageState.gaugeType === opt.val;
                    return (
                      <button
                        key={opt.val}
                        type="button"
                        title={opt.fullLabel}
                        aria-label={opt.fullLabel}
                        aria-pressed={active}
                        className={`kco-btn${active ? ' is-on' : ''}`}
                        onClick={() => onUpdatePageState({ gaugeType: active ? 'none' : opt.val })}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <input
                  ref={(el) => {
                    inputRefs.current.mapSub = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  maxLength={2}
                  aria-label={INPUT_LABELS.mapSub}
                  className={`kco-ctrl-input is-map${activeInput === 'mapSub' ? ' is-numpad-target' : ''}`}
                  placeholder="番"
                  value={pageState.mapSub}
                  onPointerDown={() => openNumpad('mapSub')}
                  onClick={(e) => e.currentTarget.select()}
                  onChange={(e) => handleInputChange('mapSub', e.target.value)}
                  onKeyDown={(e) => handleInputKeyDown('mapSub', e)}
                />
              </div>
            </div>

            <div className="kco-ctrl-row">
              <span className="kco-ctrl-tag">難易</span>
              <div className="kco-seg-group">
                {DIFF_OPTIONS.map((opt) => {
                  const active = pageState.diff === opt.val;
                  return (
                    <button
                      key={opt.val}
                      type="button"
                      aria-pressed={active}
                      className={`kco-btn${active ? ' is-on' : ''}`}
                      onClick={() => onUpdatePageState({ diff: active ? 'none' : opt.val })}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="kco-ctrl-row">
              <span className="kco-ctrl-tag">状態</span>
              <div className="kco-seg-group">
                {STATUS_OPTIONS.map((opt) => {
                  const active = pageState.status === opt.val;
                  return (
                    <button
                      key={opt.val}
                      type="button"
                      aria-pressed={active}
                      className={`kco-btn${active ? ' is-on' : ''}`}
                      onClick={() => onUpdatePageState({ status: active ? 'none' : opt.val })}
                    >
                      {opt.label}
                    </button>
                  );
                })}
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
          tabIndex={-1}
          aria-label={`${INPUT_LABELS[activeInput]} テンキー`}
          className="kco-float kco-numpad"
          style={{ left: `${numpadPos.left}px`, top: `${numpadPos.top}px` }}
        >
          <div className="kco-float-head">
            <strong className="kco-grow">{INPUT_LABELS[activeInput]}</strong>
            <button
              type="button"
              className="kco-icon-btn"
              aria-label="テンキーを閉じる"
              onClick={() => setActiveInput(null)}
            >
              <IconClose size={15} />
            </button>
          </div>
          <div className="kco-numpad-grid">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                className="kco-btn"
                onClick={() => handleNumpadDigit(d)}
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              className="kco-btn"
              title="消去"
              aria-label="1文字消去"
              onClick={handleNumpadBackspace}
            >
              <IconBackspace size={15} />
            </button>
            <button
              type="button"
              className="kco-btn"
              onClick={() => handleNumpadDigit('0')}
            >
              0
            </button>
            <button
              type="button"
              className="kco-btn kco-btn-primary"
              onClick={() => {
                if (activeInput === 'manual') handleManualStart();
                else if (activeInput === 'condCurr' || activeInput === 'condTgt') handleCondStart();
                setActiveInput(null);
              }}
            >
              確定
            </button>
          </div>
        </div>
      ) : null}

      {/* クラウドタイマー一覧ポップオーバー */}
      {cloudOpen ? (
        <div
          ref={cloudRef}
          role="dialog"
          tabIndex={-1}
          aria-label="クラウドタイマー"
          className="kco-float kco-cloud-popover"
          style={{ left: `${cloudPos.left}px`, top: `${cloudPos.top}px` }}
        >
          <div className="kco-float-head">
            <b className="kco-grow">クラウドタイマー</b>
            <button
              type="button"
              className="kco-icon-btn"
              aria-label="クラウドタイマー一覧を閉じる"
              onClick={() => setCloudOpen(false)}
            >
              <IconClose size={15} />
            </button>
          </div>
          {!cloudAvailable ? (
            <div className="kco-cloud-status">連携はオフです</div>
          ) : cloudLoading ? (
            <div className="kco-cloud-status">取得中...</div>
          ) : cloudError ? (
            <div className="kco-cloud-status">{cloudError}</div>
          ) : cloudTimers.length === 0 ? (
            <div className="kco-cloud-status">稼働中のタイマーはありません</div>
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
                    <span className="kco-cloud-badge-icon" title={parts.kindLabel} aria-hidden="true">
                      <CloudKindIcon kind={parts.kindKey} size={15} />
                    </span>
                    <span className="kco-cloud-text">
                      <span className="kco-cloud-name">{parts.name}</span>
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
