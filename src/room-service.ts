import { createHash } from "node:crypto";
import { parseDiscussion } from "./discussion.js";
import { liveControl } from "./live.js";
import { normalizeEmail, type IGuestDirectory } from "./guest-directory.js";
import { inject, injectable, optional } from "inversify";
import type { IRoomRepository } from "./room-repository.js";
import {
  ROOM_TOKENS as T,
  type Config,
  type Call,
  type Room,
  type Result,
  type Line,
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
const label = (v: unknown): v is string =>
  typeof v === "string" &&
  /^[\p{L}\p{N}][\p{L}\p{N} ._+()-]{0,39}$/u.test(v) &&
  v === v.trim();
const index = (n: unknown): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n > 0;
const unavailable = error(
  409,
  "Assistant unavailable. Check approval and selection.",
);
const ok = (body: Record<string, unknown>) => ({ status: 200, body });
/** All decisions use the authenticated subject. Guest identity and host controls never come from message text. */
@injectable()
export class RoomService implements IRoomService {
  constructor(
    @inject(T.store) private readonly _store: IRoomRepository,
    @inject(T.config) private readonly _config: Config,
    @inject(T.directory)
    @optional()
    private readonly _directory?: IGuestDirectory,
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
          return ok({
            status: host ? "setup" : "waiting",
            ...(this._directory ? { emailInvites: true } : { subject }),
          });
        const discussion =
          input.discussion === undefined
            ? undefined
            : parseDiscussion(input.discussion);
        if (discussion === null) return invalid;
        if (op === "invite" && host && this._directory) {
          const email = normalizeEmail(input.email);
          if (!email || typeof input.notify !== "boolean") return invalid;
          // Reserve the only seat before making a call that can deliver email.
          const pending: Room = {
            id: this._config.uuid(),
            version: 1,
            host: subject,
            guest: "",
            inviting: true,
            joined: false,
            closed: false,
            lines: [],
            assistants: input.assistants === true,
            expires: Math.floor(now / 1000) + 45,
          };
          if (!(await this._store.save(pending, prior))) return conflict;
          const release = async (result: Result) => {
            await this._store.save(
              {
                ...pending,
                version: 2,
                closed: true,
                host: "",
                assistants: false,
              },
              pending,
            );
            return result;
          };
          let identity;
          try {
            identity = await this._directory.resolve(email, input.notify);
          } catch {
            return release(
              error(
                503,
                "Could not confirm guest access. Check the address and retry. An email may already have been sent.",
              ),
            );
          }
          if (!uuid(identity.subject) || identity.subject === subject)
            return release(
              error(400, "Use a different email address for the guest."),
            );
          if (this._config.now() >= pending.expires * 1000)
            return release(conflict);
          const next = {
            ...pending,
            ...(discussion && { discussion }),
            inviting: false,
            guest: identity.subject,
            invitation: identity.invitation,
            version: 2,
            expires: Math.floor(now / 1000) + 7200,
          };
          return (await this._store.save(next, pending))
            ? this.view(next, true)
            : conflict;
        }
        if (this._directory && op === "open") return denied;
        if (op !== "open" || !host) return denied;
        if (!uuid(input.guest) || input.guest === subject) return invalid;
        const next: Room = {
          id: this._config.uuid(),
          version: 1,
          host: subject,
          guest: input.guest,
          ...(discussion && { discussion }),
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
      if (prior.inviting)
        return op === "view"
          ? ok({ status: "preparing", role: "host", emailInvites: true })
          : conflict;
      if (op === "view") return this.view(prior, host);
      if (input.id !== prior.id) return denied;
      const next = structuredClone(prior);
      if (op === "close" || op === "leave") {
        if ((op === "close") !== host) return denied;
        next.closed = true;
        delete next.discussion;
        next.lines = [];
        next.profiles = [];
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
        const owner = host ? "host" : "guest";
        const profiles = (next.profiles ??= []);
        for (const p of profiles)
          if (p.live && p.live.until <= now) delete p.live;
        const profile = profiles.find((p) => p.id === input.profile);
        const owned =
          profile?.owner === owner && profile.approved ? profile : undefined;
        if (op !== "post" && !next.assistants) return denied;
        if (op === "withdraw") {
          next.assistants = false;
          next.profiles = [];
        } else if (op === "add") {
          const { name, destination, existing, mcp } = input;
          if (
            !label(name) ||
            !label(destination) ||
            typeof existing !== "boolean" ||
            typeof mcp !== "boolean" ||
            (mcp && !this._config.localMcp)
          )
            return invalid;
          if (
            input.desktop === true &&
            (!host ||
              name !== "Addi" ||
              destination !== "Codex" ||
              !existing ||
              mcp)
          )
            return denied;
          const mine = profiles.filter((p) => p.owner === owner);
          if (
            mine.length >= 4 ||
            mine.some((p) => p.name.toLowerCase() === name.toLowerCase())
          )
            return error(
              409,
              "Choose a unique name. Each person can add four assistants.",
            );
          profiles.push({
            id: this._config.uuid(),
            owner,
            name,
            destination,
            existing,
            mcp,
            ...(input.desktop === true ? { desktop: true } : {}),
            approved: false,
            progress: 0,
          });
        } else if (op === "allow") {
          if (!profile || profile.owner === owner) return denied;
          profile.approved = true;
        } else if (op === "remove") {
          if (!profile) return unavailable;
          next.profiles = profiles.filter((p) => p !== profile);
        } else if (
          typeof op === "string" &&
          op.startsWith("live") &&
          op !== "liveShare"
        ) {
          if (
            !profile?.desktop ||
            profile.owner !== "host" ||
            !profile.approved ||
            !liveControl(next, profile, host, input, now, this._config)
          )
            return unavailable;
        } else if (op === "select") {
          const { from, through } = input;
          if (!owned || owned.live) return unavailable;
          if (
            !index(from) ||
            !index(through) ||
            from > through ||
            through > prior.lines.length
          )
            return invalid;
          if (owned.selection && owned.selection.expiresAt > now)
            return unavailable;
          owned.selection = {
            id: this._config.uuid(),
            from,
            through,
            expiresAt: Math.min(now + 600000, next.expires * 1000),
          };
        } else if (op === "cancel") {
          if (!owned?.selection || owned.selection.id !== input.selection)
            return unavailable;
          delete owned.selection;
        } else if (op === "post" || op === "share" || op === "liveShare") {
          const { text, request } = input;
          if (
            typeof text !== "string" ||
            !text.trim() ||
            text.length > 2500 ||
            !uuid(request)
          )
            return invalid;
          const role =
            op === "post" ? owner : host ? "host-assistant" : "guest-assistant";
          const duplicate = prior.lines.find((l) => l.id === request);
          if (duplicate)
            return duplicate.role === role &&
              duplicate.text === text &&
              (op === "post" ||
                (uuid(input.selection) &&
                  duplicate.attribution?.selection === input.selection &&
                  duplicate.attribution.profile === input.profile &&
                  duplicate.attribution.edited === (input.edited === true)))
              ? this.view(prior, host)
              : conflict;
          let source: Pick<Line, "attribution" | "through"> = {};
          if (op === "liveShare") {
            const live = owned?.live,
              claim = live?.claim;
            if (
              !host ||
              !owned?.desktop ||
              !live ||
              live.id !== input.session ||
              live.until <= now ||
              !claim ||
              claim.id !== input.selection ||
              (!live.automatic && input.reviewed !== true) ||
              (live.automatic && input.edited === true)
            )
              return unavailable;
            source = {
              through: claim.through,
              attribution: {
                name: owned.name,
                profile: owned.id,
                selection: claim.id,
                from: claim.from,
                edited: input.edited === true,
                live: live.automatic,
              },
            };
            live.cursor = claim.through;
            delete live.claim;
            owned.progress = Math.max(owned.progress, claim.through);
          } else if (op === "share") {
            if (!uuid(input.selection) || !uuid(input.profile)) return denied;
            const selection = owned?.selection;
            if (
              !owned ||
              !selection ||
              selection.id !== input.selection ||
              selection.expiresAt <= now
            )
              return unavailable;
            if (input.seen !== prior.lines.length) return conflict;
            source = {
              through: selection.through,
              attribution: {
                edited: input.edited === true,
                name: owned.name,
                profile: owned.id,
                selection: selection.id,
                from: selection.from,
              },
            };
            owned.progress = Math.max(owned.progress, selection.through);
            delete owned.selection;
          }
          const last = prior.lines.at(-1);
          next.lines.push({
            id: request,
            role,
            text,
            ...source,
            at: now,
            gapMs: last ? Math.max(0, now - last.at) : null,
            sinceStartMs: Math.max(0, now - (prior.lines[0]?.at ?? now)),
          });
        } else return invalid;
      }
      next.version++;
      if (
        !next.closed &&
        (next.lines.length > 500 ||
          Buffer.byteLength(JSON.stringify(next)) > 240000)
      )
        return error(413, "Room full. Close it to start a new one.");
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
      return ok({
        ...base,
        ...(host && room.invitation ? { invitation: room.invitation } : {}),
        status: host ? "invited" : "consent",
      });
    const profiles = (room.profiles ?? []).map(
      ({ selection, progress, live, ...p }) => {
        const active =
          live && live.until > this._config.now() ? live : undefined;
        if (p.owner !== base.role) {
          if (!active) return p;
          const { claim, ...publicState } = active;
          return { ...p, live: { ...publicState, responding: !!claim } };
        }
        return {
          ...p,
          progress,
          ...(active ? { live: active } : {}),
          ...(selection && selection.expiresAt > this._config.now()
            ? { selection }
            : {}),
        };
      },
    );
    // Published attribution survives removal. Grant identifiers never enter the public transcript.
    const lines = room.lines.map(({ attribution, ...line }) =>
      attribution
        ? {
            ...line,
            name: attribution.name,
            ...(attribution.live ? { automatic: true } : {}),
            edited: attribution.edited,
            from: attribution.from,
          }
        : line,
    );
    return ok({
      ...base,
      status: "active",
      // A correlation key, never an authorization grant. Scope it to the
      // verified pair and pool. No guest-supplied identity or thread IDs.
      ...(host &&
        profiles.some((p) => p.desktop && p.owner === "host" && p.approved) && {
          guestKey: createHash("sha256")
            .update(
              JSON.stringify([
                "desktop-v2",
                this._config.pool ?? "local",
                room.host,
                room.guest,
              ]),
            )
            .digest("hex"),
        }),
      ...(room.discussion && { discussion: room.discussion }),
      profiles,
      lines,
    });
  }
}
