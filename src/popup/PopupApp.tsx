import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  CloudKindIcon,
  IconControl,
  IconGear,
  IconInfo,
  IconPlus,
  IconReset,
  IconTimer,
  IconTrash
} from '../shared/Icons.tsx';
import { fetchActiveCloudTimers, joinCloudDevice } from '../shared/cloudApi.ts';
import { normalizeListChars, normalizeListInput, parseListTitle, validateListSyntax } from '../shared/listParser.ts';
import {
  buildThemeCssVars,
  CARD_LABELS,
  createDefaultCards,
  DEFAULT_CLOUD_COLORS,
  DEFAULT_NUMBER_INPUT,
  DEFAULT_SETTINGS,
  loadSettings,
  normalizePresets,
  subscribeSettings,
  updateSettings
} from '../shared/settings.ts';
import type {
  CardStack,
  CloudKindColors,
  DropSortMode,
  ListDisplayMode,
  ListPageData,
  OverlaySettings,
  ScrollMode
} from '../shared/types.ts';
import { CARD_STACK_EFFECT_LABELS } from '../shared/types.ts';

type TabId = 'display' | 'colors' | 'cards' | 'timer' | 'cloud';

interface NormalizedInputProps {
  value: string;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  onCommit: (next: string) => void;
}

/** 入力確定時に強制的に半角正規化する入力欄（IME変換中は邪魔しない） */
function NormalizedInput({ value, placeholder, ariaLabel, disabled, onCommit }: NormalizedInputProps) {
  const [draft, setDraft] = useState(value);
  const composingRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!composingRef.current) {
      setDraft(value);
    }
  }, [value]);

  const applyChars = (raw: string, cursorPos: number | null) => {
    const next = normalizeListChars(raw);
    setDraft(next);
    onCommit(next);
    if (cursorPos !== null) {
      requestAnimationFrame(() => {
        const el = inputRef.current;
        if (el && document.activeElement === el) {
          const pos = Math.min(cursorPos, next.length);
          el.setSelectionRange(pos, pos);
        }
      });
    }
  };

  return (
    <input
      ref={inputRef}
      type="text"
      className="popup-input"
      aria-label={ariaLabel}
      disabled={disabled}
      value={draft}
      placeholder={placeholder}
      onCompositionStart={() => {
        composingRef.current = true;
      }}
      onCompositionEnd={(e) => {
        composingRef.current = false;
        applyChars(e.currentTarget.value, e.currentTarget.selectionStart);
      }}
      onChange={(e) => {
        const raw = e.target.value;
        if (composingRef.current) {
          setDraft(raw);
          return;
        }
        applyChars(raw, e.target.selectionStart);
      }}
      onBlur={() => {
        const next = normalizeListInput(draft);
        setDraft(next);
        if (next !== value) {
          onCommit(next);
        }
      }}
    />
  );
}

interface AppearanceRangeProps {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step: number;
  decimals?: number;
  onCommit: (value: number) => void;
}

function AppearanceRange({ label, unit, value, min, max, step, decimals = 0, onCommit }: AppearanceRangeProps) {
  const displayedValue = Math.round(value * 10 ** decimals) / 10 ** decimals;

  return (
    <label className="popup-row">
      <span className="popup-grow">{label}</span>
      <input
        type="range"
        className="popup-range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={displayedValue}
        onChange={(e) => onCommit(e.currentTarget.valueAsNumber)}
      />
      <output className="popup-output mono">
        {displayedValue.toFixed(decimals)}{unit}
      </output>
    </label>
  );
}

function sendToActiveTab(message: { type: string }, onResult?: (ok: boolean) => void): void {
  if (typeof globalThis.chrome === 'undefined' || !chrome.tabs?.query) {
    onResult?.(false);
    return;
  }
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tabId = tabs?.[0]?.id;
    if (typeof tabId !== 'number') {
      onResult?.(false);
      return;
    }
    chrome.tabs.sendMessage(tabId, message, () => {
      const hasErr = Boolean(chrome.runtime?.lastError);
      onResult?.(!hasErr);
    });
  });
}

const TAB_IDS: readonly TabId[] = ['display', 'colors', 'cards', 'timer', 'cloud'];

const CLOUD_COLOR_ITEMS: ReadonlyArray<{ key: keyof CloudKindColors; label: string }> = [
  { key: 'akashi', label: '泊地' },
  { key: 'expedition', label: '遠征' },
  { key: 'repair', label: '入渠' },
  { key: 'build', label: '建造' },
  { key: 'fatigue', label: '疲労' },
  { key: 'manual', label: '指定' }
];

