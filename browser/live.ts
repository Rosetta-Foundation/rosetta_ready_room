import { $ } from './dom.js';
import type {
  Conversation,
  Message,
  Operation,
  Pair,
  Route,
  Send,
} from './types.js';
import type { Input } from '../src/types.js';
import type { Live } from '../src/live.js';
type Driver = {
  popup: Window;
  route: Route;
  pair: Pair;
  profile: string;
  lastContact: number;
  lastPulse: number;
  phase:
    | 'opening'
    | 'settings'
    | 'offering'
    | 'idle'
    | 'checking'
    | 'claiming'
    | 'answering'
    | 'publishing';
  retryAt: number;
  retryCount?: number;
  stale?: boolean;
  recovering?: boolean;
  session?: string;
  timer?: number;
  receive?: (event: MessageEvent) => void;
  started?: boolean;
  probe?: number;
  target?: number;
  first?: number;
  due: number;
  requested?: number;
};
type LiveOptions = {
  room: () => Conversation | null;
  desktop: () => Pair | undefined;
  send: Send;
  locked: () => boolean;
};
import { desktopRoute, matchesRoute } from './desktop.js';
import { dialogue } from './prompt.js';

const profile = (room: Conversation | null) =>
  room?.profiles?.find((p) => p.desktop && p.approved);
