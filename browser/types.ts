import type { Input, Line, Profile, Room } from '../src/types.js';
import type { Live } from '../src/live.js';

export type Participant = Profile['owner'];
export type ClientConfig = {
  api: string;
  updates?: string;
  local?: boolean;
  domain?: string;
  clientId?: string;
};
export type Message = Omit<Line, 'attribution'> & {
  name?: string;
  edited?: boolean;
  automatic?: boolean;
  from?: number;
};
export type Assistant = Omit<Profile, 'progress' | 'live'> & {
  progress?: number;
  live?: Live & { responding?: boolean };
  connection?: unknown;
};
type View = {
  role?: Participant;
  emailInvites?: boolean;
  subject?: string;
  guestKey?: string;
  invitation?: Room['invitation'];
  discussion?: Room['discussion'];
};
type Identified = Pick<Room, 'id' | 'version' | 'expires' | 'assistants'> & {
  role: Participant;
};
export type Conversation = View &
  Identified & { status: 'active'; profiles: Assistant[]; lines: Message[] };
export type Snapshot =
  | Conversation
  | (View & { profiles?: never; lines?: never } & (
        | (Identified & { status: 'consent' | 'invited' })
        | {
            status: 'setup' | 'waiting' | 'preparing';
            id?: never;
            version?: never;
            expires?: never;
            assistants?: never;
          }
      ));
export type Review = {
  profile: string;
  lines: Message[];
  role: Participant;
  from: number;
  through: number;
  grant?: string;
  seen?: number;
};
export type Pair = { origin: string; proof: string; owner: string };
export type Route = {
  room: string;
  profile: string;
  guest: string;
  until: number;
};
export type Operation =
  | 'view'
  | 'open'
  | 'invite'
  | 'join'
  | 'close'
  | 'leave'
  | 'post'
  | 'add'
  | 'allow'
  | 'remove'
  | 'withdraw'
  | 'select'
  | 'cancel'
  | 'share'
  | 'liveAccept'
  | 'liveStop'
  | 'liveOffer'
  | 'liveShare'
  | 'liveClaim'
  | 'liveReceipt'
  | 'livePulse';
export type Send = (op: Operation, extra?: Input) => Promise<boolean>;
export const BROWSER_TOKENS = {
  repository: Symbol.for('BrowserRoomRepository'),
  service: Symbol.for('BrowserRoomService'),
  handler: Symbol.for('BrowserRoomHandler'),
} as const;