export function PopupApp() {
  const [activeTab, setActiveTab] = useState<TabId>('display');
  const [settings, setSettings] = useState<OverlaySettings>(DEFAULT_SETTINGS);
  const [editMapPage, setEditMapPage] = useState<string>('ALL');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'err'>('idle');
  const [tabFeedback, setTabFeedback] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<'resetCards' | 'deleteList' | 'clearDrops' | null>(null);
  const [registration, setRegistration] = useState<{ url: string; name: string; code: string } | null>(null);
  const [cloudBusy, setCloudBusy] = useState(false);
  const registered = Boolean(settings.cloudNotifyToken && settings.cloudNotifyUrl);
  const draft = registration ?? {
    url: settings.cloudNotifyUrl, name: settings.cloudDeviceName || 'Damecon', code: ''
  };
  const [cloudTestState, setCloudTestState] = useState<{
    kind: 'idle' | 'ok' | 'err';
    text: string;
  }>({ kind: 'idle', text: '' });

  useEffect(() => {
    void loadSettings().then((loaded) => {
      setSettings(loaded);
      setEditMapPage(loaded.activeListId ?? loaded.lists[0]?.id ?? '');
    });
    return subscribeSettings((next) => setSettings(next));
  }, []);

  useEffect(() => {
    if (!confirmAction) return;
    const id = setTimeout(() => setConfirmAction(null), 3000);
    return () => clearTimeout(id);
  }, [confirmAction]);

  useEffect(() => {
    if (!tabFeedback) return;
    const id = setTimeout(() => setTabFeedback(null), 3500);
    return () => clearTimeout(id);
  }, [tabFeedback]);

  const commitPatch = useCallback((patch: Partial<OverlaySettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
    setSaveState('saving');
    void updateSettings(patch)
      .then(() => setSaveState('saved'))
      .catch(() => setSaveState('err'));
  }, []);

  const commitStackSettings = (id: string, patch: Partial<Pick<CardStack, 'intervalSeconds' | 'effect'>>) => {
    const update = (stacks: CardStack[]) => stacks.map(stack => stack.id === id ? { ...stack, ...patch } : stack);
    setSettings((prev) => ({ ...prev, cardStacks: update(prev.cardStacks) }));
    setSaveState('saving');
    void updateSettings(current => ({ cardStacks: update(current.cardStacks) }))
      .then(() => setSaveState('saved'))
      .catch(() => setSaveState('err'));
  };

  const handlePresetChange = (idx: number, raw: string) => {
    const nextPresets = [...settings.timerPresets] as [
      number | null,
      number | null,
      number | null,
      number | null
    ];
    if (raw.trim() === '') {
      nextPresets[idx] = null;
    } else {
      const parsed = Number.parseInt(raw, 10);
      nextPresets[idx] = Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    }
    commitPatch({ timerPresets: normalizePresets(nextPresets) });
  };

  const handleRegistration = async () => {
    const url = draft.url.trim().replace(/\/+$/, '');
    const name = draft.name.trim();
    setCloudBusy(true);
    setCloudTestState({ kind: 'idle', text: '端末を登録中...' });
    try {
      const result = await joinCloudDevice(url, draft.code, name);
      if (!result.ok || !result.data) {
        setCloudTestState({ kind: 'err', text: result.error || '端末登録に失敗しました' });
        return;
      }
      const saved = await updateSettings({
        cloudNotifyUrl: url, cloudDeviceName: name, cloudNotifyToken: result.data
      });
      if ((await loadSettings()).cloudNotifyToken !== result.data) {
        throw new Error('端末情報の保存失敗');
      }
      setSettings(saved);
      setRegistration(null);
      setCloudTestState({ kind: 'ok', text: '端末を登録しました' });
    } catch {
      setCloudTestState({ kind: 'err', text: '端末情報を保存できませんでした。新しい招待コードで再登録してください' });
    } finally {
      setCloudBusy(false);
    }
  };

  const handleCloudTest = async () => {
    setCloudBusy(true);
    setCloudTestState({ kind: 'idle', text: '接続確認中...' });
    const result = await fetchActiveCloudTimers({
      enabled: true,
      url: settings.cloudNotifyUrl,
      token: settings.cloudNotifyToken
    });
    setCloudBusy(false);
    if (!result.ok) {
      setCloudTestState({ kind: 'err', text: result.error || '接続失敗' });
      return;
    }
    setCloudTestState({
      kind: 'ok',
      text: `✓ 接続成功（稼働中タイマー ${result.data?.length ?? 0}件）`
    });
  };

  const saveLabel =
    saveState === 'saving'
      ? '保存中...'
      : saveState === 'err'
        ? '保存失敗'
        : saveState === 'saved'
          ? '保存済み'
          : '自動保存';

  const triggerTabAction = useCallback((type: string) => {
    sendToActiveTab({ type }, (ok) => {
      if (!ok) {
        setTabFeedback('艦これタブを開いた状態で実行してください');
      } else {
        setTabFeedback(null);
      }
    });
  }, []);

  const isDefaultColors =
    settings.accentColor === DEFAULT_SETTINGS.accentColor &&
    settings.panelBgColor === DEFAULT_SETTINGS.panelBgColor &&
    settings.textColor === DEFAULT_SETTINGS.textColor &&
    CLOUD_COLOR_ITEMS.every(({ key }) => settings.cloudColors[key] === DEFAULT_CLOUD_COLORS[key]);

  return (
    <div className="popup-frame" style={buildThemeCssVars(settings) as CSSProperties}>
      <header className="popup-header">
        <IconGear size={17} />
        <h1 className="popup-header-title">設定</h1>
        <div className="popup-grow" />
        <span
          role="status"
          className={`popup-saved${saveState === 'saving' ? ' is-saving' : saveState === 'err' ? ' is-err' : ''}`}
        >
          {saveLabel}
        </span>
      </header>

      <nav className="popup-tabs" role="tablist" aria-label="設定カテゴリ">
        {(
          [
            ['display', '表示'],
            ['colors', '配色'],
            ['cards', '情報'],
            ['timer', 'タイマー'],
            ['cloud', 'クラウド']
          ] as const
        ).map(([id, label], idx) => (
          <button
            key={id}
            id={`tab-${id}`}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            aria-controls={`panel-${id}`}
            tabIndex={activeTab === id ? 0 : -1}
            className={`popup-tab${activeTab === id ? ' is-active' : ''}`}
            onClick={() => setActiveTab(id)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                e.preventDefault();
                const dir = e.key === 'ArrowRight' ? 1 : -1;
                const nextId = TAB_IDS[(idx + dir + TAB_IDS.length) % TAB_IDS.length];
                setActiveTab(nextId);
                document.getElementById(`tab-${nextId}`)?.focus();
              }
            }}
          >
            {label}
          </button>
        ))}
      </nav>

      <main className={`popup-body${activeTab === 'display' ? ' is-display' : ''}`} role="tabpanel" id={`panel-${activeTab}`} aria-labelledby={`tab-${activeTab}`}>
        {activeTab === 'display' ? (
          <>
            <h2 className="popup-section-title">パネル</h2>
            <div className="popup-columns">
              <span />
              <small>表示</small>
              <small>枠・背景</small>

              <span><IconControl size={17} />コントロール</span>
              <input
                type="checkbox"
                role="switch"
                aria-label="コントロール表示"
                checked={settings.controlVisible}
                onChange={(e) => commitPatch({ controlVisible: e.target.checked })}
              />
              <input
                type="checkbox"
                role="switch"
                aria-label="コントロール枠・背景"
                checked={settings.controlFrame}
                onChange={(e) => commitPatch({ controlFrame: e.target.checked })}
              />

              <span><IconInfo size={17} />情報</span>
              <input
                type="checkbox"
                role="switch"
                aria-label="情報表示"
                checked={settings.infoVisible}
                onChange={(e) => commitPatch({ infoVisible: e.target.checked })}
              />
              <input
                type="checkbox"
                role="switch"
                aria-label="情報枠・背景"
                checked={settings.infoFrame}
                onChange={(e) => commitPatch({ infoFrame: e.target.checked })}
              />

              <span><IconTimer size={17} />タイマー</span>
              <input
                type="checkbox"
                role="switch"
                aria-label="タイマー表示"
                checked={settings.timerVisible}
                onChange={(e) => commitPatch({ timerVisible: e.target.checked })}
              />
              <input
                type="checkbox"
                role="switch"
                aria-label="タイマー枠・背景"
                checked={settings.timerFrame}
                onChange={(e) => commitPatch({ timerFrame: e.target.checked })}
              />
            </div>

            <h2 className="popup-section-title">外観</h2>
            <AppearanceRange
              label="背景不透明度"
              unit="%"
              value={settings.bgOpacity * 100}
              min={0}
              max={100}
              step={1}
              onCommit={(value) => commitPatch({ bgOpacity: value / 100 })}
            />
            <AppearanceRange
              label="ぼかし強度"
              unit="px"
              value={settings.blur}
              min={0}
              max={20}
              step={1}
              onCommit={(value) => commitPatch({ blur: value })}
            />
            <AppearanceRange
              label="表示倍率"
              unit="%"
              value={settings.scale * 100}
              min={10}
              max={300}
              step={5}
              onCommit={(value) => commitPatch({ scale: value / 100 })}
            />

            <h2 className="popup-section-title">操作補助</h2>
            <label className="popup-row">
              <span>タイマーのクリック透過</span>
              <input
                type="checkbox"
                role="switch"
                checked={settings.timerClickThrough}
                onChange={(e) => commitPatch({ timerClickThrough: e.target.checked })}
              />
            </label>
            <label className="popup-row">
              <span>数字入力方式</span>
              <select
                className="popup-select"
                value={settings.numberInputMode}
                onChange={(e) => commitPatch({ numberInputMode: e.target.value as OverlaySettings['numberInputMode'] })}
              >
                <option value="slide">スライド</option>
                <option value="numpad">画面内テンキー</option>
                <option value="off">無効（キーボードのみ）</option>
              </select>
            </label>
            {settings.numberInputMode === 'slide' && (
              <>
                <label className="popup-row">
                  <span>スライド方向を反転（{settings.slideReverse ? '上' : '下'}で増加）</span>
                  <input type="checkbox" role="switch" checked={settings.slideReverse}
                    onChange={(e) => commitPatch({ slideReverse: e.target.checked })} />
                </label>
                <label className="popup-row">
                  <span>加速（タイマー・疲労度）</span>
                  <input type="checkbox" role="switch" checked={settings.slideAcceleration}
                    onChange={(e) => commitPatch({ slideAcceleration: e.target.checked })} />
                </label>
                {settings.slideAcceleration && (
                  <AppearanceRange label="加速の強さ" unit="%" min={10} max={200} step={5}
                    value={settings.slideStrength} onCommit={(slideStrength) => commitPatch({ slideStrength })} />
                )}
                <AppearanceRange label="スライド感度" unit="%" min={50} max={200} step={5}
                  value={settings.slideSensitivity} onCommit={(slideSensitivity) => commitPatch({ slideSensitivity })} />
              </>
            )}
            <button type="button" className="popup-btn popup-wide" onClick={() => commitPatch(DEFAULT_NUMBER_INPUT)}>
              <IconReset size={17} />
              <span>数字入力を初期値に戻す</span>
            </button>
            <button
              type="button"
              className="popup-btn popup-wide"
              onClick={() => triggerTabAction('RESET_POSITION')}
            >
              <IconReset size={17} />
              <span>全パネルの位置を戻す</span>
            </button>
            {tabFeedback ? (
              <div role="status" className="popup-feedback">{tabFeedback}</div>
            ) : null}
          </>
        ) : null}

        {activeTab === 'colors' ? (
          <>
            <section className="popup-section">
              <h2 className="popup-section-title">基本カラー</h2>
              <div className="popup-color-grid">
                {(
                  [
                    ['accentColor', 'アクセント', settings.accentColor],
                    ['panelBgColor', 'パネル背景', settings.panelBgColor],
                    ['textColor', '文字色', settings.textColor]
                  ] as const
                ).map(([key, label, val]) => (
                  <label key={key} className="popup-color-item">
                    <span>{label}</span>
                    <input
                      type="color"
                      aria-label={label}
                      value={val}
                      onChange={(e) => commitPatch({ [key]: e.target.value })}
                    />
                    <code className="mono">{val}</code>
                  </label>
                ))}
              </div>
            </section>

            <section className="popup-section">
              <h2 className="popup-section-title">クラウドタイマー種別</h2>
              <div className="popup-cloud-color-grid">
                {CLOUD_COLOR_ITEMS.map(({ key, label }) => {
                  const val = settings.cloudColors[key];
                  return (
                    <label
                      key={key}
                      className="popup-cloud-color-item"
                      style={{ '--kco-cloud-color': val } as CSSProperties}
                    >
                      <span className="popup-cloud-badge-preview" aria-hidden="true">
                        <CloudKindIcon kind={key} size={14} />
                      </span>
                      <span className="popup-grow">{label}</span>
                      <input
                        type="color"
                        aria-label={`${label}の色`}
                        value={val}
                        onChange={(e) =>
                          commitPatch({
                            cloudColors: { ...settings.cloudColors, [key]: e.target.value }
                          })
                        }
                      />
                    </label>
                  );
                })}
              </div>
              <button
                type="button"
                className="popup-btn popup-color-reset"
                disabled={isDefaultColors}
                onClick={() =>
                  commitPatch({
                    accentColor: DEFAULT_SETTINGS.accentColor,
                    panelBgColor: DEFAULT_SETTINGS.panelBgColor,
                    textColor: DEFAULT_SETTINGS.textColor,
                    cloudColors: { ...DEFAULT_CLOUD_COLORS }
                  })
                }
              >
                <IconReset size={15} />
                <span>色を初期値に戻す</span>
              </button>
            </section>
          </>
        ) : null}

        {activeTab === 'cards' ? (
          <>
            <section className="popup-section">
              <h2 className="popup-section-title">パネル上レイアウト編集</h2>
              <p className="popup-hint" style={{ margin: 0 }}>
                情報パネルの編集モードで、カードをドラッグして配置できます。別の枠の中央に落とすと同じ枠に入り、左端・右端では隣に並びます。
              </p>
              <label className="popup-row">
                <span className="popup-row-label">幅調整時のスナップ吸着</span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={settings.snapEnabled}
                  onChange={(e) => commitPatch({ snapEnabled: e.target.checked })}
                />
              </label>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  className="popup-btn popup-btn-accent"
                  style={{ flex: 1 }}
                  onClick={() => triggerTabAction('TOGGLE_INFO_EDIT')}
                >
                  <span>パネル上の編集を切替</span>
                </button>
                <button
                  type="button"
                  className={`popup-btn popup-btn-danger${confirmAction === 'resetCards' ? ' is-confirming' : ''}`}
                  onClick={() => {
                    if (confirmAction !== 'resetCards') {
                      setConfirmAction('resetCards');
                      return;
                    }
                    setConfirmAction(null);
                    commitPatch({ cards: createDefaultCards(), cardStacks: [] });
                  }}
                >
                  <IconReset size={13} />
                  <span>{confirmAction === 'resetCards' ? '本当に初期化?' : '配置を初期化'}</span>
                </button>
              </div>
              {tabFeedback ? (
                <div role="status" className="popup-feedback">{tabFeedback}</div>
              ) : null}
            </section>

            <section className="popup-section">
              <h2 className="popup-section-title">スタック切り替え</h2>
              {settings.cardStacks.length === 0 ? (
                <p className="popup-hint" style={{ margin: 0 }}>カードを同じ枠に入れると、ここで切り替えを設定できます。</p>
              ) : settings.cardStacks.map(stack => (
                <div className="popup-row-col" key={stack.id}>
                  <span className="popup-row-label">{stack.members.map(id => CARD_LABELS[id]).join(' / ')}</span>
                  <label className="popup-row">
                    <span>表示間隔（秒）</span>
                    <input
                      className="popup-input"
                      style={{ width: '76px' }}
                      type="number"
                      min={1}
                      max={60}
                      step={1}
                      value={stack.intervalSeconds}
                      onChange={(e) => {
                        const intervalSeconds = e.currentTarget.valueAsNumber;
                        if (Number.isInteger(intervalSeconds) && intervalSeconds >= 1 && intervalSeconds <= 60
                            && intervalSeconds !== stack.intervalSeconds) {
                          commitStackSettings(stack.id, { intervalSeconds });
                        }
                      }}
                    />
                  </label>
                  <label className="popup-row">
                    <span>演出</span>
                    <select
                      className="popup-select"
                      style={{ width: '130px' }}
                      value={stack.effect}
                      onChange={(e) => commitStackSettings(stack.id, { effect: e.target.value as CardStack['effect'] })}
                    >
                      {Object.entries(CARD_STACK_EFFECT_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </select>
                  </label>
                </div>
              ))}
            </section>

            <section className="popup-section">
              <h2 className="popup-section-title">自由記述・リスト</h2>
              <fieldset className="popup-list-mode">
                <legend>リストの表示モード</legend>
                <label>
                  <input
                    type="radio"
                    name="list-display-mode"
                    checked={settings.listDisplayMode === 'rotation'}
                    onChange={() => commitPatch({ listDisplayMode: 'rotation' as ListDisplayMode })}
                  />
                  順送り
                </label>
                <label>
                  <input
                    type="radio"
                    name="list-display-mode"
                    checked={settings.listDisplayMode === 'sortie'}
                    onChange={() => commitPatch({ listDisplayMode: 'sortie' as ListDisplayMode })}
                  />
                  出撃連動
                </label>
              </fieldset>
              {settings.listDisplayMode === 'rotation' ? (
                settings.cardStacks.some(stack => stack.members.includes('list')) ? (
                  <p className="popup-hint" style={{ margin: 0 }}>
                    リストの表示間隔は「スタック切り替え」側で管理されています。
                  </p>
                ) : (
                  <label className="popup-row">
                    <span className="popup-row-label">表示間隔（秒）</span>
                    <input
                      className="popup-input"
                      style={{ width: '76px' }}
                      type="number"
                      min={1}
                      max={60}
                      step={1}
                      value={settings.listRotationSeconds}
                      onChange={e => {
                        const seconds = e.currentTarget.valueAsNumber;
                        if (Number.isInteger(seconds) && seconds >= 1 && seconds <= 60) {
                          commitPatch({ listRotationSeconds: seconds });
                        }
                      }}
                    />
                  </label>
                )
              ) : null}
              <label className="popup-row-col">
                <span className="popup-row-label">自由記述テキスト</span>
                <input
                  type="text"
                  className="popup-input"
                  value={settings.freeText}
                  placeholder="配信メモや作戦内容"
                  onChange={(e) => commitPatch({ freeText: e.target.value })}
                />
              </label>
              <label className="popup-row">
                <span className="popup-row-label">自由記述スクロール</span>
                <select
                  className="popup-select"
                  style={{ width: '130px' }}
                  value={settings.freeTextScrollMode}
                  onChange={(e) =>
                    commitPatch({ freeTextScrollMode: e.target.value as ScrollMode })
                  }
                >
                  <option value="normal">通常マーキー</option>
                  <option value="circular">ループ連続</option>
                </select>
              </label>
              {(() => {
                const currentList = settings.lists.find(item => item.id === editMapPage) ?? settings.lists[0] ?? null;
                const updateCurrentList = (updater: (item: ListPageData) => ListPageData) => {
                  if (!currentList) return;
                  const lists = settings.lists.map(item => (item.id === currentList.id ? updater(item) : item));
                  commitPatch({ lists });
                };
                const createNewList = () => {
                  const id = `list_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                  const rawTitle = '新しいリスト';
                  const parsed = parseListTitle(rawTitle);
                  const created: ListPageData = {
                    id,
                    rawTitle,
                    mapKey: parsed.mapKey,
                    title: parsed.title,
                    list: '',
                    drops: []
                  };
                  setEditMapPage(id);
                  commitPatch({ lists: [...settings.lists, created], activeListId: id });
                };

                return (
                  <>
                    <div className="popup-row">
                      <span className="popup-row-label">リスト一覧 ({settings.lists.length}件)</span>
                      <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                        <select
                          className="popup-select"
                          aria-label="編集するリストを選択"
                          style={{ width: '130px' }}
                          value={currentList?.id ?? ''}
                          disabled={settings.lists.length === 0}
                          onChange={(e) => {
                            const next = e.target.value;
                            setEditMapPage(next);
                            commitPatch({ activeListId: next });
                          }}
                        >
                          {settings.lists.length === 0 ? (
                            <option value="">(リストなし)</option>
                          ) : (
                            settings.lists.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.rawTitle || '(無題)'}
                              </option>
                            ))
                          )}
                        </select>
                        <button
                          type="button"
                          className="popup-btn"
                          title="新しいリストを作成"
                          aria-label="新しいリストを作成"
                          onClick={createNewList}
                        >
                          <IconPlus size={14} />
                        </button>
                        {currentList ? (
                          <button
                            type="button"
                            className={`popup-btn popup-btn-danger${confirmAction === 'deleteList' ? ' is-confirming' : ''}`}
                            title={confirmAction === 'deleteList' ? 'もう一度押して削除' : '選択中のリストを削除'}
                            aria-label={confirmAction === 'deleteList' ? '本当に選択中のリストを削除' : '選択中のリストを削除'}
                            onClick={() => {
                              if (confirmAction !== 'deleteList') {
                                setConfirmAction('deleteList');
                                return;
                              }
                              setConfirmAction(null);
                              const nextLists = settings.lists.filter(item => item.id !== currentList.id);
                              const nextId = nextLists[0]?.id ?? null;
                              setEditMapPage(nextId ?? '');
                              commitPatch({
                                lists: nextLists,
                                activeListId: settings.activeListId === currentList.id ? nextId : settings.activeListId
                              });
                            }}
                          >
                            <IconTrash size={14} />
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {currentList ? (
                      <>
                        <label className="popup-row-col">
                          <span className="popup-row-label">
                            見出し（例: [1-5] キラ付け周回 ⚓ / 今日の目標）
                          </span>
                          <input
                            type="text"
                            className="popup-input"
                            value={currentList.rawTitle}
                            placeholder="[1-5] キラ付け周回 ⚓"
                            onChange={(e) => {
                              const rawTitle = e.target.value;
                              const parsed = parseListTitle(rawTitle);
                              updateCurrentList(item => ({
                                ...item,
                                rawTitle,
                                mapKey: parsed.mapKey,
                                title: parsed.title
                              }));
                            }}
                          />
                        </label>
                        <div className="popup-row-col">
                          <span className="popup-row-label">
                            リスト項目（全角は自動で半角に正規化）
                          </span>
                          <NormalizedInput
                            value={currentList.list}
                            ariaLabel="リスト項目"
                            placeholder="周回:+0, 撤退:+0, ボスS:+0, バケツ:+0"
                            onCommit={(nextList) => updateCurrentList(item => ({ ...item, list: nextList }))}
                          />
                          {(() => {
                            const syntaxErr = validateListSyntax(currentList.list);
                            return syntaxErr ? (
                              <p className="popup-hint" style={{ margin: '2px 0 0', color: 'var(--kco-danger)' }}>
                                {syntaxErr}
                              </p>
                            ) : null;
                          })()}
                          <p className="popup-hint" style={{ margin: '2px 0 0' }}>
                            予約語: 周回 / 撤退 / ボス / S勝利 / ボスS / A勝利 / バケツ / 海域名 / 艦娘名
                          </p>
                          <p className="popup-hint" style={{ margin: '2px 0 0' }}>
                            確率記法: 名前:0.81%（単発） / 名前:~0.81%（上位%・出撃で自動+1）
                          </p>
                        </div>
                      </>
                    ) : null}
                  </>
                );
              })()}
            </section>

            <section className="popup-section">
              <h2 className="popup-section-title">リーダー連携・海域自動作成・ドロップ</h2>
              <label className="popup-row">
                <span className="popup-row-label">リーダー自動連携</span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={settings.readerSyncEnabled}
                  onChange={(e) => commitPatch({ readerSyncEnabled: e.target.checked })}
                />
              </label>
              <div className={settings.readerSyncEnabled ? 'popup-row-col' : 'popup-subsection-muted'}>
                <label className="popup-row">
                  <span className="popup-row-label">未登録の海域を自動でリスト作成する</span>
                  <input
                    type="checkbox"
                    role="switch"
                    disabled={!settings.readerSyncEnabled}
                    checked={settings.autoCreateMapList}
                    onChange={(e) => commitPatch({ autoCreateMapList: e.target.checked })}
                  />
                </label>
                <div className="popup-row-col">
                  <span className="popup-row-label">新規海域ページの初期テンプレート</span>
                  <NormalizedInput
                    value={settings.newMapListTemplate}
                    ariaLabel="新規海域ページの初期テンプレート"
                    disabled={!settings.readerSyncEnabled}
                    placeholder="周回:+0, 撤退:+0, ボスS:+0, バケツ:+0"
                    onCommit={(next) => commitPatch({ newMapListTemplate: next })}
                  />
                </div>
                <label className="popup-row">
                  <span className="popup-row-label">ドロップ表示順</span>
                  <select
                    className="popup-select"
                    style={{ width: '130px' }}
                    disabled={!settings.readerSyncEnabled}
                    value={settings.dropSortMode}
                    onChange={(e) =>
                      commitPatch({ dropSortMode: e.target.value as DropSortMode })
                    }
                  >
                    <option value="count">多い順 (上位 n 件)</option>
                    <option value="recent">直近 n 件</option>
                  </select>
                </label>
                <label className="popup-row">
                  <span className="popup-row-label">表示件数 (n)</span>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    disabled={!settings.readerSyncEnabled}
                    className="popup-input"
                    style={{ width: '76px' }}
                    value={settings.dropRecentLimit}
                    onChange={(e) =>
                      commitPatch({
                        dropRecentLimit: Math.max(
                          1,
                          Math.min(30, Number.parseInt(e.target.value || '5', 10) || 5)
                        )
                      })
                    }
                  />
                </label>
              </div>
              {(() => {
                const targetList = settings.lists.find(item => item.id === editMapPage) ?? settings.lists[0] ?? null;
                const count = targetList?.drops.length ?? 0;
                return (
                  <div className="popup-row">
                    <span className="popup-row-label">
                      {targetList ? `${targetList.rawTitle || '(無題)'} のドロップ記録 (${count}件)` : 'ドロップ記録 (0件)'}
                    </span>
                    <button
                      type="button"
                      className={`popup-btn popup-btn-danger${confirmAction === 'clearDrops' ? ' is-confirming' : ''}`}
                      disabled={!targetList || count === 0}
                      onClick={() => {
                        if (!targetList) return;
                        if (confirmAction !== 'clearDrops') {
                          setConfirmAction('clearDrops');
                          return;
                        }
                        setConfirmAction(null);
                        const lists = settings.lists.map(item => (
                          item.id === targetList.id ? { ...item, drops: [] } : item
                        ));
                        commitPatch({ lists });
                      }}
                    >
                      {confirmAction === 'clearDrops' ? '本当にクリア?' : 'クリア'}
                    </button>
                  </div>
                );
              })()}
            </section>

            <section className="popup-section">
              <h2 className="popup-section-title">BGM・スクロール速度</h2>
              <label className="popup-row">
                <span className="popup-row-label">BGM 連携 (ローカル SSE 5001)</span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={settings.bgmEnabled}
                  onChange={(e) => commitPatch({ bgmEnabled: e.target.checked })}
                />
              </label>
              <div className={settings.bgmEnabled ? 'popup-row-col' : 'popup-subsection-muted'}>
                <label className="popup-row">
                  <span className="popup-row-label">BGM ヘッダー記号</span>
                  <input
                    type="text"
                    className="popup-input"
                    disabled={!settings.bgmEnabled}
                    style={{ width: '80px', textAlign: 'center' }}
                    value={settings.bgmHeader}
                    onChange={(e) => commitPatch({ bgmHeader: e.target.value })}
                  />
                </label>
                <label className="popup-row">
                  <span className="popup-row-label">BGM スクロール</span>
                  <select
                    className="popup-select"
                    disabled={!settings.bgmEnabled}
                    style={{ width: '130px' }}
                    value={settings.bgmScrollMode}
                    onChange={(e) => commitPatch({ bgmScrollMode: e.target.value as ScrollMode })}
                  >
                    <option value="normal">通常マーキー</option>
                    <option value="circular">ループ連続</option>
                  </select>
                </label>
              </div>
              <AppearanceRange
                label="スクロール速度"
                unit=""
                value={settings.scrollSpeed}
                min={1}
                max={100}
                step={1}
                onCommit={(value) => commitPatch({ scrollSpeed: value })}
              />
            </section>
          </>
        ) : null}

        {activeTab === 'timer' ? (
          <>
            <section className="popup-section">
              <h2 className="popup-section-title">表示モード・通知</h2>
              <label className="popup-row">
                <span className="popup-row-label">動作中のみタイマー表示</span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={settings.timerMode === 'auto'}
                  onChange={(e) =>
                    commitPatch({ timerMode: e.target.checked ? 'auto' : 'always' })
                  }
                />
              </label>
              <label className="popup-row">
                <span className="popup-row-label">完了時デスクトップ通知</span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={settings.timerNotify}
                  onChange={(e) => commitPatch({ timerNotify: e.target.checked })}
                />
              </label>
            </section>

            <section className="popup-section">
              <h2 className="popup-section-title">プリセット（分・空欄で非表示）</h2>
              <div className="preset-grid">
                {[0, 1, 2, 3].map((idx) => (
                  <input
                    key={idx}
                    type="number"
                    aria-label={`タイマープリセット ${idx + 1}（分）`}
                    className="popup-input mono"
                    min={1}
                    max={999}
                    placeholder="-"
                    value={settings.timerPresets[idx] ?? ''}
                    onChange={(e) => handlePresetChange(idx, e.target.value)}
                  />
                ))}
              </div>
            </section>

            <section className="popup-section">
              <h2 className="popup-section-title">母港給糧艦システム設定</h2>
              <label className="popup-row">
                <span className="popup-row-label">回復間隔（分）</span>
                <input
                  type="number"
                  className="popup-input mono"
                  style={{ width: '80px', textAlign: 'center' }}
                  min={1}
                  max={60}
                  value={settings.portSupplyInterval}
                  onChange={(e) =>
                    commitPatch({ portSupplyInterval: Number(e.target.value) || 15 })
                  }
                />
              </label>
              <label className="popup-row">
                <span className="popup-row-label">1回の回復量</span>
                <input
                  type="number"
                  className="popup-input mono"
                  style={{ width: '80px', textAlign: 'center' }}
                  min={1}
                  max={54}
                  value={settings.portSupplyAmount}
                  onChange={(e) => commitPatch({ portSupplyAmount: Number(e.target.value) || 2 })}
                />
              </label>
            </section>
          </>
        ) : null}

        {activeTab === 'cloud' ? (
          <section className="popup-section">
            <h2 className="popup-section-title">Cloudflare (kancolle-notify) 連携</h2>
            <label className="popup-row">
              <span className="popup-row-label">クラウド連携を有効にする</span>
              <input
                type="checkbox"
                role="switch"
                checked={settings.cloudNotifyEnabled}
                onChange={(e) => commitPatch({ cloudNotifyEnabled: e.target.checked })}
              />
            </label>
            {registered && !registration ? (
              <>
                <div className="popup-row-col">
                  <span className="popup-row-label">Worker URL</span>
                  <span className="mono" style={{ overflowWrap: 'anywhere' }}>{settings.cloudNotifyUrl}</span>
                </div>
                <div className="popup-row">
                  <span style={{ overflowWrap: 'anywhere' }}>
                    {`端末名　${settings.cloudDeviceName}`}
                  </span>
                  <span>登録済み</span>
                </div>
                <div className="popup-row">
                  <button className="popup-btn popup-btn-accent" disabled={cloudBusy}
                    onClick={() => void handleCloudTest()}>接続テスト</button>
                  <button className="popup-btn" disabled={cloudBusy} onClick={() => {
                    setRegistration(draft);
                    setCloudTestState({ kind: 'idle', text: '' });
                  }}>再登録</button>
                </div>
              </>
            ) : (
              <>
                <label className="popup-row-col">
                  <span className="popup-row-label">Worker URL</span>
                  <input type="url" className="popup-input mono" disabled={cloudBusy}
                    placeholder="https://kancolle-notify.example.workers.dev"
                    value={draft.url} onChange={(e) => setRegistration({ ...draft, url: e.target.value })} />
                </label>
                <label className="popup-row-col">
                  <span className="popup-row-label">端末名</span>
                  <input className="popup-input" maxLength={100} disabled={cloudBusy}
                    value={draft.name} onChange={(e) => setRegistration({ ...draft, name: e.target.value })} />
                </label>
                <label className="popup-row-col">
                  <span className="popup-row-label">招待コード</span>
                  <input className="popup-input mono" autoComplete="off" maxLength={128} disabled={cloudBusy}
                    value={draft.code} onChange={(e) => setRegistration({ ...draft, code: e.target.value })} />
                </label>
                <div className="popup-row">
                  <button className="popup-btn popup-btn-accent"
                    disabled={cloudBusy || !draft.url.trim() || !draft.name.trim() || !draft.code.trim()}
                    onClick={() => void handleRegistration()}>端末登録</button>
                  {registered && <button className="popup-btn" disabled={cloudBusy} onClick={() => {
                    setRegistration(null);
                    setCloudTestState({ kind: 'idle', text: '' });
                  }}>キャンセル</button>}
                </div>
              </>
            )}
            {cloudTestState.text ? (
              <div
                role="status"
                className={`popup-status-box${
                  cloudTestState.kind === 'ok'
                    ? ' is-ok'
                    : cloudTestState.kind === 'err'
                      ? ' is-err'
                      : ''
                }`}
              >
                {cloudTestState.text}
              </div>
            ) : null}
          </section>
        ) : null}
      </main>
    </div>
  );
}
