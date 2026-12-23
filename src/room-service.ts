import { inject, injectable } from "inversify";
import type { IRoomRepository } from "./room-repository.js";
import {
  ROOM_TOKENS as T,
  type Config,
  type Call,
  type Room,
  type Result,
} from "./types.js";
export interface IRoomService {
  execute(call: Call): Promise<Result>;
}
const uuid = (s: unknown): s is string =>
  typeof s === "string" &&
  /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s);
const error = (status: number, message: string) => ({
  status,
  body: { error: message },
});
const denied = error(403, "Room unavailable");
const conflict = error(409, "Room changed. Review it before retrying.");
const invalid = error(400, "Invalid request");
const ok = (body: Record<string, unknown>) => ({ status: 200, body });
/** All decisions use the authenticated subject. Guest identity and host controls never come from message text. */
@injectable()
export class RoomService implements IRoomService {
  constructor(
    @inject(T.store) private readonly _store: IRoomRepository,
    @inject(T.config) private readonly _config: Config,
  ) {}
  async execute({ subject, input }: Call): Promise<Result> {
    const { op } = input;
    if (!uuid(subject) || !uuid(this._config.host)) return denied;
    const host = subject === this._config.host;
    for (let attempt = 0; attempt < 5; attempt++) {
      const prior = await this._store.read();
      const now = this._config.now();
      const active = prior && !prior.closed && prior.expires * 1000 > now;
      if (!active) {
        if (op === "view")
          return ok({ status: host ? "setup" : "waiting", subject });
        if (op !== "open" || !host) return denied;
        if (!uuid(input.guest) || input.guest === subject) return invalid;
        const next: Room = {
          id: this._config.uuid(),
          version: 1,
          host: subject,
          guest: input.guest,
          joined: false,
          expires: Math.floor(now / 1000) + 7200,
          closed: false,
          lines: [],
          assistants: input.assistants === true,
        };
        if (await this._store.save(next, prior)) return this.view(next, true);
        return conflict;
      }
      if (
        prior.host !== this._config.host ||
        (!host && prior.guest !== subject)
      )
        return denied;
      if (op === "view") return this.view(prior, host);
      if (input.id !== prior.id) return denied;
      const next = structuredClone(prior);
      if (op === "close" || op === "leave") {
        if ((op === "close") !== host) return denied;
        next.closed = true;
        next.lines = [];
        next.assistants = false;
        next.guest = "";
        next.host = "";
      } else if (op === "join") {
        if (host || prior.joined || prior.version !== input.version)
          return conflict;
        next.joined = true;
        next.assistants = prior.assistants && input.assistants === true;
      } else {
        if (!prior.joined) return denied;
        if (op === "post" || op === "share") {
          const { text, request } = input;
          if (
            typeof text !== "string" ||
            !text.trim() ||
            text.length > 2500 ||
            !uuid(request)
          )
            return invalid;
          const role =
            op === "share"
              ? host
                ? "host-assistant"
                : "guest-assistant"
              : host
                ? "host"
                : "guest";
          const through = op === "share" ? Number(input.through) : undefined;
          if (
            through !== undefined &&
            (!prior.assistants ||
              !Number.isSafeInteger(through) ||
              through < 1 ||
              through > prior.lines.length)
          )
            return denied;
          const duplicate = prior.lines.find((l) => l.id === request);
          if (duplicate)
            return duplicate.role === role &&
              duplicate.text === text &&
              duplicate.through === through
              ? this.view(prior, host)
              : conflict;
          const last = prior.lines.at(-1);
          next.lines.push({
            id: request,
            role,
            text,
            ...(through ? { through } : {}),
            at: now,
            gapMs: last ? Math.max(0, now - last.at) : null,
            sinceStartMs: Math.max(0, now - (prior.lines[0]?.at ?? now)),
          });
          if (
            next.lines.length > 500 ||
            Buffer.byteLength(JSON.stringify(next)) > 240000
          )
            return error(413, "Room full. Close it to start a new one.");
        } else return invalid;
      }
      next.version++;
      if (await this._store.save(next, prior))
        return next.closed ? ok({ status: "closed" }) : this.view(next, host);
    }
    return conflict;
  }
  private view(room: Room, host: boolean) {
    const base = {
      assistants: room.assistants,
      id: room.id,
      version: room.version,
      expires: room.expires,
      role: host ? "host" : "guest",
    };
    if (!room.joined)
      return ok({ ...base, status: host ? "invited" : "consent" });
    return ok({ ...base, status: "active", lines: room.lines });
  }
}
