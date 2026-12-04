import { useEffect, useRef, useState } from 'react';
import type { NowPlayingData } from '../../shared/types.ts';

export interface MediaFeedsState {
  bgmText: string;
  senkaText: string;
}

export function useMediaFeeds(bgmEnabled: boolean): MediaFeedsState {
  const lastNowPlayingRef = useRef<NowPlayingData | null>(null);
  const [nowPlayingTitle, setNowPlayingTitle] = useState<string>('');
  const [senkaText, setSenkaText] = useState<string>('--');

  useEffect(() => {
    const hasStorage =
      typeof globalThis.chrome !== 'undefined' && Boolean(globalThis.chrome?.storage?.local);

    if (hasStorage) {
      chrome.storage.local.get(['nowplaying'], (result) => {
        const data = (result?.nowplaying ?? null) as NowPlayingData | null;
        lastNowPlayingRef.current = data;
        if (data && typeof data.title === 'string') {
          setNowPlayingTitle(data.title);
        }
      });
    }

    const onStorageChange = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string
    ) => {
      if (areaName !== 'local' || !changes.nowplaying) return;
      const data = (changes.nowplaying.newValue ?? null) as NowPlayingData | null;
      lastNowPlayingRef.current = data;
      if (data && typeof data.title === 'string') {
        setNowPlayingTitle(data.title);
      }
    };

    if (hasStorage && chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener(onStorageChange);
    }

    const handleSenkaEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ senka?: unknown }>).detail;
      if (!detail || detail.senka === undefined) return;
      setSenkaText(String(detail.senka));
    };

    const handleSenkaMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const msg = event.data as
        | { source?: string; type?: string; version?: number; senka?: number }
        | undefined;
      if (msg?.source !== 'kco-senka-reader' || msg.type !== 'snapshot' || msg.version !== 1) {
        return;
      }
      if (typeof msg.senka !== 'number' || !Number.isFinite(msg.senka) || msg.senka < 0) return;
      setSenkaText(msg.senka.toFixed(2));
    };

    window.addEventListener('kco:update-senka', handleSenkaEvent);
    window.addEventListener('message', handleSenkaMessage);
    window.postMessage(
      { source: 'kco-overlay', type: 'senka-ready' },
      window.location.origin
    );

    return () => {
      if (hasStorage && chrome.storage?.onChanged) {
        chrome.storage.onChanged.removeListener(onStorageChange);
      }
      window.removeEventListener('kco:update-senka', handleSenkaEvent);
      window.removeEventListener('message', handleSenkaMessage);
    };
  }, []);

  const bgmText = !bgmEnabled
    ? '連動機能無効'
    : nowPlayingTitle || '接続待機中...';

  return { bgmText, senkaText };
}
