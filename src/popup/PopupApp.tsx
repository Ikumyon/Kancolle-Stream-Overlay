import { useCallback, useEffect, useRef, useState } from 'react';
import {
  IconBrand,
  IconCheck,
  IconCloud,
  IconDisplay,
  IconEdit,
  IconInfo,
  IconPlus,
  IconReset,
  IconTimer,
  IconTrash
} from '../shared/Icons.tsx';
import { fetchActiveCloudTimers } from '../shared/cloudApi.ts';
import { normalizeListChars, normalizeListInput, parseListTitle, validateListSyntax } from '../shared/listParser.ts';
import {
  CARD_LABELS,
  createDefaultCards,
  DEFAULT_SETTINGS,
  loadSettings,
  normalizePresets,
  subscribeSettings,
  updateSettings
} from '../shared/settings.ts';
import type { CardStack, DropSortMode, ListDisplayMode, ListPageData, OverlaySettings, ScrollMode } from '../shared/types.ts';
import { CARD_STACK_EFFECT_LABELS } from '../shared/types.ts';

type TabId = 'display' | 'cards' | 'timer' | 'cloud';

interface NormalizedInputProps {
  value: string;
  placeholder?: string;
  onCommit: (next: string) => void;
}

/** 入力確定時に強制的に半角正規化する入力欄（IME変換中は邪魔しない） */
function NormalizedInput({ value, placeholder, onCommit }: NormalizedInputProps) {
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
  const [draft, setDraft] = useState<string | null>(null);
  const displayedValue = value.toFixed(decimals);

  const commitNumber = (inputValue: number) => {
    setDraft(null);
    if (draft === null || !Number.isFinite(inputValue)) return;

    const bounded = Math.min(max, Math.max(min, inputValue));
    const steps = Math.round((bounded - min) / step);
    const next = Number((min + steps * step).toFixed(decimals));
    if (next !== value) onCommit(next);
  };

  return (
    <div className="popup-row">
      <span className="popup-row-label">{label}</span>
      <div className="popup-range-wrap">
        <input
          type="range"
          className="popup-range"
          aria-label={label}
          min={min}
          max={max}
          step={step}
          value={displayedValue}
          onChange={(e) => {
            setDraft(null);
            onCommit(e.currentTarget.valueAsNumber);
          }}
        />
        <div className="popup-range-number mono">
          <input
            type="number"
            className="popup-input popup-range-input mono"
            aria-label={`${label}（${unit}）`}
            min={min}
            max={max}
            step={step}
            value={draft ?? displayedValue}
            onChange={(e) => setDraft(e.currentTarget.value)}
            onBlur={(e) => commitNumber(e.currentTarget.valueAsNumber)}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          />
          <span aria-hidden="true">{unit}</span>
        </div>
      </div>
    </div>
  );
}

function sendToActiveTab(message: { type: string }): void {
  if (typeof globalThis.chrome === 'undefined' || !chrome.tabs?.query) return;
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tabId = tabs?.[0]?.id;
    if (typeof tabId === 'number') {
      chrome.tabs.sendMessage(tabId, message, () => {
        // コンテンツスクリプト未注入ページ等でのエラーは無視
        void chrome.runtime?.lastError;
      });
    }
  });
}

