import type { ClientConfig } from './types.js';
const STORE_KEY = 'oauth_pkce';
const MAX_AGE_MS = 10 * 60 * 1000;

function fail(): never {
  throw new Error('Authentication failed');
}

function httpsOrigin(domain: unknown) {
  if (typeof domain !== 'string') fail();
  let url;
  try {
    url = new URL(domain);
  } catch {
    fail();
  }
  if (url.protocol !== 'https:' || url.origin !== domain) fail();
  return url.origin;
}

function client(clientId: unknown) {
  if (typeof clientId !== 'string' || clientId === '') fail();
  return clientId;
}

function redirectUri() {
  return location.origin + '/';
}

function base64Url(bytes: Uint8Array) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1)
    bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function randomToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base64Url(bytes);
}

async function challengeS256(verifier: string) {
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(verifier),
  );
  return base64Url(new Uint8Array(hash));
}

function takeSession(): { state: string; verifier: string; ts: number } | null {
  const raw = sessionStorage.getItem(STORE_KEY);
  sessionStorage.removeItem(STORE_KEY);
  if (raw === null) return null;
  try {
    const saved = JSON.parse(raw);
    if (saved === null || typeof saved !== 'object') return null;
    if (
      typeof saved.state !== 'string' ||
      typeof saved.verifier !== 'string' ||
      typeof saved.ts !== 'number'
    )
      return null;
    const age = Date.now() - saved.ts;
    if (age < 0 || age > MAX_AGE_MS) return null;
    return saved;
  } catch {
    return null;
  }
}

export async function signIn({ domain, clientId }: ClientConfig) {
  const origin = httpsOrigin(domain);
  const id = client(clientId);
  const state = randomToken();
  const verifier = randomToken();
  sessionStorage.setItem(
    STORE_KEY,
    JSON.stringify({ state, verifier, ts: Date.now() }),
  );
  const url = new URL('/oauth2/authorize', origin);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', id);
  url.searchParams.set('redirect_uri', redirectUri());
  url.searchParams.set('scope', 'openid email');
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('code_challenge', await challengeS256(verifier));
  location.assign(url.href);
}

export async function finish({
  domain,
  clientId,
}: ClientConfig): Promise<string | null> {
  const query = new URLSearchParams(location.search);
  const code = query.get('code');
  const err = query.get('error');
  if (code === null && err === null) return null;
  history.replaceState(null, '', redirectUri());
  const state = query.get('state');
  const session = takeSession();
  if (
    err !== null ||
    code === null ||
    code === '' ||
    session === null ||
    state !== session.state
  )
    fail();
  const origin = httpsOrigin(domain);
  const id = client(clientId);
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: id,
    code,
    redirect_uri: redirectUri(),
    code_verifier: session.verifier,
  });
  let res;
  try {
    res = await fetch(origin + '/oauth2/token', {
      method: 'POST',
      redirect: 'error',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
  } catch {
    fail();
  }
  if (res.ok !== true) fail();
  let data;
  try {
    data = await res.json();
  } catch {
    fail();
  }
  if (
    data === null ||
    typeof data !== 'object' ||
    typeof data.access_token !== 'string' ||
    data.access_token === ''
  )
    fail();
  return data.access_token;
}

export function signOut({ domain, clientId }: ClientConfig) {
  const origin = httpsOrigin(domain);
  const id = client(clientId);
  sessionStorage.removeItem(STORE_KEY);
  const url = new URL('/logout', origin);
  url.searchParams.set('client_id', id);
  url.searchParams.set('logout_uri', redirectUri());
  location.assign(url.href);
}
