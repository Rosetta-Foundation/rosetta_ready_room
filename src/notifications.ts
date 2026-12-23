import { randomUUID } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
} from "@aws-sdk/lib-dynamodb";
import {
  ApiGatewayManagementApiClient,
  PostToConnectionCommand,
} from "@aws-sdk/client-apigatewaymanagementapi";
import type { Result } from "./types.js";

type Listener = { connection: string; role: string; expires: number };
type Row = {
  pk: string;
  expires: number;
  revision: string;
  listeners?: Listener[];
  role?: string;
  room?: string;
  end?: number;
};
type Store = {
  read: (pk: string) => Promise<Row | undefined>;
  put: (row: Row, revision?: string) => Promise<boolean>;
};
const seconds = () => Math.floor(Date.now() / 1000);
const denied: Result = { status: 403, body: {} };

// A socket receives a fixed invalidation only. All text and commands stay
// behind the normal JWT and room checks, including after a reconnect.
export function notifications(
  store: Store,
  post: (connection: string) => Promise<void>,
  now = seconds,
) {
  async function issue(view: Result, id: unknown, exp: number) {
    const { role, status, expires } = view.body;
    if (
      view.status !== 200 ||
      status !== "active" ||
      !id ||
      view.body.id !== id ||
      typeof id !== "string" ||
      typeof expires !== "number" ||
      (role !== "guest" && role !== "host") ||
      !Number.isSafeInteger(exp) ||
      Math.min(exp, expires) <= now()
    )
      return denied;
    const ticket = randomUUID(),
      end = Math.min(exp, expires);
    const ok = await store.put({
      pk: "ticket:" + ticket,
      revision: randomUUID(),
      room: id,
      role,
      end,
      expires: Math.min(now() + 20, end),
    });
    return ok ? { status: 200, body: { ticket } } : denied;
  }
  async function connect(ticket: string | undefined, connection: string) {
    if (!ticket || !/^[0-9a-f-]{36}$/.test(ticket) || !connection) return false;
    const key = "ticket:" + ticket;
    const t = await store.read(key);
    if (!t?.room || !t.role || !t.end || t.expires <= now()) return false;
    // Consume before registration. DynamoDB TTL is cleanup, never authorization.
    if (
      !(await store.put(
        { pk: key, revision: randomUUID(), expires: t.expires },
        t.revision,
      ))
    )
      return false;
    const pk = "feed:" + t.room;
    for (let i = 0; i < 4; i++) {
      const old = await store.read(pk);
      if (t.expires <= now()) return false;
      const current = (old?.listeners ?? []).filter((l) => l.expires > now());
      const listeners = [
        ...current.filter((l) => l.role !== t.role),
        ...current.filter((l) => l.role === t.role).slice(-3),
        { connection, role: t.role, expires: t.end },
      ];
      if (
        await store.put(
          {
            pk,
            revision: randomUUID(),
            listeners,
            expires: Math.max(...listeners.map((l) => l.expires)),
          },
          old?.revision,
        )
      )
        return true;
    }
    return false;
  }
  async function changed(id: string) {
    const list = (await store.read("feed:" + id))?.listeners ?? [];
    await Promise.allSettled(
      list.filter((l) => l.expires > now()).map((l) => post(l.connection)),
    );
  }
  return { issue, connect, changed };
}
export function gateway(table: string, endpoint: string) {
  const db = DynamoDBDocumentClient.from(
    new DynamoDBClient({ maxAttempts: 1 }),
  );
  const ws = new ApiGatewayManagementApiClient({ endpoint, maxAttempts: 1 });
  return notifications(
    {
      async read(pk) {
        const row = await db.send(
          new GetCommand({
            TableName: table,
            Key: { pk },
            ConsistentRead: true,
          }),
          { abortSignal: AbortSignal.timeout(1200) },
        );
        return row.Item as Row | undefined;
      },
      async put(row, revision) {
        try {
          await db.send(
            new PutCommand({
              TableName: table,
              Item: row,
              ...(revision
                ? {
                    ConditionExpression: "#rev = :old",
                    ExpressionAttributeNames: { "#rev": "revision" },
                    ExpressionAttributeValues: { ":old": revision },
                  }
                : { ConditionExpression: "attribute_not_exists(pk)" }),
            }),
          );
          return true;
        } catch (e) {
          if (
            e instanceof Error &&
            e.name === "ConditionalCheckFailedException"
          )
            return false;
          throw e;
        }
      },
    },
    async (connection) => {
      await ws.send(
        new PostToConnectionCommand({
          ConnectionId: connection,
          Data: Buffer.from("changed"),
        }),
        { abortSignal: AbortSignal.timeout(1200) },
      );
    },
  );
}
