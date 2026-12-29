import * as z from 'zod/mini';
import type { ClientConfig, Snapshot } from '../types.js';

// The public projection differs from the stored room. In particular, a peer
// sees neither an owner's private selection nor an in-flight claim.
const str = z.string(),
  num = z.number(),
  bool = z.boolean();
const role = z.enum(['host', 'guest']);
const span = { id: str, from: num, through: num };
const message = z.object({
  id: str,
  at: num,
  text: str,
  gapMs: z.nullable(num),
  sinceStartMs: num,
  role: z.enum(['host', 'guest', 'host-assistant', 'guest-assistant']),
  name: z.optional(str),
  from: z.optional(num),
  through: z.optional(num),
  delivered: z.optional(bool),
  edited: z.optional(bool),
  automatic: z.optional(bool),
});
const live = z.object({
  id: str,
  until: num,
  automatic: bool,
  chronicle: bool,
  rehearsal: bool,
  cursor: z.optional(num),
  responding: z.optional(bool),
  claim: z.optional(z.object({ ...span, attempt: z.optional(str) })),
});
const assistant = z.object({
  id: str,
  owner: role,
  name: str,
  destination: str,
  existing: bool,
  mcp: bool,
  approved: bool,
  desktop: z.optional(bool),
  progress: z.optional(num),
  live: z.optional(live),
  selection: z.optional(z.object({ ...span, expiresAt: num })),
  connection: z.optional(z.object({ command: str, args: z.array(str) })),
});
const room = { role, id: str, version: num, expires: num, assistants: bool };
const response = z.union([
  z.object({ status: z.literal('closed') }),
  z.object({
    status: z.enum(['setup', 'waiting', 'preparing']),
    role: z.optional(role),
    subject: z.optional(str),
    emailInvites: z.optional(bool),
  }),
  z.object({
    ...room,
    status: z.enum(['consent', 'invited']),
    invitation: z.optional(z.enum(['email', 'link'])),
  }),
  z.object({
    ...room,
    status: z.literal('active'),
    guestKey: z.optional(str),
    discussion: z.optional(
      z.object({
        hostName: str,
        guestName: str,
        title: str,
        questions: z.array(str).check(z.length(7)),
      }),
    ),
    lines: z.array(message),
    profiles: z.array(assistant),
  }),
]);
const configuration = z.union([
  z.object({ local: z.literal(true), api: str }),
  z.object({ api: str, domain: str, clientId: str, updates: z.optional(str) }),
]);
export function readConfig(value: unknown): ClientConfig {
  const result = configuration.safeParse(value);
  if (!result.success) throw Error('Invalid room configuration');
  return result.data;
}
export function readSnapshot(value: unknown): Snapshot | { status: 'closed' } {
  const result = response.safeParse(value);
  if (!result.success) throw Error('Incomplete room response');
  return result.data;
}
