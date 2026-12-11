import type { AuthConfig, CentralUser, SessionResponse } from './types';

const PKCE_KEY = 'open-design.pkce';
const ACCESS_KEY = 'open-design.access-token';
const REFRESH_KEY = 'open-design.refresh-token';

let accessToken = sessionStorage.getItem(ACCESS_KEY) || '';
let refreshToken = sessionStorage.getItem(REFRESH_KEY) || '';

export function hasTokens(): boolean {
  return Boolean(accessToken || refreshToken);
}

export function storeTokens(data: { accessToken?: string; refreshToken?: string }): void {
  if (!data.accessToken) return;
  accessToken = data.accessToken;
  sessionStorage.setItem(ACCESS_KEY, accessToken);
  if (data.refreshToken) {
    refreshToken = data.refreshToken;
    sessionStorage.setItem(REFRESH_KEY, refreshToken);
  }
}

export function clearTokens(): void {
  accessToken = '';
  refreshToken = '';
  sessionStorage.removeItem(ACCESS_KEY);
  sessionStorage.removeItem(REFRESH_KEY);
}

export class HttpError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export class AuthFlowError extends Error {
  readonly code: 'expired_link';
  constructor(code: 'expired_link') {
    super(code);
    this.code = code;
  }
}

type ErrorBody = { error?: string; message?: string };

async function readErrorBody(response: Response): Promise<ErrorBody> {
  return (await response.json().catch(() => ({}))) as ErrorBody;
}

export async function rawJson<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...options,
    headers: {
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...(options.headers || {})
    }
  });
  const data = (await response.json().catch(() => ({}))) as ErrorBody & Record<string, unknown>;
  if (!response.ok) {
    throw new HttpError(data.error || data.message || `${response.status} ${response.statusText}`, response.status);
  }
  return data as T;
}

export async function refreshSession(): Promise<boolean> {
  if (!refreshToken) return false;
  try {
    const data = await rawJson<{ accessToken?: string; refreshToken?: string }>('/api/auth/ossi/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken })
    });
    storeTokens(data);
    return Boolean(accessToken);
  } catch {
    clearTokens();
    return false;
  }
}

export async function apiFetch(path: string, options: RequestInit = {}, retry = true): Promise<Response> {
  const response = await fetch(path, {
    ...options,
    headers: {
      authorization: `Bearer ${accessToken}`,
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...(options.headers || {})
    }
  });
  if (response.status === 401 && retry && (await refreshSession())) {
    return apiFetch(path, options, false);
  }
  if (response.status === 401) throw new HttpError('unauthorized', 401);
  if (!response.ok) {
    const data = await readErrorBody(response);
    throw new HttpError(data.error || data.message || `${response.status} ${response.statusText}`, response.status);
  }
  return response;
}

export async function apiJson<T>(path: string, options: RequestInit = {}): Promise<T> {
  return (await apiFetch(path, options)).json() as Promise<T>;
}

export async function fetchAuthorizedBlobUrl(path: string): Promise<string> {
  const response = await apiFetch(path);
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function createPkcePair(): Promise<{ verifier: string; challenge: string }> {
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: base64Url(new Uint8Array(digest)) };
}

async function beginPkce(): Promise<{ verifier: string; challenge: string; state: string }> {
  const pair = await createPkcePair();
  const oauthState = base64Url(crypto.getRandomValues(new Uint8Array(18)));
  sessionStorage.setItem(PKCE_KEY, JSON.stringify({ verifier: pair.verifier, state: oauthState, ts: Date.now() }));
  return { ...pair, state: oauthState };
}

function takePkceSession(): { verifier: string; state: string } | null {
  try {
    const raw = sessionStorage.getItem(PKCE_KEY);
    sessionStorage.removeItem(PKCE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { verifier?: string; state?: string; ts?: number };
    if (!parsed.verifier || !parsed.state || !parsed.ts || Date.now() - parsed.ts > 15 * 60_000) return null;
    return { verifier: parsed.verifier, state: parsed.state };
  } catch {
    return null;
  }
}

export function getAuthConfig(): Promise<AuthConfig> {
  return rawJson<AuthConfig>('/api/auth/config');
}

export async function startOAuth(provider: string): Promise<void> {
  const [config, pair] = await Promise.all([getAuthConfig(), beginPkce()]);
  const url = new URL(`${config.central_origin}/api/auth/oauth/${provider}`);
  url.searchParams.set('app', config.central_app_id);
  url.searchParams.set('client', 'web');
  url.searchParams.set('intent', 'login');
  url.searchParams.set('next', '/oauth-callback');
  url.searchParams.set('state', pair.state);
  url.searchParams.set('code_challenge', pair.challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  window.location.assign(url.toString());
}

export type CallbackOutcome =
  | { type: 'tokens' }
  | { type: '2fa'; pending2FAToken: string };

interface ExchangeResponse {
  accessToken?: string;
  refreshToken?: string;
  requires2FA?: boolean;
  pending2FAToken?: string;
}

export async function completeOAuthCallback(): Promise<CallbackOutcome> {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  const pkce = takePkceSession();
  if (!code || !pkce || params.get('state') !== pkce.state) {
    throw new AuthFlowError('expired_link');
  }
  const config = await getAuthConfig();
  const data = await rawJson<ExchangeResponse>('/api/auth/ossi/exchange', {
    method: 'POST',
    body: JSON.stringify({ code, code_verifier: pkce.verifier, client_id: config.central_client_id })
  });
  if (data.requires2FA && data.pending2FAToken) {
    return { type: '2fa', pending2FAToken: data.pending2FAToken };
  }
  if (!data.accessToken) {
    throw new HttpError('OSSI Central did not return an access token.', 502);
  }
  storeTokens(data);
  return { type: 'tokens' };
}

export async function verifyTwoFactor(pending2FAToken: string, totpCode: string): Promise<void> {
  const data = await rawJson<ExchangeResponse>('/api/auth/ossi/2fa', {
    method: 'POST',
    body: JSON.stringify({ pending2FAToken, totpCode })
  });
  if (!data.accessToken) throw new HttpError('OSSI Central did not return an access token.', 502);
  storeTokens(data);
}

export async function loadCentralSession(): Promise<CentralUser | null> {
  if (!accessToken && refreshToken) await refreshSession();
  if (!accessToken) return null;
  const session = await apiJson<SessionResponse>('/api/auth/session');
  if (session.kind !== 'central_user') {
    throw new HttpError('central_login_required', 403);
  }
  return session.user;
}

export function describeAuthError(error: unknown): string {
  if (error instanceof AuthFlowError) {
    return 'That sign-in link has expired or was already used. Please sign in again.';
  }
  const message = error instanceof Error ? error.message : '';
  if (message.includes('client_id does not match')) {
    return 'Sign-in could not be completed because the app registration does not match. Try again, and contact the administrator if it persists.';
  }
  if (message.includes('Invalid or expired exchange code') || message.includes('Missing code_verifier') || message.includes('Invalid PKCE')) {
    return 'That sign-in link has expired or was already used. Please sign in again.';
  }
  if (message.includes('Terms of Service')) {
    return 'You need to accept the updated Terms of Service in OSSI Central before signing in here.';
  }
  if (message === 'central_unavailable') {
    return 'OSSI Central is temporarily unavailable. Try again in a moment.';
  }
  if (message === 'unauthorized' || message === 'central_login_required') {
    return 'Your session has expired, or this account is not approved for Open Design. Sign in again — if it persists, the account needs admin access in OSSI Central.';
  }
  return message || 'Sign-in could not be completed. Please try again.';
}