export function PopupApp() {
  const [activeTab, setActiveTab] = useState<TabId>('display');
  const [settings, setSettings] = useState<OverlaySettings>(DEFAULT_SETTINGS);
  const [editMapPage, setEditMapPage] = useState<string>('ALL');
  const [saveLabel, setSaveLabel] = useState<string>('自動保存');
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

  const commitPatch = useCallback((patch: Partial<OverlaySettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
    void updateSettings(patch).then(() => setSaveLabel('保存済み'));
  }, []);

  const commitStackSettings = (id: string, patch: Partial<Pick<CardStack, 'intervalSeconds' | 'effect'>>) => {
    const update = (stacks: CardStack[]) => stacks.map(stack => stack.id === id ? { ...stack, ...patch } : stack);
    setSettings((prev) => ({ ...prev, cardStacks: update(prev.cardStacks) }));
    void updateSettings(current => ({ cardStacks: update(current.cardStacks) })).then(() => setSaveLabel('保存済み'));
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

  const handleCloudTest = async () => {
    setCloudTestState({ kind: 'idle', text: '接続確認中...' });
    const result = await fetchActiveCloudTimers({
      enabled: true,
      url: settings.cloudNotifyUrl,
      token: settings.cloudNotifyToken
    });
    if (!result.ok) {
      setCloudTestState({ kind: 'err', text: result.error || '接続失敗' });
      return;
    }
    setCloudTestState({
      kind: 'ok',
      text: `✓ 接続成功（稼働中タイマー ${result.data?.length ?? 0}件）`
    });
  };

  return (
    <div className="popup-frame">
      <header className="popup-header">
        <div className="popup-header-title">
          <IconBrand size={18} />
          <span>Kancolle Overlay</span>
        </div>
        <span className="popup-autosave-pill">
          <IconCheck size={11} />
          <span>{saveLabel}</span>
        </span>
      </header>

      <nav className="popup-tabs" role="tablist">
        {(
          [
            ['display', '表示', <IconDisplay key="d" size={13} />],
            ['cards', '情報カード', <IconInfo key="c" size={13} />],
            ['timer', 'タイマー', <IconTimer key="t" size={13} />],
            ['cloud', 'クラウド', <IconCloud key="cl" size={13} />]
          ] as const
        ).map(([id, label, icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            className={`popup-tab${activeTab === id ? ' is-active' : ''}`}
            onClick={() => setActiveTab(id)}
          >
            {icon}
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <main className="popup-body">
        {activeTab === 'display' ? (
          <>
            <section className="popup-section">
              <div className="popup-section-title">パネル表示・枠</div>
              <div className="popup-row">
                <span className="popup-row-label">タイマーパネル表示</span>
                <label className="kco-switch">
                  <input
                    type="checkbox"
                    checked={settings.timerVisible}
                    onChange={(e) => commitPatch({ timerVisible: e.target.checked })}
                  />
                  <span className="kco-switch-track" />
                </label>
              </div>
              <div className="popup-row">
                <span className="popup-row-label">情報パネル表示</span>
                <label className="kco-switch">
                  <input
                    type="checkbox"
                    checked={settings.infoVisible}
                    onChange={(e) => commitPatch({ infoVisible: e.target.checked })}
                  />
                  <span className="kco-switch-track" />
                </label>
              </div>
              <div className="popup-row">
                <span className="popup-row-label">コントロールパネル表示</span>
                <label className="kco-switch">
                  <input
                    type="checkbox"
                    checked={settings.controlVisible}
                    onChange={(e) => commitPatch({ controlVisible: e.target.checked })}
                  />
                  <span className="kco-switch-track" />
                </label>
              </div>
              <div className="popup-row">
                <span className="popup-row-label">タイマー枠・背景</span>
                <label className="kco-switch">
                  <input
                    type="checkbox"
                    checked={settings.timerFrame}
                    onChange={(e) => commitPatch({ timerFrame: e.target.checked })}
                  />
                  <span className="kco-switch-track" />
                </label>
              </div>
              <div className="popup-row">
                <span className="popup-row-label">情報パネル枠・背景</span>
                <label className="kco-switch">
                  <input
                    type="checkbox"
                    checked={settings.infoFrame}
                    onChange={(e) => commitPatch({ infoFrame: e.target.checked })}
                  />
                  <span className="kco-switch-track" />
                </label>
              </div>
              <div className="popup-row">
                <span className="popup-row-label">タイマーのクリック透過</span>
                <label className="kco-switch">
                  <input
                    type="checkbox"
                    checked={settings.timerClickThrough}
                    onChange={(e) => commitPatch({ timerClickThrough: e.target.checked })}
                  />
                  <span className="kco-switch-track" />
                </label>
              </div>
              <div className="popup-row">
                <span className="popup-row-label">画面内テンキー有効</span>
                <label className="kco-switch">
                  <input
                    type="checkbox"
                    checked={settings.numpadEnabled}
                    onChange={(e) => commitPatch({ numpadEnabled: e.target.checked })}
                  />
                  <span className="kco-switch-track" />
                </label>
              </div>
            </section>

            <section className="popup-section">
              <div className="popup-section-title">外観・位置</div>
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
                label="ぼかし強度 (Blur)"
                unit="px"
                value={settings.blur}
                min={0}
                max={20}
                step={1}
                onCommit={(value) => commitPatch({ blur: value })}
              />
              <AppearanceRange
                label="表示倍率 (Scale)"
                unit="x"
                value={settings.scale}
                min={0.5}
                max={1.5}
                step={0.05}
                decimals={2}
                onCommit={(value) => commitPatch({ scale: value })}
              />
              <button
                type="button"
                className="popup-btn popup-btn-accent"
                onClick={() => sendToActiveTab({ type: 'RESET_POSITION' })}
              >
                <IconReset size={14} />
                <span>全パネルを中央位置へリセット</span>
              </button>
            </section>
          </>
        ) : null}

        {activeTab === 'cards' ? (
          <>
            <section className="popup-section">
              <div className="popup-section-title">パネル上レイアウト編集</div>
              <p className="popup-hint" style={{ margin: 0 }}>
                情報パネルの編集モードで、カードをドラッグして配置できます。別の枠の中央に落とすと同じ枠に入り、左端・右端では隣に並びます。
              </p>
              <div className="popup-row">
                <span className="popup-row-label">幅調整時のスナップ吸着</span>
                <label className="kco-switch">
                  <input
                    type="checkbox"
                    checked={settings.snapEnabled}
                    onChange={(e) => commitPatch({ snapEnabled: e.target.checked })}
                  />
                  <span className="kco-switch-track" />
                </label>
              </div>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  className="popup-btn popup-btn-accent"
                  style={{ flex: 1 }}
                  onClick={() => sendToActiveTab({ type: 'TOGGLE_INFO_EDIT' })}
                >
                  <IconEdit size={13} />
                  <span>パネル上の編集を切替</span>
                </button>
                <button
                  type="button"
                  className="popup-btn"
                  onClick={() => commitPatch({ cards: createDefaultCards(), cardStacks: [] })}
                >
                  <IconReset size={13} />
                  <span>配置を初期化</span>
                </button>
              </div>
            </section>

            <section className="popup-section">
              <div className="popup-section-title">スタック切り替え</div>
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
                      defaultValue={stack.intervalSeconds}
                      onChange={(e) => {
                        const intervalSeconds = e.currentTarget.valueAsNumber;
                        if (Number.isInteger(intervalSeconds) && intervalSeconds >= 1 && intervalSeconds <= 60
                            && intervalSeconds !== stack.intervalSeconds) {
                          commitStackSettings(stack.id, { intervalSeconds });
                        }
                      }}
                      onBlur={(e) => {
                        const input = e.currentTarget;
                        const intervalSeconds = Number.isFinite(input.valueAsNumber)
                          ? Math.min(60, Math.max(1, Math.round(input.valueAsNumber)))
                          : stack.intervalSeconds;
                        input.value = String(intervalSeconds);
                        if (intervalSeconds !== stack.intervalSeconds) commitStackSettings(stack.id, { intervalSeconds });
                      }}
                      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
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
              <div className="popup-section-title">自由記述・リスト</div>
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
              {settings.listDisplayMode === 'rotation' && !settings.cardStacks.some(stack => stack.members.includes('list')) ? (
                <label className="popup-row">
                  <span className="popup-row-label">表示間隔（秒）</span>
                  <input
                    className="popup-input"
                    style={{ width: '76px' }}
                    type="number"
                    min={1}
                    max={60}
                    step={1}
                    defaultValue={settings.listRotationSeconds}
                    onChange={e => {
                      const seconds = e.currentTarget.valueAsNumber;
                      if (Number.isInteger(seconds) && seconds >= 1 && seconds <= 60) {
                        commitPatch({ listRotationSeconds: seconds });
                      }
                    }}
                    onBlur={e => { e.currentTarget.value = String(settings.listRotationSeconds); }}
                  />
                </label>
              ) : null}
              <div className="popup-row-col">
                <span className="popup-row-label">自由記述テキスト</span>
                <input
                  type="text"
                  className="popup-input"
                  value={settings.freeText}
                  placeholder="配信メモや作戦内容"
                  onChange={(e) => commitPatch({ freeText: e.target.value })}
                />
              </div>
              <div className="popup-row">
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
              </div>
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
                            className="popup-btn"
                            title="選択中のリストを削除"
                            aria-label="選択中のリストを削除"
                            onClick={() => {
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
                        <div className="popup-row-col">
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
                        </div>
                        <div className="popup-row-col">
                          <span className="popup-row-label">
                            リスト項目（全角は自動で半角に正規化）
                          </span>
                          <NormalizedInput
                            value={currentList.list}
                            placeholder="周回:+0, 撤退:+0, ボスS:+0, バケツ:+0"
                            onCommit={(nextList) => updateCurrentList(item => ({ ...item, list: nextList }))}
                          />
                          {(() => {
                            const syntaxErr = validateListSyntax(currentList.list);
                            return syntaxErr ? (
                              <p className="popup-hint" style={{ margin: '2px 0 0', color: '#f87171' }}>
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
              <div className="popup-section-title">リーダー連携・海域自動作成・ドロップ</div>
              <div className="popup-row">
                <span className="popup-row-label">リーダー自動連携</span>
                <label className="kco-switch">
                  <input
                    type="checkbox"
                    checked={settings.readerSyncEnabled}
                    onChange={(e) => commitPatch({ readerSyncEnabled: e.target.checked })}
                  />
                  <span className="kco-switch-track" />
                </label>
              </div>
              <div className="popup-row">
                <span className="popup-row-label">未登録の海域を自動でリスト作成する</span>
                <label className="kco-switch">
                  <input
                    type="checkbox"
                    aria-label="未登録の海域を自動でリスト作成する"
                    checked={settings.autoCreateMapList}
                    onChange={(e) => commitPatch({ autoCreateMapList: e.target.checked })}
                  />
                  <span className="kco-switch-track" />
                </label>
              </div>
              <div className="popup-row-col">
                <span className="popup-row-label">新規海域ページの初期テンプレート</span>
                <NormalizedInput
                  value={settings.newMapListTemplate}
                  placeholder="周回:+0, 撤退:+0, ボスS:+0, バケツ:+0"
                  onCommit={(next) => commitPatch({ newMapListTemplate: next })}
                />
              </div>
              <div className="popup-row">
                <span className="popup-row-label">ドロップ表示順</span>
                <select
                  className="popup-select"
                  style={{ width: '130px' }}
                  value={settings.dropSortMode}
                  onChange={(e) =>
                    commitPatch({ dropSortMode: e.target.value as DropSortMode })
                  }
                >
                  <option value="count">多い順 (上位 n 件)</option>
                  <option value="recent">直近 n 件</option>
                </select>
              </div>
              <div className="popup-row">
                <span className="popup-row-label">表示件数 (n)</span>
                <input
                  type="number"
                  min={1}
                  max={30}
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
                      className="popup-btn"
                      disabled={!targetList || count === 0}
                      onClick={() => {
                        if (!targetList) return;
                        const lists = settings.lists.map(item => (
                          item.id === targetList.id ? { ...item, drops: [] } : item
                        ));
                        commitPatch({ lists });
                      }}
                    >
                      クリア
                    </button>
                  </div>
                );
              })()}
            </section>

            <section className="popup-section">
              <div className="popup-section-title">BGM・スクロール速度</div>
              <div className="popup-row">
                <span className="popup-row-label">BGM SSE 連動 (5001)</span>
                <label className="kco-switch">
                  <input
                    type="checkbox"
                    checked={settings.bgmEnabled}
                    onChange={(e) => commitPatch({ bgmEnabled: e.target.checked })}
                  />
                  <span className="kco-switch-track" />
                </label>
              </div>
              <div className="popup-row">
                <span className="popup-row-label">BGM ヘッダー記号</span>
                <input
                  type="text"
                  className="popup-input"
                  style={{ width: '80px', textAlign: 'center' }}
                  value={settings.bgmHeader}
                  onChange={(e) => commitPatch({ bgmHeader: e.target.value })}
                />
              </div>
              <div className="popup-row">
                <span className="popup-row-label">BGM スクロール</span>
                <select
                  className="popup-select"
                  style={{ width: '130px' }}
                  value={settings.bgmScrollMode}
                  onChange={(e) => commitPatch({ bgmScrollMode: e.target.value as ScrollMode })}
                >
                  <option value="normal">通常マーキー</option>
                  <option value="circular">ループ連続</option>
                </select>
              </div>
              <div className="popup-row">
                <span className="popup-row-label">スクロール速度</span>
                <div className="popup-range-wrap">
                  <input
                    type="range"
                    className="popup-range"
                    min={1}
                    max={100}
                    value={settings.scrollSpeed}
                    onChange={(e) => commitPatch({ scrollSpeed: Number(e.target.value) })}
                  />
                  <span className="popup-range-val mono">{settings.scrollSpeed}</span>
                </div>
              </div>
            </section>
          </>
        ) : null}

        {activeTab === 'timer' ? (
          <>
            <section className="popup-section">
              <div className="popup-section-title">表示モード・通知</div>
              <div className="popup-row">
                <span className="popup-row-label">動作中のみタイマー表示</span>
                <label className="kco-switch">
                  <input
                    type="checkbox"
                    checked={settings.timerMode === 'auto'}
                    onChange={(e) =>
                      commitPatch({ timerMode: e.target.checked ? 'auto' : 'always' })
                    }
                  />
                  <span className="kco-switch-track" />
                </label>
              </div>
              <div className="popup-row">
                <span className="popup-row-label">完了時デスクトップ通知</span>
                <label className="kco-switch">
                  <input
                    type="checkbox"
                    checked={settings.timerNotify}
                    onChange={(e) => commitPatch({ timerNotify: e.target.checked })}
                  />
                  <span className="kco-switch-track" />
                </label>
              </div>
            </section>

            <section className="popup-section">
              <div className="popup-section-title">プリセット（分・空欄で非表示）</div>
              <div className="preset-grid">
                {[0, 1, 2, 3].map((idx) => (
                  <input
                    key={idx}
                    type="number"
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
              <div className="popup-section-title">母港給糧艦システム設定</div>
              <div className="popup-row">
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
              </div>
              <div className="popup-row">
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
              </div>
            </section>
          </>
        ) : null}

        {activeTab === 'cloud' ? (
          <section className="popup-section">
            <div className="popup-section-title">Cloudflare (kancolle-notify) 連携</div>
            <div className="popup-row">
              <span className="popup-row-label">クラウド連携を有効にする</span>
              <label className="kco-switch">
                <input
                  type="checkbox"
                  checked={settings.cloudNotifyEnabled}
                  onChange={(e) => commitPatch({ cloudNotifyEnabled: e.target.checked })}
                />
                <span className="kco-switch-track" />
              </label>
            </div>
            <div className="popup-row-col">
              <span className="popup-row-label">Worker URL</span>
              <input
                type="url"
                className="popup-input mono"
                placeholder="https://kancolle-notify.example.workers.dev"
                value={settings.cloudNotifyUrl}
                onChange={(e) => commitPatch({ cloudNotifyUrl: e.target.value })}
              />
            </div>
            <div className="popup-row-col">
              <span className="popup-row-label">Bearer Token</span>
              <input
                type="password"
                className="popup-input mono"
                placeholder="任意"
                value={settings.cloudNotifyToken}
                onChange={(e) => commitPatch({ cloudNotifyToken: e.target.value })}
              />
            </div>
            <button
              type="button"
              className="popup-btn popup-btn-accent"
              onClick={() => void handleCloudTest()}
            >
              接続テスト
            </button>
            {cloudTestState.text ? (
              <div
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
