import { $ } from './dom.js';
import { inject, injectable } from 'inversify';
import type { ElementId } from './dom.js';
import type {
  Assistant,
  ClientConfig,
  Conversation,
  Message,
  Operation,
  Pair,
  Review,
  Snapshot,
} from './types.js';
import type { Input } from '../src/types.js';
import { BROWSER_TOKENS } from './types.js';
import type { IRoomService } from './room-service.js';
import { setRoom } from './appearance.js';
import { editor } from './editor.js';
import { discussion } from './discussion.js';
import { observeRoom } from './updates.js';
import { liveController } from './live.js';
import { signIn, finish, signOut } from './auth.js';
import {
  names,
  packet,
  speaker,
  elapsed,
  dialogue,
  reviewQuestion,
} from './prompt.js';
import { render } from './format.js';
import {
  pairDesktop,
  reviewOnDesktop,
  desktopRoute,
  matchesRoute,
} from './desktop.js';
export interface IRoomHandler {
  start(): void;
}
/** Own the lifecycle of a single room tab. No mutable state is shared between tabs. */
@injectable()
export class RoomHandler implements IRoomHandler {
  constructor(
    @inject(BROWSER_TOKENS.service) private readonly _service: IRoomService,
  ) {}
  start() {
    const service = this._service;
    let desktop: Pair | undefined,
      disconnect: (() => void) | null | undefined,
      updates: ReturnType<typeof observeRoom> | undefined;

    const visible = (id: ElementId, show: boolean) => ($(id).hidden = !show);
    const node = <T extends keyof HTMLElementTagNameMap>(
      tag: T,
      text: string,
    ) => {
      const n = document.createElement(tag);
      n.textContent = text;
      return n;
    };
    let config: ClientConfig,
      token: string,
      current: Snapshot | null = null,
      locked = false,
      polling = false,
      stopped = false,
      selection: Review | null = null,
      retry: (Input & { request: string; op: Operation; text: string }) | null =
        null;
    const dialog = $('handoff');
    const liveDriver = liveController({
      room: () => (current?.status === 'active' ? current : null),
      desktop: () => desktop,
      send,
      locked: () => locked,
    });
    function clearSelection() {
      disconnect?.();
      disconnect = null;
      selection = null;
      $('preview').replaceChildren();
      $('recent').replaceChildren();
      $('settings').value =
        $('key').textContent =
        $('assistant').textContent =
        $('route').textContent =
        $('until').textContent =
          '';
      $('seen').checked = $('edited').checked = false;
      $('answer').oninput = () => {
        if (!locked) updateReview();
      };
      if (retry?.op === 'share') retry = null;
      for (const id of ['packet', 'answer', 'question'] as const)
        $(id).value = '';
      $('copied').textContent = $('change').textContent = '';
    }
    function stop(message: string) {
      updates?.close();
      liveDriver.detach();
      stopped = true;
      discussion.reset();
      current = retry = null;
      if (dialog.open) dialog.close();
      clearSelection();
      $('thread').replaceChildren();
      visible('invited', false);
      visible('context', false);
      $('profiles').replaceChildren();
      $('choose').replaceChildren();
      $('add').reset();
      $('ask').textContent = 'Ask';
      editor.clear();
      setRoom(false);
      $('guest').value = '';
      $('subject').textContent = $('notice').textContent = '';
      $('count').textContent = $('expiry').textContent = '';
      if (config && !config.local) {
        sessionStorage.removeItem('access');
        visible('login', true);
      }
      for (const id of [
        'chat',
        'join',
        'setup',
        'subject',
        'copyId',
        'consent',
        'close',
        'leave',
      ] as const)
        visible(id, false);
      visible('entry', true);
      $('identity').textContent = 'Private session';
      $('title').textContent = message;
      $('intro').textContent =
        'This tab no longer has access. Sign in again to check for another invitation.';
      $('people').textContent = 'Session ended';
    }
    function addiAvatar() {
      const badge = node('span', '⛯');
      badge.className = 'addi-avatar';
      badge.setAttribute('aria-hidden', 'true');
      const image = new Image();
      image.alt = '';
      image.onload = () => badge.replaceChildren(image);
      image.src = '/addi.png';
      return badge;
    }
    $('liveLabel').parentElement?.prepend(addiAvatar());
    function lineView(line: Message, number: number) {
      const row = node('article', ''),
        body = node('div', '');
      row.className = line.role;
      row.append(
        line.role === 'host-assistant' && (line.name ?? 'Addi') === 'Addi'
          ? addiAvatar()
          : node(
              'b',
              line.role.endsWith('assistant') ? '✳' : names[line.role][0],
            ),
        body,
      );
      const time = node('time', new Date(line.at).toLocaleTimeString());
      time.prepend('#' + number + ' · ');
      time.dateTime = new Date(line.at).toISOString();
      time.title =
        time.dateTime +
        ' · ' +
        Math.round(line.sinceStartMs / 1000) +
        's since first post' +
        (line.gapMs === null
          ? ''
          : ' · ' + Math.round(line.gapMs / 1000) + 's since prior post');
      time.append(
        ' · ' + elapsed(line.gapMs) + (line.gapMs === null ? '' : ' later'),
      );
      body.append(node('strong', speaker(line)), time);
      if (line.through) {
        const byline = node(
          'p',
          (line.automatic ? 'Live reply to #' : 'Reviewed #') +
            (line.from ?? 1) +
            '–' +
            line.through +
            (line.edited ? ' · Edited by sender' : ''),
        );
        byline.className = 'byline';
        body.append(byline);
      }
      const content = render(line.text);
      editor.attach(row, body, content, number, speaker(line));
      body.append(content);
      if (line.role === 'host' || line.role === 'guest') {
        const receipt = node('span', 'Saved to room');
        receipt.className = 'receipt';
        body.append(receipt);
      }
      return row;
    }
    function receipts(room: Conversation, thread: HTMLElement) {
      const answered = new Set<number>();
      for (const l of room.lines) {
        if (
          l.role !== 'host-assistant' ||
          l.name !== 'Addi' ||
          !l.from ||
          !l.through
        )
          continue;
        for (let i = l.from; i <= l.through; i++) answered.add(i);
      }
      const live = room.profiles?.find((p) => p.desktop)?.live;
      room.lines.forEach((line, i) => {
        const badge = thread.children[i]?.querySelector('.receipt');
        if (!badge) return;
        const sent = line.delivered;
        const pending = live?.cursor !== undefined && i >= live.cursor;
        const state = answered.has(i + 1)
          ? 'Answered by Addi'
          : sent
            ? 'Delivered to Addi'
            : pending
              ? live.rehearsal || line.role === 'host'
                ? 'Queued for Addi'
                : 'Saved · waiting for host'
              : 'Saved to room';
        if (badge.textContent !== state) badge.textContent = state;
      });
    }
    function display(room: Snapshot | { status: 'closed' }) {
      if (stopped) return;
      if (room.status === 'closed' || (current?.id && room.id !== current.id))
        return stop('Room closed');
      if (
        room.id &&
        current &&
        current.version === room.version &&
        JSON.stringify(current.profiles) === JSON.stringify(room.profiles)
      )
        return;
      const old = current;
      current = room;
      const active = room.status === 'active',
        host = room.role === 'host';
      if (active && old?.status !== 'active') setRoom(true);
      visible('chat', active);
      visible('entry', !active);
      visible('close', host && !!room.id);
      visible('leave', active && !host);
      visible('setup', room.status === 'setup');
      visible('subject', room.status === 'waiting' && !room.emailInvites);
      visible('invited', room.status === 'invited' && !!room.invitation);
      if (room.status === 'invited') {
        $('guest').value = '';
        $('delivery').textContent =
          room.invitation === 'email'
            ? 'Invitation requested. Ask your guest to check their email.'
            : 'Send the invitation directly. No new email was sent.';
        $('deadline').textContent =
          'This room closes at ' +
          new Date(room.expires * 1000).toLocaleTimeString();
      }
      if (room.status === 'setup' && room.emailInvites) {
        $('guestLabel').textContent = 'Guest’s email address';
        $('guest').type = 'email';
        $('guest').maxLength = 254;
        $('guest').placeholder = 'guest@example.com';
        $('open').textContent = 'Invite guest';
        visible('notifyLabel', true);
      }
      visible('copyId', room.status === 'waiting' && !room.emailInvites);
      visible('join', room.status === 'consent');
      visible('consent', room.status === 'consent' && room.assistants);
      if (!room.discussion)
        $('identity').textContent = room.role
          ? 'You are the ' + room.role
          : 'Invitation only';
      if (room.status !== 'setup') discussion.clearFile();
      if (active && room.discussion && old?.status !== 'active')
        discussion.show(room.discussion, room.role);
      if (!active) {
        const messages = {
          preparing: [
            'Preparing your invitation',
            'Please wait while we confirm the guest account.',
          ],
          setup: room.emailInvites
            ? [
                'Invite a guest',
                'Check their email address carefully. This creates a guest login if needed and opens a two-hour room. Only the invited account can join. Closing the room ends access. The login remains for future invitations.',
              ]
            : [
                'Open a private conversation',
                'Confirm the guest’s account ID with them directly. Both participants can close the room and clear the conversation at any time.',
              ],
          waiting: room.emailInvites
            ? [
                'Waiting for your host',
                'Your account is signed in. Keep this tab open while the host invites your email address.',
              ]
            : [
                'Waiting for an invitation',
                'Give this account ID to the host through a trusted channel. Keep this tab open.',
              ],
          invited: [
            'Waiting for your guest',
            'The room opens when your guest agrees to join.',
          ],
          consent: [
            'Join this conversation?',
            'You and the host can read the messages. Either person can end the session. Access expires two hours after opening. Copies may persist with participants and in expired storage until removal.',
          ],
        };
        [$('title').textContent, $('intro').textContent] =
          messages[room.status];
        $('subject').textContent =
          room.status === 'waiting' ? (room.subject ?? '') : '';
        return;
      }
      $('people').textContent =
        'Host and guest admitted. ' +
        (room.assistants
          ? 'Assistant sharing enabled by both.'
          : 'Human chat only.');
      $('expiry').textContent =
        'Ends ' +
        new Date(room.expires * 1000).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });
      updates ??= observeRoom({
        config,
        token,
        room: () => current,
        busy: () => locked || polling,
        refresh: () => send('view'),
        label: $('transport'),
      });
      controls(room);
      liveDriver.render();
      $('count').textContent = !room.assistants
        ? 'Human chat only'
        : room.lines.length
          ? room.lines.length +
            ' message' +
            (room.lines.length === 1 ? '' : 's') +
            (room.profiles?.some((p) => p.live?.cursor !== undefined)
              ? ' · Live'
              : ' · Review first')
          : 'Send a message to start.';
      const thread = $('thread');
      const follow =
        thread.scrollHeight - thread.clientHeight - thread.scrollTop < 2;
      for (const line of room.lines.slice(old?.lines?.length ?? 0))
        thread.append(lineView(line, thread.childElementCount + 1));
      receipts(room, thread);
      if (follow && !editor.selecting() && !editor.composing())
        thread.scrollTop = thread.scrollHeight;
      updateReview();
    }
    async function send(op: Operation, extra: Input = {}) {
      const reading = op === 'view';
      if (stopped || locked || (reading && polling)) return false;
      const before = current;
      if (reading) polling = true;
      else {
        locked = true;
        for (const id of [
          'publish',
          'send',
          'join',
          'close',
          'leave',
          'open',
          'propose',
        ] as const)
          $(id).disabled = true;
      }
      try {
        const payload = await service.request(config, token, {
          ...extra,
          op,
          id: current?.id,
          version: current?.version,
        });
        if (stopped || (reading && (before !== current || locked)))
          return false;
        if ('accessEnded' in payload) {
          stop('Access ended');
          return false;
        }

        updates?.note(true);
        if ('error' in payload)
          throw Error(payload.error || 'Room unavailable');
        if (op !== 'view' || $('notice').dataset.reconnect)
          $('notice').textContent = '';
        delete $('notice').dataset.reconnect;
        display(payload);
        return true;
      } catch (e) {
        if (
          op === 'view' ||
          e instanceof TypeError ||
          (e instanceof Error && e.name === 'TimeoutError')
        )
          updates?.note(false);
        if (['livePulse', 'liveClaim', 'liveShare'].includes(op)) return false;
        if (op === 'view') $('notice').dataset.reconnect = '1';
        const message =
          op === 'view'
            ? 'Connection lost. Reconnecting…'
            : (e instanceof Error ? e.message : 'Room unavailable') +
              ' Check the room before retrying.';
        $(dialog.open ? 'copied' : 'notice').textContent = message;
        return false;
      } finally {
        if (reading) polling = false;
        else {
          locked = false;
          for (const id of [
            'publish',
            'send',
            'join',
            'close',
            'leave',
            'open',
            'propose',
          ] as const)
            $(id).disabled = false;
          if (selection) updateReview();
        }
      }
    }
    async function post(op: 'post' | 'share', id: 'text' | 'answer') {
      if (op === 'share' && !selection?.grant) return;
      if (locked) return;
      const text = $(id).value;
      if (!text.trim()) return;
      const extras =
        op === 'share' && selection
          ? {
              profile: selection.profile,
              selection: selection.grant,
              edited: $('edited').checked,
            }
          : {};
      if (
        !retry ||
        retry.text !== text ||
        retry.op !== op ||
        retry.selection !== extras.selection ||
        retry.edited !== extras.edited
      )
        retry = { request: crypto.randomUUID(), op, text, ...extras };
      if (await send(op, { ...retry, seen: selection?.seen })) {
        retry = null;
        if ($(id).value === text) {
          if (id === 'text') editor.clear();
          else $(id).value = '';
        }
        if (op === 'share') dialog.close();
        else {
          $('text').focus();
          $('thread').scrollTop = $('thread').scrollHeight;
        }
      }
    }
    $('composer').onsubmit = (e) => {
      e.preventDefault();
      if (!editor.composing()) post('post', 'text');
    };
    $('text').onkeydown = (e) => {
      if (
        e.key === 'Enter' &&
        !e.shiftKey &&
        !e.isComposing &&
        e.keyCode !== 229
      ) {
        e.preventDefault();
        if (!e.repeat) $('composer').requestSubmit();
      }
    };
    $('setup').onsubmit = (e) => {
      e.preventDefault();
      const book = discussion.selection();
      if (!book) return;
      if (current?.emailInvites) {
        const email = $('guest').value.trim(),
          notify = $('notify').checked;
        if (
          !confirm(
            'Open this room for ' +
              email +
              '?' +
              (notify
                ? ' A new guest will receive an email.'
                : ' You will share the link yourself.'),
          )
        )
          return;
        send('invite', {
          ...book,
          email,
          notify,
          assistants: $('offer').checked,
        });
        return;
      }
      send('open', {
        ...book,
        guest: $('guest').value.trim(),
        assistants: $('offer').checked,
      });
    };
    $('join').onclick = () => send('join', { assistants: $('accept').checked });
    for (const op of ['close', 'leave'] as const)
      $(op).onclick = () => {
        if (confirm('End the session for both people and clear the room?'))
          send(op);
      };
    $('copyInvite').onclick = async () => {
      if (current?.status !== 'invited') return;
      const text =
        'Join my private Rosetta Ready Room at ' +
        location.origin +
        '/ with the email address I invited. Request a one-time email code to sign in. Never share that code. This room closes at ' +
        new Date(current.expires * 1000).toLocaleString(undefined, {
          timeZoneName: 'short',
        }) +
        '.';
      try {
        await navigator.clipboard.writeText(text);
        $('notice').textContent =
          'Invitation copied. Share it directly with your guest.';
      } catch {
        $('notice').textContent = text;
      }
    };
    $('copyId').onclick = async () => {
      try {
        await navigator.clipboard.writeText($('subject').textContent ?? '');
        $('notice').textContent =
          'Account ID copied. Share it directly with the host.';
      } catch {
        $('notice').textContent = 'Select the account ID and copy it manually.';
      }
    };
    function describe(p: Assistant) {
      return [
        p.destination,
        p.desktop
          ? 'Guest-specific conversation · previous messages may be retained and used'
          : p.existing
            ? 'Existing conversation'
            : 'New conversation',
        p.desktop
          ? 'Owner’s Mac · private review or separately approved live chat'
          : p.mcp
            ? 'Manual or local MCP'
            : 'Manual',
      ].join(' · ');
    }
    function controls(room: Conversation) {
      visible('context', room.assistants);
      visible('local-mcp', !!config.local);
      const profiles = room.profiles ?? [];
      visible(
        'propose',
        !!desktop &&
          room.role === 'host' &&
          !profiles.some(
            (p) => p.owner === 'host' && p.name.toLowerCase() === 'addi',
          ),
      );
      const pending = profiles.some(
        (p) => !p.approved && p.owner !== room.role,
      );
      visible('jump', room.assistants && (pending || profiles.length === 0));
      $('jump').textContent = pending
        ? 'Review an assistant request ↓'
        : 'Add an assistant ↓';
      const mine = profiles.filter(
        (p) => p.approved && !p.live && p.owner === room.role,
      );
      visible('consult', mine.length > 0);
      const choice = $('choose').value;
      const selected = mine.find((p) => p.id === choice) ?? mine[0];
      $('choose').replaceChildren(
        ...mine.map((p) => new Option(p.name, p.id, false, p === selected)),
      );
      visible('choose', mine.length > 1);
      $('choose').onchange = () => {
        if (current?.status === 'active') controls(current);
      };
      $('ask').disabled = !room.lines.length;
      $('ask').textContent = selected
        ? (selected.selection ? 'Resume ' : 'Ask ') + selected.name + ' ↗'
        : 'Ask';
      $('profiles').replaceChildren(
        ...profiles.map((p) => {
          const own = room.role === p.owner;
          const box = node('div', ''),
            actions = node('div', '');
          actions.className = 'actions';
          const action = (op: Operation, label: string, kind: string) => {
            const btn = node('button', label);
            btn.className = kind;
            btn.onclick = () => send(op, { profile: p.id });
            actions.append(btn);
          };
          if (!own && !p.approved) action('allow', 'Allow', '');
          action(
            'remove',
            own ? 'Remove' : p.approved ? 'Revoke' : 'Decline',
            'quiet',
          );
          const label = node(
            'strong',
            p.name + ' · ' + (own ? 'Yours' : names[p.owner]),
          );
          if (p.owner === 'host' && p.name === 'Addi')
            label.prepend(addiAvatar());
          box.append(
            label,
            node('p', describe(p)),
            node(
              'p',
              p.approved
                ? p.progress
                  ? 'Reviewed through #' + p.progress
                  : 'Approved'
                : own
                  ? 'Awaiting approval'
                  : 'Approval requested',
            ),
            actions,
          );
          return box;
        }),
      );
    }
    $('propose').onclick = () =>
      send('add', {
        name: 'Addi',
        destination: 'Codex',
        existing: true,
        desktop: true,
        mcp: false,
      });
    $('add').onsubmit = async (e) => {
      e.preventDefault();
      const name = $('name').value.trim(),
        destination = $('destination').value.trim();
      if (
        ![name, destination].every((v) =>
          /^[\p{L}\p{N}][\p{L}\p{N} ._+()-]{0,39}$/u.test(v),
        )
      ) {
        $('notice').textContent =
          'Use a name and app starting with a letter or number. Omit links and special characters.';
        return;
      }
      if (
        await send('add', {
          name,
          destination,
          existing: $('existing').checked,
          mcp: $('mcp').checked,
        })
      ) {
        $('add').reset();
        $('adding').open = false;
      }
    };
    $('withdraw').onclick = () => {
      if (
        confirm(
          'Turn off all assistant sharing for the rest of this session? People can still chat.',
        )
      )
        send('withdraw');
    };
    function excerpt(lines: Message[], start: number, end: number) {
      return lines.slice(start - 1, end).map((l, i) => {
        const row = node('p', '');
        row.append(
          node(
            'b',
            '#' +
              (start + i) +
              ' · ' +
              speaker(l) +
              ' · ' +
              new Date(l.at).toLocaleTimeString() +
              ' · ' +
              elapsed(l.gapMs) +
              '\n',
          ),
          l.text,
        );
        return row;
      });
    }
    function preview() {
      if (!selection || selection.grant) return;
      const from = $('from').valueAsNumber,
        through = $('through').valueAsNumber;
      const valid =
        $('from').validity.valid &&
        $('through').validity.valid &&
        from <= through;
      $('approve').disabled = !valid;
      $('preview').replaceChildren(
        ...(valid
          ? excerpt(selection.lines, from, through)
          : [node('p', 'Choose a valid message range.')]),
      );
      selection.from = from;
      selection.through = through;
      updateReview();
    }
    function updateReview() {
      if (!selection || current?.status !== 'active') return;
      const p = current.profiles.find(
        (p) => p.id === selection?.profile && p.approved,
      );
      if (!p || (selection.grant && p.selection?.id !== selection.grant)) {
        dialog.close();
        clearSelection();
        return;
      }
      const changed = current.lines.length > selection.through;
      visible('newer', changed && !!selection.grant);
      if (changed && selection.grant) {
        if (selection.seen !== current.lines.length) $('seen').checked = false;
        $('change').textContent = 'Newer messages are outside this selection.';
        if (
          selection.seen !== current.lines.length ||
          !$('recent').childElementCount
        )
          $('recent').replaceChildren(
            ...excerpt(
              current.lines,
              selection.through + 1,
              current.lines.length,
            ),
          );
      }
      selection.seen = current.lines.length;
      $('publish').disabled =
        locked ||
        !selection.grant ||
        (changed && !$('seen').checked) ||
        $('answer').value.length > 2500 ||
        !$('answer').value.trim();
    }
    function approved(p: Assistant) {
      const s = p.selection;
      if (!s || !selection || current?.status !== 'active') return;
      selection.grant = s.id;
      $('from').disabled = $('through').disabled = true;
      visible('approve', false);
      visible('warning', false);
      visible('approved', true);
      visible('publish', true);
      $('until').textContent =
        'Approved through #' +
        s.through +
        ' · Ends ' +
        new Date(s.expiresAt).toLocaleTimeString();
      visible('desktop', !!desktop && !!p.desktop && current.role === 'host');
      visible('connection', !!p.connection);
      if (p.connection) {
        $('key').textContent = s.id;
        $('settings').value = JSON.stringify(p.connection, null, 2);
      } else if (p.mcp)
        $('copied').textContent =
          'Local connector unavailable. You can still copy the prompt for this destination.';
      updatePacket();
      updateReview();
    }
    $('ask').onclick = () => {
      if (locked || current?.status !== 'active') return;
      const p = current.profiles.find(
        (p) =>
          p.id === $('choose').value && p.owner === current?.role && p.approved,
      );
      if (!p) return;
      clearSelection();
      selection = {
        profile: p.id,
        lines: current.lines,
        role: current.role,
        from: 1,
        through: current.lines.length,
      };
      $('assistant').textContent = 'Ask ' + p.name;
      $('route').textContent =
        describe(p) +
        '. Use this destination only. Your plan or provider may charge for use.';
      $('from').max = $('through').max = String(current.lines.length);
      const progress = p.progress ?? 0;
      $('from').valueAsNumber =
        p.selection?.from ??
        (progress < current.lines.length ? progress + 1 : 1);
      $('through').valueAsNumber = p.selection?.through ?? current.lines.length;
      $('from').disabled = $('through').disabled = false;
      $('question').value = '';
      visible('share', typeof navigator.share === 'function');
      visible('approved', false);
      visible('publish', false);
      visible('approve', true);
      visible('warning', true);
      $('connection').open = false;
      preview();
      if (p.selection) approved(p);
      dialog.showModal();
      dialog.scrollTop = 0;
    };
    $('from').oninput = $('through').oninput = preview;
    $('seen').onchange = $('answer').oninput = () => {
      if (!locked) updateReview();
    };
    $('approve').onclick = async () => {
      if (!selection || locked) return;
      const { profile, from, through } = selection;
      $('from').disabled = $('through').disabled = true;
      const ok = await send('select', { profile, from, through });
      if (!selection || current?.status !== 'active') return;
      const p = current.profiles.find((p) => p.id === profile);
      if (ok && p?.selection) approved(p);
      else $('from').disabled = $('through').disabled = false;
    };
    function updatePacket() {
      if (selection?.grant)
        $('packet').value = packet(selection, $('question').value);
    }
    $('question').oninput = updatePacket;
    async function authorized() {
      const key = selection?.grant;
      if (polling) {
        $('copied').textContent = 'Refreshing the room. Try again shortly.';
        return false;
      }
      return (
        !!key &&
        (await send('view')) &&
        selection?.grant === key &&
        !!$('packet').value
      );
    }
    $('desktop').onclick = () => {
      if (
        !selection?.grant ||
        current?.status !== 'active' ||
        current.role !== 'host' ||
        !desktop ||
        !current.profiles.some(
          (p) => p.desktop && p.selection?.id === selection?.grant,
        )
      )
        return;
      if (
        $('answer').value.trim() &&
        !confirm('Replace your current draft when the new one is ready?')
      )
        return;
      const frozen = selection,
        original = $('answer').value;
      const route = desktopRoute(current, frozen.profile);
      if (!route) {
        $('copied').textContent =
          'Cannot verify the guest. Refresh the room and relaunch the Mac companion.';
        return;
      }
      const s = current.profiles.find(
        (p) => p.id === frozen.profile,
      )?.selection;
      if (!s) return;
      disconnect?.();
      disconnect = reviewOnDesktop(desktop, {
        payload: {
          route,
          question: reviewQuestion($('question').value.slice(0, 2500)),
          expires: s.expiresAt,
          lines: dialogue(frozen.lines, frozen.from, frozen.through),
        },
        valid: async () =>
          selection === frozen &&
          (await authorized()) &&
          selection === frozen &&
          matchesRoute(route, current) &&
          Date.now() < s.expiresAt,
        note: (message) => {
          $('copied').textContent = message;
        },
        draft: (text) => {
          if ($('answer').value !== original) {
            $('copied').textContent =
              'Draft changed here. Review the response in your private client.';
            return;
          }
          $('answer').value = text;
          $('edited').checked = false;
          $('answer').oninput = () => {
            $('edited').checked = true;
            updateReview();
          };
          updateReview();
          $('answer').focus();
        },
      });
    };
    $('copy').onclick = async () => {
      try {
        if (!(await authorized())) return;
        await navigator.clipboard.writeText($('packet').value);
        $('copied').textContent =
          'Copied. Paste into your own assistant, then review its answer here.';
      } catch {
        $('packet').closest('details')!.open = true;
        $('packet').select();
        $('copied').textContent =
          'Copy the selected text to your own assistant.';
      }
    };
    $('share').onclick = async () => {
      try {
        if (!(await authorized())) return;
        await navigator.share({ text: $('packet').value });
      } catch (e) {
        if (!(e instanceof Error) || e.name !== 'AbortError')
          $('copied').textContent = 'Use Copy prompt instead.';
      }
    };
    $('cancel').onclick = async () => {
      if (locked || !selection) return;
      if (
        !selection.grant ||
        (await send('cancel', {
          profile: selection.profile,
          selection: selection.grant,
        }))
      )
        dialog.close();
      else if (selection)
        $('copied').textContent =
          'Could not confirm cancellation. Reconnect and retry. Access expires automatically.';
    };
    dialog.oncancel = (e) => {
      e.preventDefault();
      $('cancel').click();
    };
    dialog.onclose = () => {
      if (!dialog.open) clearSelection();
    };
    $('publish').onclick = () => {
      if (selection?.grant && !$('publish').disabled) post('share', 'answer');
    };
    $('login').onclick = () => signIn(config);
    $('logout').onclick = async () => {
      if (current?.profiles?.some((p) => p.live)) await liveDriver.disconnect();
      sessionStorage.removeItem('access');
      stop('Signed out');
      signOut(config);
    };
    async function boot() {
      config = await service.config();
      if (config.local && location.hostname === '127.0.0.1') {
        $('mode').textContent = 'Local test only';
        token =
          location.hash.slice(1) || (sessionStorage.getItem('access') ?? '');
        history.replaceState(null, '', '/');
      } else {
        desktop = pairDesktop();
        if (desktop) $('mode').textContent = 'Private · Mac review';
        token =
          (await finish(config)) || (sessionStorage.getItem('access') ?? '');
        if (!token) {
          $('title').textContent = 'Sign in to join';
          visible('login', true);
          return;
        }
        visible('logout', true);
      }
      const zone = new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' })
        .formatToParts(new Date())
        .find((part) => part.type === 'timeZoneName');
      if (zone) $('loom').append(' (' + zone.value + ')');
      sessionStorage.access = token;
      await send('view');
      const poll = async () => {
        if (stopped || updates) return;
        await send('view');
        setTimeout(
          poll,
          document.hidden && !current?.profiles?.some((p) => p.live)
            ? 10000
            : 2000,
        );
      };
      setTimeout(poll, 1800);
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && !updates) send('view');
      });
      setInterval(() => {
        if (
          selection?.grant &&
          current?.profiles?.some(
            (p) =>
              p.selection?.id === selection?.grant &&
              p.selection &&
              Date.now() >= p.selection.expiresAt,
          )
        ) {
          dialog.close();
          clearSelection();
          $('notice').textContent =
            'Selection expired. Review the messages again.';
        }
        if (
          current?.profiles?.some((p) => p.live && p.live.until <= Date.now())
        )
          liveDriver.expired();
        if (current?.expires && Date.now() >= current.expires * 1000)
          stop('Session expired');
      }, 1000);
    }
    boot().catch(() => {
      sessionStorage.removeItem('access');
      stop('Unable to sign in');
      if (config && !config.local) visible('login', true);
    });
  }
}
