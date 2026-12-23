export const ROOM_TOKENS = {
  handler: Symbol.for("RoomHandler"),
  service: Symbol.for("RoomService"),
  store: Symbol.for("RoomRepository"),
  config: Symbol.for("RoomConfig"),
  table: Symbol.for("RoomTable"),
} as const;
export type Role = "host" | "guest" | "host-assistant" | "guest-assistant";
export type Line = {
  role: Role;
  at: number;
  text: string;
  id: string;
  gapMs: number | null;
  sinceStartMs: number;
  through?: number;
};
export type Room = {
  id: string;
  version: number;
  host: string;
  guest: string;
  joined: boolean;
  expires: number;
  lines: Line[];
  assistants: boolean;
  closed: boolean;
};
export type Config = { host: string; now: () => number; uuid: () => string };
export type Input = {
  op?: unknown;
  id?: unknown;
  version?: unknown;
  guest?: unknown;
  text?: unknown;
  request?: unknown;
  assistants?: unknown;
  through?: unknown;
};
export type Result = { status: number; body: Record<string, unknown> };
export type Call = { subject: string; input: Input };
