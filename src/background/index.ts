import { loadSettings, SETTINGS_STORAGE_KEY } from '../shared/settings.ts';

const SSE_URL = 'http://127.0.0.1:5001/sse';
let eventSource: EventSource | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

function clearConnection(): void {
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
}

function connectSSE(): void {
  void loadSettings().then((settings) => {
    clearConnection();
    if (!settings.bgmEnabled) {
      return;
    }

    eventSource = new EventSource(SSE_URL);

    eventSource.addEventListener('nowplaying', (event: MessageEvent) => {
      try {
        const data = JSON.parse(String(event.data));
        chrome.storage.local.set({ nowplaying: data });
      } catch (err) {
        console.error('[KCO-Background] JSON Parse Error:', err);
      }
    });

    eventSource.onerror = () => {
      clearConnection();
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connectSSE();
      }, 5000);
    };
  });
}

connectSSE();

chrome.runtime.onMessage.addListener((message: { type?: string }) => {
  if (message?.type === 'NOTIFY_TIMER_END') {
    const iconUrl = chrome.runtime.getURL('icon.png');
    chrome.notifications.create({
      type: 'basic',
      iconUrl,
      title: '艦これオーバーレイ',
      message: 'タイマーが終了しました（回復完了）',
      priority: 2
    });
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[SETTINGS_STORAGE_KEY]) return;
  const change = changes[SETTINGS_STORAGE_KEY];
  const wasEnabled = (change.oldValue as { bgmEnabled?: boolean } | undefined)?.bgmEnabled === true;
  const isEnabled = (change.newValue as { bgmEnabled?: boolean } | undefined)?.bgmEnabled === true;
  if (wasEnabled !== isEnabled) {
    connectSSE();
  }
});
