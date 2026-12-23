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
type Event = {
  body?: string;
  requestContext?: {
    authorizer?: { jwt?: { claims?: Record<string, string> } };
  };
};
export async function handler(event: Event) {
  const claims = event.requestContext?.authorizer?.jwt?.claims;
  if (
    !claims?.sub ||
    claims.token_use !== "access" ||
    claims.client_id !== process.env.CLIENT_ID
  )
    return { statusCode: 403, headers, body: "{}" };
  try {
    const result = await app.handle(claims.sub, event.body ?? "");
    return {
      statusCode: result.status,
      headers,
      body: JSON.stringify(result.body),
    };
  } catch {
    return { statusCode: 503, headers, body: '{"error":"Room unavailable"}' };
  }
}
