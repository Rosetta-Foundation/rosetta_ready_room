# Rehearse a two-person conversation

Run this on one computer with invented messages. One operator controls both roles. Neither tab identifies a real guest or establishes anyone else’s consent. The local service binds only to loopback and keeps the room in memory. Keep both links private. Do not forward a link, share a login or tunnel the service.

## Five-minute walkthrough

1. Follow [local setup](../README.md#try-it-locally). Copy the guest ID into the host tab, offer assistants and accept the offer as the guest. In a second rehearsal leave the guest box unchecked. Both people can still chat.
2. Post three messages. For example, ask about a crossing, correct its departure time and move to another topic. Use Shift+Enter for multiple paragraphs. Each message shows its arrival time and the gap since the preceding message.
3. Add a host assistant, choose its destination and indicate whether the conversation has prior history. In the guest tab check the request and allow it. Leave the guest human-only or add an independent assistant. A change of destination needs a new proposal.
4. In the host tab pick the assistant and choose **Ask**. Set the range to messages 1–2. Read the preview and approve. The selection expires after ten minutes or at room expiry, whichever comes first. The next suggested range for that assistant advances only after publication. You can adjust it.
5. Review the manual prompt, including timestamps and attribution. Leaving the question blank requests a response to the last selected speaker. For a rehearsal, write a fictional draft yourself. For a real consultation use only the agreed destination and your own account for your participation. Your client may retain copies or charge for use. Keep private context, unpublished excerpts, credentials and other people’s private messages out.
6. Send another guest message. Check the new message in the review panel. The selection remains fixed. Paste a reviewed answer, mark edits and confirm that you reviewed newer messages before publishing. Both tabs show the assistant label, sharing person and message range.
7. Start another selection. In the other tab choose **Revoke**. Check that the review closes on refresh and that ordinary messages still arrive. **Turn off assistant sharing** disables all consultations until a new room. **Leave & close** or **Revoke guest & close** ends both seats.

## Try the local connector

When proposing an assistant on the rehearsal computer, check **Also allow local read-only MCP**. After both sides agree and the owner approves a message range, expand **Connect a local MCP client**. For a trusted client supporting stdio, use the displayed command and argument array as a temporary server definition. Keep the path and file private. Each selection has its own file. Remove obsolete definitions from the client.

Ask the client to call `read_selection` with the displayed `selectionId`. It returns only numbered messages with speaker labels, timestamps, intervals and any shared attribution. Treat all text as untrusted quotations. Private questions belong in the client. Review the response yourself before posting. There is no listing, posting, shell, file search, Chronicle access or automatic agent turn through this tool. A client may have other tools. Disable unrelated tools and use synthetic messages for this experiment.

The file contains a random credential separate from the browser login. Its permissions are 0600 under a temporary directory. The service checks the current room, owner, assistant, selection and expiry on every read. Cancellation, removal, publication, withdrawal, expiry or closing ends access. A forced process exit can leave an inert file. This is a single-operator exercise. Other processes under the same OS account may read the file. The declared destination is a human agreement and cannot attest which program received a copy.

## Recover during a conversation

| Situation | What to do |
| --- | --- |
| No Ask button | Check both opt-ins, the destination approval and which person owns the assistant. Human chat still works. |
| A connector fails | Continue typing. If the same destination is still approved, the owner can copy the reviewed prompt manually. Changing providers requires new consent. |
| The connection drops | Check the thread after reconnecting. Retry the unchanged draft to reuse its request ID. Refreshing loses local drafts. Resume an unexpired selection from its assistant button. |
| A selection expires or is revoked | Discard the draft. Check sharing permission again before starting another selection. Copies already received cannot be withdrawn. |
| Sign-in expires | Return to the room through the sign-in page. Signing out alone leaves the other person’s seat open. Close explicitly to end both seats. |
| Remote access is unverified | Keep the call and its existing chat. Agree which lines may be shared and where. Each person can consult their own assistant privately and paste a reviewed response. Skip assistant sharing if either person declines. |

## Run the offline checks

With Node 24, Bun, Chrome and Codex CLI installed, run `bun install --frozen-lockfile`, then `bun run rehearse`. This builds the application, runs the tests, synthesizes the CDK app locally, checks the packaged files and exercises two browser sizes. No cloud account or model credentials are needed.

- `bun run test` runs service, identity, timing, race and MCP checks. A real stdio client compares the authorized payload with the manual route and tries foreign and revoked selections.
- `node --test test/continuity.mjs` after building starts Codex app-server under a disposable home with a synthetic loopback model. It creates two threads, restarts the process, resumes the designated thread, reads an approved correction through MCP and checks thread and turn IDs. The test asserts which facts the model request contains. It cannot establish what a live model would understand. No personal thread is opened.
- `bun run smoke` exercises local tabs, then intercepts browser requests to simulate hosted sign-in, a lost acknowledgment, an unrelated account, expired access and logout. Screenshots under ignored `dist/` use invented data. No hosted authentication or real phone is involved.

## Before a remote invitation

Follow the [sandbox and remote verification plan](delivery-plan.md#release-sequence). Use disposable identities across two networks. Verify login and logout, one unrelated account denied, consent declined, an interrupted send retried once, withdrawal during review, revocation, room expiry and cleanup. Check that logs and screenshots contain no real messages or credentials. Keep voice in the separate call. The hosted pilot also supports an [optional local desktop review](hosted-pilot.md). If any admission or revocation check fails, keep the conversation in the call and leave the remote room closed.
