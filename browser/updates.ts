import type { ClientConfig, Snapshot } from './types.js';
type Options = {
  config: ClientConfig;
  token: string;
  room: () => Snapshot | null;
  busy: () => boolean;
  refresh: () => Promise<boolean>;
  label: HTMLElement;
};
// WebSocket frames only invalidate the current snapshot. An authenticated
// read after every open covers missed frames, including while a tab slept.
export function observeRoom({
  config,
  token,
  room,
  busy,
  refresh,
  label,
}: Options) {
  let socket: WebSocket | null = null,
    connecting = false,
    retry: number | undefined,
    backoff = 1000,
    check: number | undefined,
    scheduled: number | undefined,
    generation = 0,
    stopped = false;
  let network = navigator.onLine,
    synced = true;
  function paint() {
    if (stopped) return;
    const online = network && navigator.onLine && synced;
    const direct = socket?.readyState === WebSocket.OPEN;
    label.dataset.health = !online
      ? 'offline'
      : direct || !config.updates
        ? 'online'
        : 'retry';
    label.textContent = !navigator.onLine
      ? 'Offline · waiting for network'
      : !online
        ? 'Reconnecting to room…'
        : direct
          ? 'Room connected'
          : config.updates
            ? 'Reconnecting · polling'
            : 'Room connected · polling';
  }
  function sync(delay = 0) {
    clearTimeout(scheduled);
    if (stopped || !navigator.onLine) return;
    scheduled = setTimeout(async () => {
      if (stopped) return;
      if (busy()) return sync(180);
      await refresh();
    }, delay);
  }
  function schedule() {
    clearTimeout(check);
    check = setTimeout(
      () => {
        sync();
        schedule();
      },
      socket?.readyState === WebSocket.OPEN && synced ? 20000 : 2000,
    );
  }
  function reset() {
    generation++;
    clearTimeout(retry);
    connecting = false;
    const old = socket;
    socket = null;
    old?.close();
  }
  function lost(epoch: number) {
    if (epoch !== generation || stopped) return;
    reset();
    paint();
    sync();
    schedule();
    if (navigator.onLine) {
      retry = setTimeout(connect, backoff + Math.random() * 300);
      backoff = Math.min(backoff * 2, 15000);
    }
  }
  async function connect() {
    const id = room()?.id;
    if (
      stopped ||
      !config.updates ||
      !navigator.onLine ||
      room()?.status !== 'active' ||
      !id ||
      connecting ||
      socket
    )
      return;
    const epoch = ++generation;
    connecting = true;
    try {
      const res = await fetch(config.api + '/room', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ op: 'listen', id }),
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) throw Error();
      const { ticket } = await res.json();
      if (epoch !== generation || stopped || id !== room()?.id) return;
      const url = new URL(config.updates);
      if (url.protocol !== 'wss:' || !/^[a-f0-9-]{36}$/.test(ticket))
        throw Error();
      url.searchParams.set('ticket', ticket);
      const ws = (socket = new WebSocket(url));
      retry = setTimeout(() => lost(epoch), 10000);
      ws.onopen = () => {
        if (epoch !== generation) return;
        clearTimeout(retry);
        backoff = 1000;
        connecting = false;
        paint();
        sync();
        schedule();
      };
      ws.onmessage = async (e) => {
        const signal =
          e.data instanceof Blob && e.data.size === 7
            ? await e.data.text()
            : e.data;
        if (epoch === generation && signal === 'changed') sync(50);
      };
      ws.onclose = ws.onerror = () => lost(epoch);
    } catch {
      lost(epoch);
    }
  }
  function wake() {
    if (stopped) return;
    if (!navigator.onLine) {
      network = false;
      reset();
    } else {
      if (socket && socket.readyState !== WebSocket.OPEN) reset();
      sync();
      connect();
    }
    paint();
    schedule();
  }
  function visibility() {
    if (!document.hidden) wake();
  }
  const events = { online: wake, offline: wake, pageshow: wake };
  for (const [name, fn] of Object.entries(events))
    window.addEventListener(name, fn);
  document.addEventListener('visibilitychange', visibility);
  paint();
  connect();
  schedule();
  return {
    note(ok: boolean) {
      if (stopped) return;
      network = navigator.onLine;
      synced = ok;
      if (!ok && socket) lost(generation);
      paint();
      if (!ok) schedule();
    },
    close() {
      stopped = true;
      reset();
      clearTimeout(check);
      clearTimeout(scheduled);
      for (const [name, fn] of Object.entries(events))
        window.removeEventListener(name, fn);
      document.removeEventListener('visibilitychange', visibility);
    },
  };
}
