import { gateway } from "./notifications.js";
import { randomUUID } from "node:crypto";
import { build } from "./app.js";
const app = build(
  {
    pool: process.env.POOL,
    host: process.env.HOST_SUB ?? "",
    now: Date.now,
    uuid: randomUUID,
  },
  process.env.TABLE ?? "",
);
const headers = {
  "content-type": "application/json",
  "cache-control": "no-store",
};
const feed = process.env.PUSH_URL
  ? gateway(process.env.TABLE!, process.env.PUSH_URL)
  : undefined;
type Event = {
  headers?: Record<string, string>;
  queryStringParameters?: { ticket?: string };
  body?: string;
  requestContext?: {
    routeKey?: string;
    connectionId?: string;
    apiId?: string;
    authorizer?: { jwt?: { claims?: Record<string, string> } };
  };
};
export async function handler(event: Event) {
  const ctx = event.requestContext;
  if (ctx?.routeKey === "$connect") {
    try {
      const origin = event.headers?.origin ?? event.headers?.Origin;
      const allowed =
        feed &&
        process.env.SOCKET_ID &&
        ctx.apiId === process.env.SOCKET_ID &&
        origin === process.env.SITE &&
        ctx.connectionId &&
        (await feed.connect(
          event.queryStringParameters?.ticket,
          ctx.connectionId,
        ));
      return { statusCode: allowed ? 200 : 403, headers, body: "" };
    } catch {
      return { statusCode: 503, headers, body: "" };
    }
  }
  const claims = event.requestContext?.authorizer?.jwt?.claims;
  if (
    !claims?.sub ||
    claims.token_use !== "access" ||
    claims.client_id !== process.env.CLIENT_ID
  )
    return { statusCode: 403, headers, body: "{}" };
  try {
    let input;
    try {
      input = JSON.parse(event.body ?? "");
    } catch {}
    const result =
      feed && input?.op === "listen"
        ? await feed.issue(
            await app.handle(claims.sub, '{"op":"view"}'),
            input.id,
            Number(claims.exp),
          )
        : await app.handle(claims.sub, event.body ?? "");
    if (
      feed &&
      result.status === 200 &&
      typeof input?.id === "string" &&
      !["view", "listen"].includes(input.op) &&
      (result.body.id === input.id || result.body.status === "closed")
    ) {
      // A notification failure must never turn a successful post into a retry.
      await feed.changed(input.id).catch(() => {});
    }
    return {
      statusCode: result.status,
      headers,
      body: JSON.stringify(result.body),
    };
  } catch {
    return { statusCode: 503, headers, body: '{"error":"Room unavailable"}' };
  }
}
