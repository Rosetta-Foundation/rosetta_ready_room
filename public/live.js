import { dialogue } from "./prompt.js";

const $ = (id) => document.getElementById(id);
const profile = (room) => room?.profiles?.find((p) => p.desktop && p.approved);
const human = (line) => line.role === "host" || line.role === "guest";
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The driver exists only in the paired host tab. Losing that tab requires
// a fresh agreement. Polling any other tab cannot pick up an abandoned turn.
export function liveController({ room, desktop, send, locked }) {
  let driver;
  const active = () => profile(room())?.live;
  const lastHuman = () => room().lines.findLastIndex(human) + 1;
  function updateAsk() {
    const live = active();
    const n = live && live.cursor !== undefined ? lastHuman() : 0;
    $("callLive").hidden = !(
      driver &&
      driver.session === live?.id &&
      live &&
      !live.rehearsal &&
      n > live.cursor &&
      room().lines[n - 1].role === "guest" &&
      n > Math.max(live.claim?.through ?? 0, driver.requested ?? 0)
    );
  }
  $("callLive").onclick = () => {
    if (!driver || !active() || $("callLive").hidden) return;
    driver.requested = lastHuman();
    updateAsk();
  };
  function render() {
    const p = profile(room()),
      live = p?.live,
      host = room()?.role === "host";
    const offered = !!live && live.cursor === undefined;
    const canStart = !!(host && desktop() && p && !p.selection && !live);
    $("live").hidden = !live && !canStart;
    $("goLive").hidden = !canStart;
    $("acceptLive").hidden = host || !offered;
    $("stopLive").hidden = !live;
    $("stopLive").textContent = offered
      ? host
        ? "Cancel"
        : "Decline"
      : "Disconnect";
    $("live").classList.toggle("connected", !!live && !offered);
    $("liveLabel").textContent = !live
      ? "Talk with Addi"
      : offered
        ? host
          ? "Waiting for guest approval"
          : "Go live with Addi?"
        : live.claim || live.responding
          ? "Addi is responding…"
          : "● Addi is live";
    $("liveDetails").textContent = !live
      ? "Both people choose when to start."
      : [
          live.automatic ? "Automatic replies" : "Host reviews replies",
          live.chronicle ? "Invitation attached" : "",
          live.rehearsal
            ? "Solo rehearsal · host plays both roles"
            : "Host brings Addi in",
        ]
          .filter(Boolean)
          .join(" · ");
    $("livePrivacy").hidden = !offered;
    if (
      driver &&
      (!p ||
        driver.profile !== p.id ||
        (driver.session && driver.session !== live?.id))
    )
      detach();
    updateAsk();
  }
  function tell(d, kind, extra = {}) {
    if (!d.popup.closed) d.popup.postMessage({ kind, ...extra }, d.pair.origin);
  }
  function detach() {
    const d = driver;
    if (!d) return;
    driver = undefined;
    clearInterval(d.timer);
    window.removeEventListener("message", d.receive);
    if (!d.popup.closed) d.popup.close();
  }
  async function command(op, session, extra = {}) {
    while (locked()) await pause(50);
    const p = profile(room());
    if (!p || session !== p.live?.id) return false;
    if (
      op !== "liveStop" &&
      op !== "liveAccept" &&
      (!driver || driver.session !== session || driver.popup.closed)
    )
      return false;
    return send(op, { profile: p.id, session, ...extra });
  }
  async function disconnect(reason) {
    const session = active()?.id;
    detach();
    if (
      session &&
      !(await command("liveStop", session)) &&
      active()?.id === session
    ) {
      $("notice").textContent =
        "Could not confirm disconnect. Check your connection and retry.";
      return;
    }
    if (reason) $("notice").textContent = reason;
  }
  $("stopLive").onclick = () => disconnect();
  $("acceptLive").onclick = () => {
    const live = active();
    if (live && live.cursor === undefined) command("liveAccept", live.id);
  };
  function start() {
    if (driver) {
      driver.popup.focus();
      return;
    }
    const p = profile(room()),
      pair = desktop();
    if (!pair || !p || p.live || room().role !== "host") return;
    const popup = window.open(
      pair.origin + "/live",
      "_blank",
      "popup,width=570,height=740",
    );
    if (!popup) {
      $("notice").textContent =
        "Allow the Mac window to start live conversation.";
      return;
    }
    const d = (driver = {
      popup,
      pair,
      profile: p.id,
      lastContact: Date.now(),
      lastPulse: Date.now(),
      phase: "opening",
    });
    function fail() {
      if (driver === d)
        disconnect(
          "Live connection stopped. Check the Mac and the room before starting again. No automatic retry.",
        );
    }
    d.receive = async (e) => {
      if (
        driver !== d ||
        e.origin !== pair.origin ||
        e.source !== popup ||
        e.data?.proof !== pair.proof
      )
        return;
      const {
        kind,
        automatic,
        chronicle,
        rehearsal,
        text,
        edited,
        reviewed,
        claim,
      } = e.data;
      d.lastContact = Date.now();
      if (kind === "liveEnd") return disconnect();
      if (kind === "liveError") return fail();
      if (kind === "liveHello" && d.phase === "opening") {
        d.phase = "settings";
        tell(d, "liveSetup", { owner: pair.owner });
      } else if (kind === "liveOffer" && d.phase === "settings") {
        d.phase = "offering";
        const ok = await send("liveOffer", {
          profile: p.id,
          automatic,
          chronicle,
          rehearsal,
        });
        if (!ok || !active() || profile(room()).id !== p.id) return fail();
        if (driver !== d) {
          await command("liveStop", active().id);
          return;
        }
        d.session = active().id;
        d.phase = "idle";
        tell(d, "livePending");
      } else if (kind === "liveReady" && d.phase === "checking") {
        const live = active();
        if (live?.id !== d.session || live.cursor === undefined || live.claim)
          return fail();
        d.phase = "claiming";
        const ok = await command("liveClaim", d.session, {
          seen: live.cursor,
          through: d.target,
          requested: d.target === d.requested,
        });
        if (driver !== d) return;
        const next = active(),
          batch = next?.claim;
        if (
          !ok ||
          next?.id !== d.session ||
          !batch ||
          popup.closed ||
          Date.now() >= next.until
        )
          return fail();
        d.phase = "answering";
        tell(d, "liveBatch", {
          claim: batch.id,
          lines: dialogue(room().lines, batch.from, batch.through).filter(
            (l) => l.speaker === "Host" || l.speaker === "Guest",
          ),
        });
      } else if (kind === "liveBusy" && d.phase === "checking") {
        d.phase = "idle";
      } else if (kind === "liveReply" && d.phase === "answering") {
        const live = active();
        if (
          !live?.claim ||
          live.id !== d.session ||
          live.claim.id !== claim ||
          typeof text !== "string" ||
          !text.trim() ||
          text.length > 2500 ||
          (!live.automatic && reviewed !== true)
        )
          return fail();
        d.phase = "publishing";
        const ok = await command("liveShare", d.session, {
          text,
          selection: claim,
          request: crypto.randomUUID(),
          edited,
          reviewed,
        });
        if (driver !== d) return;
        if (!ok) return fail();
        d.phase = "idle";
        tell(d, "livePosted");
      }
    };
    window.addEventListener("message", d.receive);
    d.timer = setInterval(async () => {
      if (driver !== d) return;
      const now = Date.now();
      if (
        popup.closed ||
        now - d.lastContact > 45000 ||
        (d.phase === "opening" && now - d.lastContact > 10000)
      )
        return fail();
      if (!d.session || locked()) return;
      const live = active();
      if (!live || live.id !== d.session || now >= live.until) return fail();
      if (now - d.lastPulse >= 20000) {
        d.lastPulse = now;
        if (!(await command("livePulse", d.session))) fail();
        return;
      }
      if (live.cursor === undefined || d.phase !== "idle") return;
      if (!d.started) {
        tell(d, "liveStarted");
        d.started = true;
      }
      const through = live.rehearsal
        ? lastHuman()
        : Math.max(
            d.requested ?? 0,
            room().lines.findLastIndex((l) => l.role === "host") + 1,
          );
      if (through <= live.cursor) return;
      if (d.target !== through) {
        d.target = through;
        d.first ??= now;
        d.due = Math.min(
          now + (through === d.requested ? 0 : 1500),
          d.first + 5000,
        );
      }
      if (now < d.due) return;
      d.first = undefined;
      d.phase = "checking";
      tell(d, "liveCheck");
    }, 500);
  }
  $("goLive").onclick = start;
  window.addEventListener("pagehide", detach);
  return { render, detach, disconnect };
}
