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

export async function cloudRequest<T = unknown>(
  config: CloudConnectionConfig,
  path: string,
  options: { method?: string; body?: unknown; headers?: Record<string, string> } = {}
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

  url.pathname = `${url.pathname.replace(/\/+$/, '')}${path}`;
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...options.headers };
  if (config.token.trim()) {
    headers['Authorization'] = `Bearer ${config.token.trim()}`;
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
    clearTimeout(timeoutId);

    if (!res.ok) {
      if (res.status === 401) {
        return { ok: false, status: 401, error: '認証エラー (HTTP 401: トークン確認)' };
      }
      if (res.status === 404) {
        return { ok: false, status: 404, error: '未検出 (HTTP 404: URL確認)' };
      }
      return { ok: false, status: res.status, error: `HTTP ${res.status} (${res.statusText || 'エラー'})` };
    }

    const data = (await res.json()) as T;
    return { ok: true, data };
  } catch (err) {
    clearTimeout(timeoutId);
    if (err instanceof Error && err.name === 'AbortError') {
      return { ok: false, error: 'タイムアウト (6秒)' };
    }
    const msg = err instanceof Error ? err.message : '接続失敗';
    return { ok: false, error: `通信エラー (${msg || '接続失敗'})` };
  }
}

export async function fetchActiveCloudTimers(
  config: CloudConnectionConfig
): Promise<CloudRequestResult<CloudTimerItem[]>> {
  const result = await cloudRequest<{ timers?: CloudTimerItem[] }>(config, '/api/status');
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
  return cloudRequest(config, '/api/manual', {
    method: 'POST',
    body: { requestId, name, endAt }
  });
}

export function deleteManualCloudTimer(
  config: CloudConnectionConfig,
  requestId: string
): Promise<CloudRequestResult> {
  return cloudRequest(config, `/api/manual/${encodeURIComponent(requestId)}`, {
    method: 'DELETE'
  });
}
