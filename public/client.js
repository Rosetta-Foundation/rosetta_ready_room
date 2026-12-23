import { signIn, finish, signOut } from "./auth.js";
import { names, packet } from "./prompt.js";
import { render } from "./format.js";
const $ = (id) => document.getElementById(id);
const visible = (id, show) => ($(id).hidden = !show);
const node = (tag, text) => {
  const n = document.createElement(tag);
  n.textContent = text;
  return n;
};
let config,
  token,
  current,
  locked = false,
  polling = false,
  stopped = false,
  selection,
  retry;
const dialog = $("handoff");
function clearSelection() {
  selection = null;
  for (const id of ["packet", "answer", "question"]) $(id).value = "";
  $("copied").textContent = $("change").textContent = "";
}
function stop(message) {
  stopped = true;
  current = retry = null;
  if (dialog.open) dialog.close();
  clearSelection();
  $("thread").replaceChildren();
  $("text").value = "";
  $("guest").value = "";
  $("subject").textContent = $("notice").textContent = "";
  $("count").textContent = $("expiry").textContent = "";
  if (config && !config.local) {
    sessionStorage.removeItem("access");
    visible("login", true);
  }
  for (const id of [
    "chat",
    "join",
    "setup",
    "subject",
    "consent",
    "close",
    "leave",
  ])
    visible(id, false);
  visible("entry", true);
  $("identity").textContent = "Private session";
  $("title").textContent = message;
  $("intro").textContent =
    "This tab no longer has access. Sign in again to check for another invitation.";
  $("people").textContent = "Session ended";
}
function lineView(line, number) {
  const row = node("article", ""),
    body = node("div", "");
  row.className = line.role;
  row.append(
    node("b", line.role.endsWith("assistant") ? "✳" : names[line.role][0]),
    body,
  );
  const time = node("time", new Date(line.at).toLocaleTimeString());
  time.prepend("#" + number + " · ");
  time.dateTime = new Date(line.at).toISOString();
  time.title =
    time.dateTime +
    " · " +
    Math.round(line.sinceStartMs / 1000) +
    "s since first post" +
    (line.gapMs === null
      ? ""
      : " · " + Math.round(line.gapMs / 1000) + "s since prior post");
  body.append(node("strong", names[line.role]), time);
  if (line.through)
    body.append(node("p", "Reviewed through message " + line.through));
  body.append(render(line.text));
  return row;
}
function display(room) {
  if (stopped) return;
  if (room.status === "closed" || (current?.id && room.id !== current.id))
    return stop("Room closed");
  if (room.id && current?.version === room.version) return;
  const old = current;
  current = room;
  const active = room.status === "active",
    host = room.role === "host";
  visible("chat", active);
  visible("entry", !active);
  visible("close", host);
  visible("leave", active && !host);
  visible("setup", room.status === "setup");
  visible("subject", room.status === "waiting");
  visible("join", room.status === "consent");
  visible("consent", room.status === "consent" && room.assistants);
  $("identity").textContent = room.role
    ? "You are the " + room.role
    : "Invitation only";
  if (!active) {
    const messages = {
      setup: [
        "Open a private conversation",
        "Confirm the guest’s account ID with them directly. Both participants can close the room and clear the conversation at any time.",
      ],
      waiting: [
        "Waiting for an invitation",
        "Give this account ID to the host through a trusted channel. Keep this tab open.",
      ],
      invited: [
        "Waiting for your guest",
        "The room opens when your guest agrees to join.",
      ],
      consent: [
        "Join this conversation?",
        "You and the host can read the messages. Either person can end the session. Access expires two hours after opening. Copies may persist with participants and in expired storage until removal.",
      ],
    };
    [$("title").textContent, $("intro").textContent] = messages[room.status];
    $("subject").textContent = room.status === "waiting" ? room.subject : "";
    return;
  }
  $("people").textContent =
    "Host and guest admitted. " +
    (room.assistants
      ? "Assistant sharing enabled by both."
      : "Human chat only.");
  $("expiry").textContent =
    "Ends " +
    new Date(room.expires * 1000).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  $("ask").textContent = host ? "Ask Addi ↗" : "Ask my assistant ↗";
  $("ask").disabled = !room.assistants || !room.lines.length;
  $("count").textContent = !room.assistants
    ? "Human chat only"
    : room.lines.length
      ? room.lines.length +
        " message" +
        (room.lines.length === 1 ? "" : "s") +
        " · Review first"
      : "Send a message to start.";
  const thread = $("thread");
  const follow =
    thread.scrollHeight - thread.clientHeight - thread.scrollTop < 80;
  for (const line of room.lines.slice(old?.lines?.length ?? 0))
    thread.append(lineView(line, thread.childElementCount + 1));
  if (follow) thread.scrollTop = thread.scrollHeight;
  if (selection && selection.version !== room.version)
    $("change").textContent =
      "New messages arrived after this selection. Review them in the room before posting.";
}
async function send(op, extra = {}) {
  const reading = op === "view";
  if (stopped || locked || (reading && polling)) return false;
  const before = current;
  if (reading) polling = true;
  else {
    locked = true;
    for (const id of ["publish", "send", "join", "close", "leave"])
      $(id).disabled = true;
  }
  try {
    const res = await fetch(config.api + "/room", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        op,
        id: current?.id,
        version: current?.version,
        ...extra,
      }),
    });
    if (stopped || (reading && (before !== current || locked))) return false;
    if (res.status === 401 || res.status === 403) {
      stop("Access ended");
      return false;
    }
    const payload = await res.json();
    if (stopped || (reading && (before !== current || locked))) return false;
    if (!res.ok) throw Error(payload.error || "Room unavailable");
    if (op !== "view" || $("notice").dataset.reconnect)
      $("notice").textContent = "";
    delete $("notice").dataset.reconnect;
    display(payload);
    return true;
  } catch (e) {
    if (op === "view") $("notice").dataset.reconnect = "1";
    const message =
      op === "view"
        ? "Connection lost. Reconnecting…"
        : e.message + " Check the room before retrying.";
    $(dialog.open ? "copied" : "notice").textContent = message;
    return false;
  } finally {
    if (reading) polling = false;
    else {
      locked = false;
      for (const id of ["publish", "send", "join", "close", "leave"])
        $(id).disabled = false;
    }
  }
}
async function post(op, id) {
  if (locked) return;
  const text = $(id).value;
  if (!text.trim()) return;
  const through = op === "share" ? selection.lines.length : undefined;
  if (
    !retry ||
    retry.text !== text ||
    retry.op !== op ||
    retry.through !== through
  )
    retry = { request: crypto.randomUUID(), op, text, through };
  if (await send(op, retry)) {
    retry = null;
    if ($(id).value === text) $(id).value = "";
    if (op === "share") dialog.close();
    else {
      $("text").focus();
      $("thread").scrollTop = $("thread").scrollHeight;
    }
  }
}
$("composer").onsubmit = (e) => {
  e.preventDefault();
  post("post", "text");
};
$("text").onkeydown = (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
    e.preventDefault();
    if (!e.repeat) $("composer").requestSubmit();
  }
};
$("setup").onsubmit = (e) => {
  e.preventDefault();
  send("open", {
    guest: $("guest").value.trim(),
    assistants: $("offer").checked,
  });
};
$("join").onclick = () => send("join", { assistants: $("accept").checked });
for (const op of ["close", "leave"])
  $(op).onclick = () => {
    if (confirm("End the session for both people and clear the room?"))
      send(op);
  };
