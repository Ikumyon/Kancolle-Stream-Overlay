import { useCallback, useEffect, useState } from 'react';
import {
  IconBrand,
  IconCheck,
  IconCloud,
  IconDisplay,
  IconEdit,
  IconInfo,
  IconReset,
  IconTimer
} from '../shared/Icons.tsx';
import { fetchActiveCloudTimers } from '../shared/cloudApi.ts';
import {
  createDefaultCards,
  DEFAULT_SETTINGS,
  loadSettings,
  normalizePresets,
  saveSettings,
  subscribeSettings
} from '../shared/settings.ts';
import type { OverlaySettings, ScrollMode } from '../shared/types.ts';

type TabId = 'display' | 'cards' | 'timer' | 'cloud';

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
  const [saveLabel, setSaveLabel] = useState<string>('自動保存');
  const [cloudTestState, setCloudTestState] = useState<{
    kind: 'idle' | 'ok' | 'err';
    text: string;
  }>({ kind: 'idle', text: '' });

  useEffect(() => {
    void loadSettings().then((loaded) => setSettings(loaded));
    return subscribeSettings((next) => setSettings(next));
  }, []);

  const commitPatch = useCallback((patch: Partial<OverlaySettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      void saveSettings(next).then(() => {
        setSaveLabel('保存済み');
      });
      return next;
    });
  }, []);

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
              <div className="popup-row">
                <span className="popup-row-label">背景不透明度</span>
                <div className="popup-range-wrap">
                  <input
                    type="range"
                    className="popup-range"
                    min={0}
                    max={100}
                    value={Math.round(settings.bgOpacity * 100)}
                    onChange={(e) => commitPatch({ bgOpacity: Number(e.target.value) / 100 })}
                  />
                  <span className="popup-range-val mono">{Math.round(settings.bgOpacity * 100)}%</span>
                </div>
              </div>
              <div className="popup-row">
                <span className="popup-row-label">ぼかし強度 (Blur)</span>
                <div className="popup-range-wrap">
                  <input
                    type="range"
                    className="popup-range"
                    min={0}
                    max={20}
                    value={settings.blur}
                    onChange={(e) => commitPatch({ blur: Number(e.target.value) })}
                  />
                  <span className="popup-range-val mono">{settings.blur}px</span>
                </div>
              </div>
              <div className="popup-row">
                <span className="popup-row-label">表示倍率 (Scale)</span>
                <div className="popup-range-wrap">
                  <input
                    type="range"
                    className="popup-range"
                    min={50}
                    max={150}
                    step={5}
                    value={Math.round(settings.scale * 100)}
                    onChange={(e) => commitPatch({ scale: Number(e.target.value) / 100 })}
                  />
                  <span className="popup-range-val mono">{settings.scale.toFixed(2)}x</span>
                </div>
              </div>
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
                情報パネル右上の「編集」から、パネル上で直接カードのドラッグ並替・行移動・境界スナップ幅調整・左上の「AUTO/手動」で自動幅切替・右上の「×」で非表示が行えます。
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
                  onClick={() => commitPatch({ cards: createDefaultCards() })}
                >
                  <IconReset size={13} />
                  <span>配置を初期化</span>
                </button>
              </div>
            </section>

            <section className="popup-section">
              <div className="popup-section-title">自由記述・リスト</div>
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
              <div className="popup-row-col">
                <span className="popup-row-label">リスト見出し</span>
                <input
                  type="text"
                  className="popup-input"
                  value={settings.customTitle}
                  placeholder="例: 周回"
                  onChange={(e) => commitPatch({ customTitle: e.target.value })}
                />
              </div>
              <div className="popup-row-col">
                <span className="popup-row-label">リスト項目（+値/上限, -値/下限, 通常削除）</span>
                <input
                  type="text"
                  className="popup-input"
                  value={settings.customList}
                  placeholder="出撃:+0/5, バケツ:-3/0, 道中支援"
                  onChange={(e) => commitPatch({ customList: e.target.value })}
                />
              </div>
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
