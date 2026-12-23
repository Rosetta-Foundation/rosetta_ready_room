import type { Config, Input, Profile, Room } from "./types.js";

export type Live = {
  id: string;
  automatic: boolean;
  chronicle: boolean;
  rehearsal: boolean;
  until: number;
  cursor?: number;
  claim?: { id: string; from: number; through: number; attempt?: string };
};

// The surrounding room compare-and-swap commits the consent, cursor and
// transcript together. Never revive an expired agreement on a late heartbeat.
export function liveControl(
  room: Room,
  p: Profile,
  host: boolean,
  input: Input,
  now: number,
  config: Config,
) {
  const live = p.live;
  const deadline = Math.min(now + 75000, room.expires * 1000);
  if (input.op === "liveOffer") {
    const { automatic, chronicle, rehearsal } = input;
    if (
      !host ||
      live ||
      (p.selection && p.selection.expiresAt > now) ||
      typeof automatic !== "boolean" ||
      typeof chronicle !== "boolean" ||
      typeof rehearsal !== "boolean"
    )
      return false;
    delete p.selection;
    p.live = {
      id: config.uuid(),
      automatic,
      chronicle,
      rehearsal,
      until: deadline,
    };
    return true;
  }
  if (!live || live.id !== input.session || live.until <= now) return false;
  if (input.op === "liveStop") {
    delete p.live;
    return true;
  }
  if (input.op === "liveAccept") {
    if (host || live.cursor !== undefined) return false;
    live.cursor = room.lines.length;
    return true;
  }
  if (!host) return false;
  if (input.op === "liveReceipt") {
    if (!live.claim || live.claim.id !== input.selection) return false;
    for (const line of room.lines.slice(
      live.claim.from - 1,
      live.claim.through,
    )) {
      if (line.role === "host" || line.role === "guest") line.delivered = true;
    }
    return true;
  }
  if (input.op === "livePulse") {
    live.until = deadline;
    return true;
  }
  const attempt = input.request;
  if (
    attempt !== undefined &&
    (typeof attempt !== "string" || !/^[0-9a-f-]{36}$/.test(attempt))
  )
    return false;
  if (
    input.op === "liveClaim" &&
    live.claim &&
    attempt &&
    attempt === live.claim.attempt
  )
    return input.through === live.claim.through && input.seen === live.cursor;
  if (
    input.op !== "liveClaim" ||
    live.claim ||
    live.cursor === undefined ||
    input.seen !== live.cursor
  )
    return false;
  const human = (i: number) => ["host", "guest"].includes(room.lines[i].role);
  let first = live.cursor;
  while (first < room.lines.length && !human(first)) first++;
  if (first === room.lines.length) return false;
  const end = input.through;
  if (
    typeof end !== "number" ||
    !Number.isInteger(end) ||
    end <= first ||
    end > room.lines.length ||
    !human(end - 1)
  )
    return false;
  // A guest can supply context but cannot start an owner's personal-plan turn.
  if (
    !live.rehearsal &&
    room.lines[end - 1].role !== "host" &&
    input.requested !== true
  )
    return false;
  live.claim = {
    id: config.uuid(),
    from: first + 1,
    through: end,
    ...(attempt ? { attempt } : {}),
  };
  live.until = deadline;
  return true;
}
