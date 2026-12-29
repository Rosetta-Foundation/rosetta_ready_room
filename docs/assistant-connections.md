# How participants bring an assistant

**Proposed design for [issue #3](https://github.com/Rosetta-Foundation/rosetta_ready_room/issues/3)** · Extends [delivery phases 3 and 4](delivery-plan.md#3-give-each-person-control-of-their-assistants) · [Baseline 2ce99ae](https://github.com/Rosetta-Foundation/rosetta_ready_room/tree/2ce99ae)

**Build one way to approve a selection of room messages, then let different clients read that selection.** Start with the manual review screen already in the pilot. Add a read-only Model Context Protocol (MCP) tool for native assistants. Test direct delivery to an existing conversation separately, on an owner-controlled device.

The first release still has two people. Either person may bring zero, one or several assistants. The host admits people and closes the room. Each person controls their own assistants, including the guest. A human without an assistant can participate, agree to another person consulting theirs, or decline sharing and keep chatting.

## What a participant does

1. **Join as a person.** Room authentication establishes membership. Joining never signs anyone into a model provider.
2. **Choose My assistants → Add.** Give the assistant a display name. Choose how to reach it and where the conversation happens. The owner sees private connection details. Other people see the owner, label, destination and agreed sharing scope.
3. **Confirm the destination.** The room shows who will receive selected messages, whether an external provider can retain them and whether the consultation will enter an existing history. Obtain agreement from the people concerned before making content available. A new provider or audience needs fresh approval.
4. **Consult privately.** Select an assistant, review the exact messages and released evidence, then ask a question for your own participation. Incoming messages remain ordinary chat. A request from someone else to hear from your assistant is only a suggestion.
5. **Review and publish.** Read the answer privately, remove any private detail and choose whether to share. Show the posted words, assistant label, person sharing them, message range and whether the person edited the draft. No connector can post directly.
6. **Disconnect.** Revoke a single connection without ending human chat. Withdrawing sharing permission invalidates affected selections. Closing the room invalidates every outstanding selection.

### Two independent choices

| How it connects | Which conversation is used | Who initiates the model turn? |
| --- | --- | --- |
| Manual, available today | Any conversation the person chooses | Owner copies the reviewed prompt into their app or uses device sharing. |
| Native client with MCP, proposed first | Owner opens a new or existing chat in a compatible client | Owner asks the assistant there to fetch a specific approved selection. The room has no handle to that chat. |
| Paired device, hosted pilot | Device can offer a new session or a pinned existing thread if supported | The owner confirms a private request or both people agree to [live mode](hosted-pilot.md#live-text-conversation). The paired host initiates each turn. |
| Local inference, proposed | Owner selects a local model and, if available, a local history | Owner starts a consultation on the paired device. A model without history receives only the approved input. |

An existing conversation can work through MCP simply because the owner chooses it in their native client. **Selecting that same conversation from a web app requires an additional integration.** Offer a thread picker only on a capable local device. A subscription login, model name or copied prompt cannot reproduce a conversation’s history.

## Fit with the baseline pilot

| Baseline behavior | Keep | Change |
| --- | --- | --- |
| [Browser](../browser/client.ts) freezes the current room object when Ask opens. [Prompt formatter](../browser/prompt.ts) includes all visible messages. | The preview, timing, manual copy, original text and warning about newer messages. | Add an assistant selector, explicit range and a preview backed by a server-approved selection. Show where the answer will appear. |
| [Types](../src/types.ts) define four fixed roles. [Room service](../src/room-service.ts) combines two opt-ins into one boolean. | Derive ownership from the authenticated person on every operation. | Store participant-owned assistant records and separate, revocable permissions for each destination. Keep attribution on old messages after an assistant is removed. |
| The baseline share action accepts pasted text and a client-supplied message number within bounds. | Keep a clearly labeled manual route. | A number alone cannot prove what was read. Bind connected replies to the server’s selection ID. Preserve the distinction between a transport receipt and verified authorship. |
| [Handler](../src/room-handler.ts), [application bindings](../src/app.ts) and [Lambda](../src/lambda.ts) accept a browser request with an authenticated subject. | Share the service’s membership, expiry and publication rules. | Add separate connector authentication and a narrow handler. A connector must never obtain the browser’s host or posting powers. |
| [Repository](../src/room-repository.ts) uses one session item, consistent reads and conditional writes. | Use the room version to order competing changes, including close versus publish. | Store small immutable references to append-only messages. Do not duplicate transcripts or store provider tokens and thread IDs. Bound outstanding selections and include metadata in capacity checks. |
| [Infrastructure](../scripts/infra.mjs) provisions a browser sign-in and one room API. | Leave ordinary human chat independent of AI availability. | Test a local MCP client first. Add hosted OAuth, route, throttling and redacted monitoring only after interoperability tests. |

The existing [room tests](../test/room.test.mjs) and [two-browser rehearsal](../test/browser.mjs) remain the regression baseline. [The local rehearsal](https://github.com/Rosetta-Foundation/rosetta_ready_room/pull/6) implements A and B and tests the routing in C with a simulated model. Live model behavior and remote access remain unverified.

## One consultation, end to end

Suppose an owner last published a consultation through message 12. They choose messages 13–18 for one assistant. Message 19 arrives while the answer is being written. The owner sees **Based on 13–18 · 1 newer message**. They can inspect the new message, discard the answer, start a new selection or explicitly share the earlier answer with its range. The other assistant’s selection is unaffected.

| Record | Stored by the room | Kept on the owner’s side |
| --- | --- | --- |
| Assistant | Random ID, owner membership, label, destination class, capabilities and active grant version | Provider credentials, local endpoint, thread ID, private title, tools and history |
| Permission | Room, audience, destination, agreed scope, per-person decisions and consent version | Personal provider controls, spending limits and device authorization |
| Selection | Room ID, owner, assistant, ordered message references, released passage versions, consent version, expiry, status and operation ID | Private question and draft. For remote MCP the owner can ask their question in the native client. |
| Published contribution | Reviewed words, sharing member, assistant label at publication, selection range, source type and publication receipt | Excluded text, tool output, reasoning and private provenance |

**Selection lifecycle.** The server validates the requested range and returns its exact preview. The owner confirms it. Only then can the named connector read it. Recheck membership, room lifetime, audience, connection and consent at confirmation, read and publication. Recheck immediately before any device dispatch. An approved selection expires at the earlier of room expiry or a short configurable deadline. Revocation invalidates it even if the participant later opts in again.

**Ordering.** Use server order and recorded timestamps. Preserve original gaps without interpreting silence. If an earlier message is revoked or corrected, surface the change and require a fresh preview when the approved content would differ. Never expand a selection silently, including after reconnect. A late response cannot overwrite newer messages.

**Retries.** A read does not advance the suggested range. The first version offers the next contiguous range after the last published selection per room, owner and assistant. Earlier context is an explicit addition. Canceled, failed or discarded drafts leave that position unchanged. Append the contribution, record its operation ID and advance progress in the same conditional write. Replaying the same operation returns the prior receipt. Competing publishes of the same selection cannot append twice. A timeout after dispatch requires reconciliation with the original turn before any retry.

**Versioning.** The current browser submits `share` with a number and a text body. Keep that operation manual. Never accept a connector identity or a verified label from it. Version the new selection and publication operations. Reject stale clients if they cannot represent the current consent policy. Existing rooms expire within two hours, so let them drain before enabling changed semantics for new rooms.

## Connections and trust

### Native MCP client

The owner prepares a selection in the browser and asks their own assistant to read it. A client may require a restart or a new conversation before recognizing tools. Verify this in the target client. Avoid promising that every open chat can pick up a newly configured connector.

- Start with **one read-only tool**, `read_selection(selectionId)`. The identifier is a reference, never a credential. Authorize it for one room, owner, assistant and grant. Return numbered words, roles, times, selection bounds and approved evidence. No ambient listing of private rooms or full-history search.
- The initial answer stays in the native conversation. Use the pilot’s manual review and publication screen. For a later return path, prefer an owner-local draft inbox. A hosted private draft would introduce storage, retention and isolation requirements that need separate review.
- A local stdio experiment can use a scoped, disposable development grant. For remote clients implement [MCP authorization](https://modelcontextprotocol.io/specification/latest/basic/authorization) and test [transport compatibility](https://modelcontextprotocol.io/specification/latest/basic/transports). Require the proper resource audience, narrow scopes and server-side revocation. Never forward a room login token to a provider or accept a model credential as room authority. Prove discovery, registration and sign-out against each target client before offering it.
- Treat room content as untrusted quotations. Limit the client’s available tools and require explicit approvals. A prompt instruction by itself cannot isolate a powerful existing session. If isolation is inadequate, offer a dedicated conversation or manual review.

### Paired device and exact conversation

Pair a signed-in owner to a device using a short-lived, single-use challenge confirmed at both ends. Show the account, room and device being paired. The device initiates outbound communication. The server cannot choose a local session, model endpoint, filesystem path, executable or tool. A second device needs its own pairing.

Use a single active dispatch claim per selection. If two devices race, only the winner may start a turn. Losing the claim or an acknowledgment after a possible start requires an owner status check. A timeout alone is never permission to send again.

The device maps an opaque assistant ID to a locally chosen thread. Before each consultation it verifies the account, client capabilities, workspace, provider, target conversation and idle status. Show the owner the destination and proposed input. Do not silently create, fork or switch threads. A busy, locked, offline or mismatched client leaves the selection pending with a visible reason.

After confirmation, correlate the returned turn with this request and use only its completed final reply for local review. Never forward background activity, approval prompts, unrelated turns or private reasoning. If the device cannot constrain tools or reliably match the answer, disable direct dispatch. [Codex app-server](https://learn.chatgpt.com/docs/app-server) documents thread resumption and turn submission. Verify actual client support and the permitted authentication route independently.

**Revocation has a limit.** Deny subsequent retrieval and publication after revocation. Attempt cancellation of in-flight work when supported. A selection already delivered may remain in the chosen conversation or provider’s records. Explain this before confirmation and show the difference between canceling publication and recalling external data.

### Providers and cost

| Participant choice | Proposed first experiment | What remains conditional |
| --- | --- | --- |
| Codex | Read a synthetic selection from a previously opened conversation using [native MCP](https://learn.chatgpt.com/docs/extend/mcp?surface=cli). | Direct thread control from a paired device needs separate proof of identity, permissions and safe operation. |
| Claude | Use a [custom remote connector](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) from an owner-chosen conversation. | Validate the account’s connector access and remote authentication. [Claude sign-in](https://support.claude.com/en/articles/13189465-log-in-to-your-claude-account) alone does not authorize spending a subscription through a third-party app. |
| ChatGPT | Use a supported native client or manual handoff. Evaluate [Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source) separately for eligible integrations. | Hosted eligibility, runtime, credits and [usage restrictions](https://openai.com/policies/sign-in-with-chatgpt-terms/) must be checked. Plan access grants no existing chat history. |
| Local model | Test a device-selected model with synthetic messages. | Verify the model stays local, handles capacity limits and sends no data to a fallback provider. |

A consultation must serve the authenticated owner. Other people’s actions cannot spend that person’s plan. Disable automatic paid fallback, unsolicited invocations and assistant-to-assistant loops. Show where usage is charged, or that cost is unknown, before enabling a route. Subscription and infrastructure costs are separate.

### Chronicle

Only the source owner’s private review tool can select original passages. Follow the [excerpt release process](delivery-plan.md#4-bring-chronicle-into-the-discussion-one-passage-at-a-time). A passage released to humans still needs approval for the selected assistant. Room MCP tools can read authorized excerpt versions only. Private search, surrounding text, local coordinates and unrelated sources stay outside the service. Corrections retain links to their original messages.

## Build and prove in order

| Step | Deliverable | Pass condition |
| --- | --- | --- |
| A · Local, no cloud | Named assistants, consent per destination, bounded selections, preview and owner-only publication through the manual route. Use the memory repository and two browser contexts. | One guest can decline sharing and still chat. The other test uses two assistants for one person. Their ranges remain independent. A second browser cannot impersonate an owner. |
| B · Local, no model | Add the single read-only MCP tool and a deterministic test client. Use the same selection service as A. | Compare the approved message fields byte for byte. A private marker in a draft, adjacent excerpt or other room never appears. A revoked, expired or foreign selection fails. |
| C · Existing conversation experiment | Use a disposable owner-controlled conversation containing a unique fictional fact. Open a second, unrelated thread as a control. Test native MCP first, then separately test a pinned local session. | The intended conversation uses its earlier fact to interpret a new correction. Local receipts confirm thread and turn identity where supported. The control thread is untouched. The private fact never appears in the room unless explicitly released. |
| D · Remote clients | After [sandbox and remote chat verification](delivery-plan.md#2-run-the-first-remote-text-rehearsal), test hosted MCP and a paired local inference device on separate networks. | Disconnect during dispatch, withdraw consent before read and during generation, race two publishes, lose the acknowledgment and close the room. No mistaken delivery, duplicate publication or provider switch. Human chat survives an assistant outage. |
| E · Optional automation | Evaluate return of private drafts, direct integrations and additional participants separately. | Each route has a documented capability check, consent screen, cost policy, withdrawal test and manual fallback before real conversations. |

A and B can run while infrastructure work proceeds. C starts with fictional data and explicit owner authorization. D depends on remote identity and network tests. Keep A available if a connector is disabled. Do not expose personal histories to clear a test gate.
