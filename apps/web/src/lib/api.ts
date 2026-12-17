export interface ApiErrorPayload {
  error: string;
  code?: string;
  details?: unknown;
}

const TOKEN_KEY = 'basilur_wms_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code?: string;
  public readonly details?: unknown;

  constructor(status: number, payload: ApiErrorPayload) {
    super(payload.error || `Request failed (${status})`);
    this.status = status;
    this.code = payload.code;
    this.details = payload.details;
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`/api/v1${path}`, { ...options, headers });
  if (!res.ok) {
    let payload: ApiErrorPayload = { error: res.statusText || 'Request error' };
    try {
      payload = (await res.json()) as ApiErrorPayload;
    } catch {
      // ignore non-JSON body
    }
    throw new ApiClientError(res.status, payload);
  }
  return (await res.json()) as T;
}

export async function downloadExcelReport(warehouseId?: string): Promise<void> {
  const token = getStoredToken();
  const qs = warehouseId ? `?warehouseId=${encodeURIComponent(warehouseId)}` : '';
  const res = await fetch(`/api/v1/reports/stock.xlsx${qs}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error('Failed to export Excel report');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `basilur-wms-stock-${new Date().toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