const human = (line: Message) => line.role === 'host' || line.role === 'guest';
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// The driver exists only in the paired host tab. Losing that tab requires
// a fresh agreement. Polling any other tab cannot pick up an abandoned turn.
export function liveController({ room, desktop, send, locked }: LiveOptions) {
  let driver: Driver | undefined,
    previous: Live | undefined,
    interruption = '',
    expiredId: string | undefined;
  function warn(message: string) {
    interruption = message;
    $('interrupted').hidden = false;
    $('disconnectReason').textContent = message;
  }
  function expired() {
    const live = active();
    if (!live || expiredId === live.id) return;
    expiredId = live.id;
    warn(
      'Live approval expired. Reconnect with fresh approval. Check saved messages before resending.',
    );
    detach();
    $('liveLabel').textContent = 'Checking live approval…';
    $('live').classList.remove('connected');
    send('view');
  }
  const active = () => profile(room())?.live;
  const lastHuman = () => (room()?.lines.findLastIndex(human) ?? -1) + 1;
  function updateAsk() {
    const live = active();
    const n = live && live.cursor !== undefined ? lastHuman() : 0;
    $('callLive').hidden = !(
      driver &&
      driver.session === live?.id &&
      live &&
      !live.rehearsal &&
      live.cursor !== undefined &&
      n > live.cursor &&
      room()?.lines[n - 1]?.role === 'guest' &&
      n > Math.max(live.claim?.through ?? 0, driver.requested ?? 0)
    );
  }
  $('callLive').onclick = () => {
    if (!driver || !active() || $('callLive').hidden) return;
    driver.requested = lastHuman();
    updateAsk();
  };
  function render() {
    const p = profile(room()),
      live = p?.live,
      host = room()?.role === 'host';
    if (previous && previous.cursor !== undefined && !live && !interruption)
      warn(
        !p
          ? 'Assistant access ended.'
          : previous.until <= Date.now()
            ? 'Live approval expired. Saved messages stay in the room.'
            : 'Live sharing stopped. Messages stay in the room.',
      );
    if (live && live.id !== previous?.id) {
      interruption = '';
      $('interrupted').hidden = true;
      expiredId = undefined;
    }
    previous = live;
    const offered = !!live && live.cursor === undefined;
    const canStart = !!(host && desktop() && p && !p.selection && !live);
    $('live').hidden = !live && !canStart;
    $('goLive').hidden = !canStart;
    $('goLive').textContent = interruption ? 'Reconnect ↗' : 'Go live ↗';
    $('acceptLive').hidden = host || !offered;
    $('stopLive').hidden = !live;
    $('stopLive').textContent = offered
      ? host
        ? 'Cancel'
        : 'Decline'
      : 'Disconnect';
    $('live').classList.toggle('connected', !!live && !offered);
    $('liveLabel').textContent = !live
      ? 'Talk with Addi'
      : offered
        ? host
          ? 'Waiting for guest approval'
          : 'Go live with Addi?'
        : live.claim || live.responding
          ? 'Addi is responding…'
          : '● Addi is live';
    $('liveDetails').textContent = !live
      ? 'Both people choose when to start.'
      : [
          live.automatic ? 'Automatic replies' : 'Host reviews replies',
          live.chronicle ? 'Invitation attached' : '',
          live.rehearsal
            ? 'Solo rehearsal · host plays both roles'
            : 'Host brings Addi in',
        ]
          .filter(Boolean)
          .join(' · ');
    $('livePrivacy').hidden = !offered;
    if (
      driver &&
      (!p ||
        driver.profile !== p.id ||
        !matchesRoute(driver.route, room()) ||
        (driver.session && driver.session !== live?.id))
    )
      detach();
    const recovery = !!(driver?.retryAt || driver?.stale || driver?.recovering);
    $('live').classList.toggle('recovering', recovery);
    if (live && recovery) $('liveLabel').textContent = 'Reconnecting to Addi…';
    else if (live && host && !driver)
      $('liveLabel').textContent = 'Live pairing belongs to another window';
    updateAsk();
  }
  function tell(d: Driver, kind: string, extra = {}) {
    if (!d.popup.closed) d.popup.postMessage({ kind, ...extra }, d.pair.origin);
  }
  function detach() {
    const d = driver;
    if (!d) return;
    driver = undefined;
    clearInterval(d.timer);
    if (d.receive) window.removeEventListener('message', d.receive);
    if (!d.popup.closed) d.popup.close();
  }
  async function command(
    op: Operation,
    session: string | undefined,
    extra: Input = {},
  ) {
    while (locked()) await pause(50);
    const p = profile(room());
    if (!session || !p || session !== p.live?.id) return false;
    if (
      op !== 'liveStop' &&
      op !== 'liveAccept' &&
      (!driver || driver.session !== session || driver.popup.closed)
    )
      return false;
    return send(op, { profile: p.id, session, ...extra });
  }
  async function disconnect(reason?: string) {
    const session = active()?.id;
    if (reason) warn(reason);
    detach();
    if (
      session &&
      !(await command('liveStop', session)) &&
      active()?.id === session
    ) {
      $('notice').textContent =
        'Could not confirm disconnect. Check your connection and retry.';
      return;
    }
    if (reason) $('notice').textContent = reason;
  }
  $('stopLive').onclick = () => disconnect();
  $('acceptLive').onclick = () => {
    const live = active();
    if (live && live.cursor === undefined) command('liveAccept', live.id);
  };
  function start() {
    if (driver) {
      driver.popup.focus();
      return;
    }
    const p = profile(room()),
      pair = desktop();
    if (!pair || !p || p.live || room()?.role !== 'host') return;
    const route = desktopRoute(room(), p.id);
    if (!route) {
      $('notice').textContent =
        'Cannot verify the guest. Refresh the room before going live.';
      return;
    }
    const popup = window.open(
      pair.origin + '/live',
      '_blank',
      'popup,width=570,height=740',
    );
    if (!popup) {
      $('notice').textContent =
        'Allow the Mac window to start live conversation.';
      return;
    }
    const d: Driver = {
      retryAt: 0,
      due: 0,
      popup,
      route,
      pair,
      profile: p.id,
      lastContact: Date.now(),
      lastPulse: Date.now(),
      phase: 'opening',
    };
    driver = d;
    function fail(
      message = 'Check the Mac and the room before reconnecting. Uncertain turns won’t be resent.',
    ) {
      if (driver === d) disconnect(message);
    }
    // Only retry writes with a stable idempotency key. The Mac receives
    // one batch after the server confirms the claim under current consent.
    async function reliable(op: 'liveClaim' | 'liveShare', payload: Input) {
      const end = Date.now() + 60000;
      let backoff = 1000;
      while (
        driver === d &&
        active()?.id === d.session &&
        Date.now() < (active()?.until ?? 0) &&
        Date.now() < end
      ) {
        const published =
          op === 'liveShare' &&
          room()?.lines.some((l) => l.id === payload.request);
        if (published || (await command(op, d.session, payload))) {
          d.recovering = false;
          if (driver === d) render();
          return true;
        }
        if (driver !== d) return false;
        d.recovering = true;
        render();
        await pause(backoff);
        backoff = Math.min(backoff * 2, 6000);
        if (driver !== d) return false;
        await send('view');
      }
      return false;
    }
    d.receive = async (e) => {
      if (
        driver !== d ||
        e.origin !== pair.origin ||
        e.source !== popup ||
        e.data?.proof !== pair.proof
      )
        return;
      const {
        kind,
        automatic,
        chronicle,
        rehearsal,
        text,
        edited,
        reviewed,
        claim,
      } = e.data;
      if (!matchesRoute(d.route, room())) return detach();
      d.lastContact = Date.now();
      if (d.stale) {
        d.stale = false;
        render();
      }
      if (
        kind === 'liveAccepted' &&
        d.phase === 'answering' &&
        active()?.claim?.id === claim
      ) {
        await command('liveReceipt', d.session, { selection: claim });
        return;
      }
      if (kind === 'liveEnd') return disconnect();
      if (kind === 'liveError') return fail();
      if (kind === 'liveHello' && d.phase === 'opening') {
        d.phase = 'settings';
        tell(d, 'liveSetup', { owner: pair.owner, route: d.route });
      } else if (kind === 'liveOffer' && d.phase === 'settings') {
        d.phase = 'offering';
        const ok = await send('liveOffer', {
          profile: p.id,
          automatic,
          chronicle,
          rehearsal,
        });
        const offer = active();
        if (!ok || !offer || profile(room())?.id !== p.id) return fail();
        if (driver !== d) {
          await command('liveStop', offer.id);
          return;
        }
        d.session = offer.id;
        d.phase = 'idle';
        tell(d, 'livePending');
      } else if (kind === 'liveReady' && d.phase === 'checking') {
        const live = active();
        if (
          !live ||
          live.id !== d.session ||
          live.cursor === undefined ||
          live.claim
        )
          return fail();
        d.phase = 'claiming';
        const request = crypto.randomUUID();
        const ok = await reliable('liveClaim', {
          request,
          seen: live.cursor,
          through: d.target,
          requested: d.target === d.requested,
        });
        if (driver !== d) return;
        const next = active(),
          batch = next?.claim;
        if (
          !ok ||
          !next ||
          next.id !== d.session ||
          !batch ||
          batch.attempt !== request ||
          popup.closed ||
          Date.now() >= next.until
        )
          return fail();
        d.phase = 'answering';
        tell(d, 'liveBatch', {
          route: d.route,
          claim: batch.id,
          lines: dialogue(
            room()?.lines ?? [],
            batch.from,
            batch.through,
          ).filter((l) => l.speaker === 'Host' || l.speaker === 'Guest'),
        });
      } else if (kind === 'liveBusy' && d.phase === 'checking') {
        d.phase = 'idle';
      } else if (kind === 'liveReply' && d.phase === 'answering') {
        const live = active();
        if (
          !live?.claim ||
          live.id !== d.session ||
          live.claim.id !== claim ||
          typeof text !== 'string' ||
          !text.trim() ||
          text.length > 2500 ||
          (!live.automatic && reviewed !== true)
        )
          return fail();
        d.phase = 'publishing';
        const payload = {
          text,
          selection: claim,
          request: crypto.randomUUID(),
          edited,
          reviewed,
        };
        const ok = await reliable('liveShare', payload);
        if (driver !== d) return;
        if (!ok) return fail();
        d.phase = 'idle';
        tell(d, 'livePosted');
      }
    };
    window.addEventListener('message', d.receive);
    d.timer = setInterval(async () => {
      if (driver !== d) return;
      const now = Date.now();
      if (popup.closed)
        return fail(
          'The Mac window closed. Check the last receipt before reconnecting.',
        );
      if (d.phase === 'opening' && now - d.lastContact > 10000)
        return fail(
          'Mac companion unavailable. Relaunch the desktop shortcut.',
        );
      if (!d.session || locked()) return;
      const live = active();
      if (!live || live.id !== d.session) return detach();
      if (now >= live.until) return expired();
      if (now - d.lastContact > 15000) {
        if (!d.stale) {
          d.stale = true;
          render();
        }
        if (!d.probe || now - d.probe > 3000) {
          tell(d, 'liveProbe');
          d.probe = now;
        }
        return;
      }
      if (d.retryAt || now - d.lastPulse >= 20000) {
        if (d.retryAt > now) return;
        d.lastPulse = now;
        const ok = await command('livePulse', d.session);
        if (driver !== d) return;
        if (ok) {
          d.retryAt = 0;
          d.retryCount = 0;
        } else {
          d.retryCount = (d.retryCount ?? 0) + 1;
          d.retryAt = Date.now() + Math.min(8000, 1000 * 2 ** d.retryCount);
          await send('view');
        }
        if (driver === d) render();
        return;
      }
      if (live.cursor === undefined || d.phase !== 'idle') return;
      if (!d.started) {
        tell(d, 'liveStarted');
        d.started = true;
      }
      const through = live.rehearsal
        ? lastHuman()
        : Math.max(
            d.requested ?? 0,
            (room()?.lines.findLastIndex((l) => l.role === 'host') ?? -1) + 1,
          );
      if (through <= live.cursor) return;
      if (d.target !== through) {
        d.target = through;
        d.first ??= now;
        d.due = Math.min(
          now + (through === d.requested ? 0 : 1500),
          d.first + 5000,
        );
      }
      if (now < d.due) return;
      d.first = undefined;
      d.phase = 'checking';
      tell(d, 'liveCheck');
    }, 500);
  }
  $('goLive').onclick = start;
  window.addEventListener('pagehide', detach);
  return { render, detach, disconnect, expired };
}