$("ask").onclick = () => {
  selection = current;
  $("assistant").textContent =
    current.role === "host" ? "Ask Addi" : "Ask my assistant";
  $("question").value =
    "What is the most important question I should consider here?";
  $("question").oninput();
  visible("share", !!navigator.share);
  dialog.showModal();
};
$("question").oninput = () =>
  ($("packet").value = packet(selection, $("question").value));
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("packet").value);
    $("copied").textContent =
      "Copied. Paste into your own assistant, then review its answer here.";
  } catch {
    $("packet").select();
    $("copied").textContent = "Copy the selected text to your own assistant.";
  }
};
$("share").onclick = async () => {
  try {
    await navigator.share({ text: $("packet").value });
  } catch (e) {
    if (e.name !== "AbortError")
      $("copied").textContent = "Use Copy prompt instead.";
  }
};
$("cancel").onclick = () => dialog.close();
dialog.onclose = clearSelection;
$("publish").onclick = () => post("share", "answer");
$("login").onclick = () => signIn(config);
$("logout").onclick = () => {
  sessionStorage.removeItem("access");
  stop("Signed out");
  signOut(config);
};
async function boot() {
  config = await (await fetch("/config.json", { cache: "no-store" })).json();
  if (config.local && location.hostname === "127.0.0.1") {
    $("mode").textContent = "Local test only";
    token = location.hash.slice(1) || sessionStorage.access;
    history.replaceState(null, "", "/");
  } else {
    token = (await finish(config)) || sessionStorage.access;
    if (!token) {
      $("title").textContent = "Sign in to join";
      visible("login", true);
      return;
    }
    visible("logout", true);
  }
  sessionStorage.access = token;
  await send("view");
  const poll = async () => {
    if (stopped) return;
    await send("view");
    setTimeout(poll, document.hidden ? 10000 : 2000);
  };
  setTimeout(poll, 1800);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) send("view");
  });
  setInterval(() => {
    if (current?.expires && Date.now() >= current.expires * 1000)
      stop("Session expired");
  }, 1000);
}
boot().catch(() => {
  sessionStorage.removeItem("access");
  stop("Unable to sign in");
  if (config && !config.local) visible("login", true);
});
