import { getCloudTargetTime } from './timerLogic.ts';
import type { CloudTimerItem } from './types.ts';

export interface CloudConnectionConfig {
  enabled: boolean;
  url: string;
  token: string;
}

export interface CloudRequestResult<T = unknown> {
  ok: boolean;
  status?: number;
  data?: T;
  error?: string;
}

async function cloudRequest<T = unknown>(
  config: CloudConnectionConfig,
  path: string,
  options: { method?: string; body?: unknown } = {}
): Promise<CloudRequestResult<T>> {
  if (!config.enabled) return { ok: false, error: 'クラウド連携が無効' };
  if (!config.url.trim()) return { ok: false, error: 'URL未設定' };

  let url: URL;
  try {
    url = new URL(config.url.trim());
  } catch {
    return { ok: false, error: 'クラウド通知先のURLが無効' };
  }
  if (url.username || url.password || url.search || url.hash) {
    return { ok: false, error: 'クラウド通知先のURLが無効' };
  }
  if (url.protocol !== 'https:') {
    return { ok: false, error: 'クラウド通知先のURLはHTTPSのみ対応' };
  }

  url.pathname = `${url.pathname.replace(/\/+$/, '')}/api/v1${path}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Kancolle-Protocol': '2'
  };
  const joining = path === '/devices/join';
  if (!joining) {
    const token = config.token.trim();
    if (!token) return { ok: false, error: '設定から端末を登録してください' };
    headers.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6000);

  try {
    const method = options.method || 'GET';
    const fetchOptions: RequestInit = {
      method,
      headers,
      redirect: 'error',
      signal: controller.signal
    };
    if (options.body !== undefined && ['POST', 'PUT', 'PATCH'].includes(method)) {
      fetchOptions.body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
    }

    const res = await fetch(url, fetchOptions);
    if (!res.ok) {
      if (res.status === 409) {
        return { ok: false, status: 409, error: joining
          ? '招待コードが無効、使用済み、または期限切れです'
          : '手動予約の上限に達しました' };
      }
      if (res.status === 426) {
        return { ok: false, status: 426, error: 'サーバーと通信プロトコルが一致しません' };
      }
      if (res.status === 401) {
        return { ok: false, status: 401, error: '認証に失敗しました。設定から端末を再登録してください' };
      }
      if (res.status === 404) {
        return { ok: false, status: 404, error: method === 'DELETE' ? '予約が見つかりません' : 'Worker URLを確認してください' };
      }
      return { ok: false, status: res.status, error: `HTTP ${res.status} (${res.statusText || 'エラー'})` };
    }

    const data = (await res.json()) as T;
    return { ok: true, data };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { ok: false, error: 'タイムアウト (6秒)' };
    }
    return { ok: false, error: '通信エラー。接続先と通信状態を確認してください' };
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function joinCloudDevice(url: string, code: string, deviceName: string): Promise<CloudRequestResult<string>> {
  const result = await cloudRequest<{ deviceToken: string; deviceId: string }>(
    { enabled: true, url, token: '' },
    '/devices/join',
    { method: 'POST', body: { code: code.trim(), deviceName: deviceName.trim() } }
  );
  if (!result.ok) return { ok: false, status: result.status, error: result.error };
  const token = result.data?.deviceToken;
  // 32バイトの乱数をパディングなしのBase64URLで表した43文字。
  if (!result.data?.deviceId || typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return { ok: false, error: '端末登録の応答が不正です' };
  }
  return { ok: true, data: token };
}

export async function fetchActiveCloudTimers(
  config: CloudConnectionConfig
): Promise<CloudRequestResult<CloudTimerItem[]>> {
  const result = await cloudRequest<{ timers?: CloudTimerItem[] }>(config, '/status');
  if (!result.ok) {
    return { ok: false, status: result.status, error: result.error };
  }
  if (!result.data || !Array.isArray(result.data.timers)) {
    return { ok: false, error: 'データ形式不正' };
  }

  const now = Date.now();
  const active = result.data.timers
    .filter((t) => {
      const target = getCloudTargetTime(t);
      return t.state === 'active' && Number.isSafeInteger(target) && target > now;
    })
    .sort((a, b) => getCloudTargetTime(a) - getCloudTargetTime(b));

  return { ok: true, data: active };
}

export function postManualCloudTimer(
  config: CloudConnectionConfig,
  requestId: string,
  name: string,
  endAt: number
): Promise<CloudRequestResult> {
  return cloudRequest(config, '/manual', {
    method: 'POST',
    body: { requestId, name, endAt }
  });
}

export function deleteManualCloudTimer(
  config: CloudConnectionConfig,
  requestId: string
): Promise<CloudRequestResult> {
  return cloudRequest(config, `/manual/${encodeURIComponent(requestId)}`, {
    method: 'DELETE'
  });
}
