import { grants } from "./grants.mjs";
import { execFile } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { build } from "../dist/app.js";
import { MemoryRepository } from "../dist/memory-repository.js";
export async function start() {
  const host = randomUUID(),
    guest = randomUUID();
  const app = build(
    { host, localMcp: true, now: Date.now, uuid: randomUUID },
    new MemoryRepository(),
  );
  const secret = () => randomBytes(32).toString("base64url");
  const a = secret(),
    b = secret();
  const files = new Map(
    ["index.html", "client.js", "room.css", "addi.png"].map((f) => [
      "/" + f,
      readFileSync("dist/site/" + f),
    ]),
  );
  let origin, connector;
  const server = createServer(async (req, res) => {
    const reply = (status, data, type = "application/json") => {
      res.writeHead(status, {
        "Cache-Control": "no-store",
        "Content-Type": type === "image/png" ? type : type + "; charset=utf-8",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy":
          "default-src 'none'; img-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      });
      res.end(Buffer.isBuffer(data) ? data : JSON.stringify(data));
    };
    if ("http://" + req.headers.host !== origin) return reply(403, {});
    const path = req.url === "/" ? "/index.html" : req.url;
    if (req.method === "GET" && files.has(path))
      return reply(
        200,
        files.get(path),
        path.endsWith(".js")
          ? "text/javascript"
          : path.endsWith(".css")
            ? "text/css"
            : path.endsWith(".png")
              ? "image/png"
              : "text/html",
      );
    if (req.method === "GET" && path === "/config.json")
      return reply(200, { local: true, api: origin });
    if (
      req.method === "POST" &&
      path === "/read-selection" &&
      !req.headers.origin
    ) {
      try {
        const lines = await connector.read(
          req.headers["x-selection"],
          req.headers.authorization,
        );
        return lines ? reply(200, lines) : reply(403, {});
      } catch {
        return reply(503, {});
      }
    }
    const sub =
      req.headers.authorization === "Bearer " + a
        ? host
        : req.headers.authorization === "Bearer " + b
          ? guest
          : null;
    if (
      !sub ||
      path !== "/room" ||
      req.method !== "POST" ||
      req.headers.origin !== origin ||
      req.headers["content-type"] !== "application/json"
    )
      return reply(403, {});
    try {
      let raw = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 20000) return reply(413, {});
      }
      const { status, body } = await app.handle(sub, raw);
      if (status === 200) {
        try {
          connector.attach(sub, body);
        } catch {
          body.connectorUnavailable = true;
        }
      }
      reply(status, body);
    } catch {
      reply(500, {});
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = "http://127.0.0.1:" + server.address().port;
  connector = grants(app, origin);
  server.once("close", connector.cleanup);
  return { server, host: origin + "/#" + a, guest: origin + "/#" + b };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { host, guest, server } = await start();
  if (process.argv.includes("--open") && process.platform === "darwin") {
    execFile("/usr/bin/open", [host, guest], (e) => {
      if (e) console.error("Could not open the browser.");
    });
    console.log(
      "Local pilot • Two simulated identities. Keep this window open. Press Control-C to stop.",
    );
  } else
    console.log(
      "Local test links only. Keep both private. Use separate browser profiles.\nHost",
      host,
      "\nGuest",
      guest,
    );
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, () => server.close());
  setTimeout(() => server.close(), 7200000).unref();
}
