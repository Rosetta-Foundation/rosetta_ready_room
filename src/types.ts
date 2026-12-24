import type { Discussion } from "./discussion.js";
import type { Live } from "./live.js";
export const ROOM_TOKENS = {
  pool: Symbol.for("GuestPool"),
  cognito: Symbol.for("GuestClient"),
  directory: Symbol.for("GuestDirectory"),
  handler: Symbol.for("RoomHandler"),
  service: Symbol.for("RoomService"),
  store: Symbol.for("RoomRepository"),
  config: Symbol.for("RoomConfig"),
  table: Symbol.for("RoomTable"),
} as const;
export type Role = "host" | "guest" | "host-assistant" | "guest-assistant";
export type Selection = {
  id: string;
  from: number;
  through: number;
  expiresAt: number;
};
export type Profile = {
  id: string;
  owner: "host" | "guest";
  name: string;
  destination: string;
  existing: boolean;
  mcp: boolean;
  desktop?: boolean;
  approved: boolean;
  live?: Live;
  progress: number;
  selection?: Selection;
};
export type Line = {
  delivered?: boolean;
  attribution?: {
    name: string;
    profile: string;
    selection: string;
    live?: boolean;
    edited: boolean;
    from: number;
  };
  role: Role;
  at: number;
  text: string;
  id: string;
  gapMs: number | null;
  sinceStartMs: number;
  through?: number;
};
export type Room = {
  discussion?: Discussion;
  id: string;
  version: number;
  host: string;
  guest: string;
  joined: boolean;
  inviting?: boolean;
  invitation?: "email" | "link";
  expires: number;
  lines: Line[];
  assistants: boolean;
  closed: boolean;
  profiles?: Profile[];
};
export type Config = {
  localMcp?: boolean;
  pool?: string;
  host: string;
  now: () => number;
  uuid: () => string;
};
export type Input = {
  discussion?: unknown;
  op?: unknown;
  automatic?: unknown;
  chronicle?: unknown;
  rehearsal?: unknown;
  session?: unknown;
  reviewed?: unknown;
  requested?: unknown;
  email?: unknown;
  notify?: unknown;
  id?: unknown;
  version?: unknown;
  guest?: unknown;
  text?: unknown;
  request?: unknown;
  assistants?: unknown;
  through?: unknown;
  from?: unknown;
  seen?: unknown;
  edited?: unknown;
  name?: unknown;
  destination?: unknown;
  existing?: unknown;
  mcp?: unknown;
  desktop?: unknown;
  profile?: unknown;
  selection?: unknown;
};
export type Result = { status: number; body: Record<string, unknown> };
export type Call = { subject: string; input: Input };
