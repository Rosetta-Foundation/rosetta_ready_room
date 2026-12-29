import type { Snapshot, Pair, Route } from './types.js';
import type { dialogue } from './prompt.js';
type ReviewOptions = {
  payload: {
    route: Route;
    question: string;
    expires: number;
    lines: ReturnType<typeof dialogue>;
  };
  valid: () => Promise<boolean>;
  note: (message: string) => void;
  draft: (text: string) => void;
};
// One per-launch pairing. The fragment is removed before authentication.
// The companion must prove the pairing before it receives the selected text.
export function pairDesktop(): Pair | undefined {
  const hash = location.hash.slice(1);
  if (hash.startsWith('desktop=')) {
    history.replaceState(null, '', location.pathname + location.search);
    sessionStorage.setItem('desktop', hash.slice(8));
  }
  const data = sessionStorage.getItem('desktop') ?? '';
  const m = /^v2\.([1-9]\d{3,4})\.([\w-]{43})\.([\w-]{43})$/.exec(data);
  if (!m || Number(m[1]) > 65535) return;
  return { origin: 'http://127.0.0.1:' + m[1], proof: m[2], owner: m[3] };
}

// This value travels only between the verified host tab and its paired popup.
export function desktopRoute(
  room: Snapshot | null,
  profile: string,
): Route | undefined {
  if (
    room?.role !== 'host' ||
    room.status !== 'active' ||
    !room.profiles?.some(
      (p) => p.id === profile && p.desktop && p.approved && p.owner === 'host',
    ) ||
    typeof room.guestKey !== 'string' ||
    !/^[a-f0-9]{64}$/.test(room.guestKey) ||
    !Number.isSafeInteger(room.expires) ||
    room.expires * 1000 <= Date.now() ||
    ![room.id, profile].every(
      (x) =>
        typeof x === 'string' &&
        /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x),
    )
  )
    return;
  return {
    room: room.id,
    profile,
    guest: room.guestKey,
    until: room.expires * 1000,
  };
}

export function matchesRoute(binding: Route, room: Snapshot | null) {
  const active = binding && desktopRoute(room, binding.profile);
  return (
    !!active &&
    active.room === binding.room &&
    active.guest === binding.guest &&
    active.until === binding.until
  );
}

export function reviewOnDesktop(
  { origin, proof, owner }: Pair,
  { payload, valid, note, draft }: ReviewOptions,
) {
  const opened = window.open(
    origin + '/',
    '_blank',
    'popup,width=680,height=815',
  );
  if (!opened) {
    note('Allow the review window or use Copy prompt.');
    return;
  }
  const popup = opened;
  let phase = 'waiting';
  note('Waiting for your private review window…');
  const timer = setTimeout(() => {
    if (phase === 'waiting') {
      note('Companion unavailable. Relaunch it or use Copy prompt.');
      stop();
    }
  }, 10000);
  const watch = setInterval(() => {
    if (popup.closed) {
      stop();
      note('Review window closed. No automatic retry.');
    }
  }, 1000);
  function stop() {
    if (phase === 'closed') return;
    phase = 'closed';
    clearTimeout(timer);
    clearInterval(watch);
    window.removeEventListener('message', receive);
    if (!popup.closed) popup.close();
  }
  async function receive(event: MessageEvent) {
    if (
      event.source !== popup ||
      event.origin !== origin ||
      event.data?.proof !== proof
    )
      return;
    const { kind, text } = event.data;
    if (!(
      (kind === 'ready' && phase === 'waiting') ||
      (kind === 'confirm' && phase === 'preview') ||
      (kind === 'draft' && phase === 'running')
    ))
      return;
    phase = 'checking';
    if (!(await valid()) || phase !== 'checking' || popup.closed) {
      note('Could not reconfirm the selection. Check access and try again.');
      return stop();
    }
    if (kind === 'ready') {
      phase = 'preview';
      popup.postMessage({ kind: 'preview', payload, owner }, origin);
      note('Review the selected text on this Mac. No model request yet.');
    } else if (kind === 'confirm') {
      phase = 'running';
      popup.postMessage({ kind: 'confirmed' }, origin);
      note(
        'Check your private client for progress. Nothing posts automatically.',
      );
    } else {
      if (typeof text === 'string' && text.trim() && text.length <= 2500) {
        note(
          'Private draft received. Check for private material before posting.',
        );
        draft(text);
      } else note('Draft unavailable or too long. Review privately.');
      stop();
    }
  }
  window.addEventListener('message', receive);
  return stop;
}
