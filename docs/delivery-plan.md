# From local rehearsal to a shared Ready Room

**Proposal for [issue #1](https://github.com/Rosetta-Foundation/rosetta_ready_room/issues/1)** · [Pilot baseline](https://github.com/Rosetta-Foundation/rosetta_ready_room/tree/07b2c4687bf141e919323fafa2c7d33da421408f) · [Local setup](../README.md#try-it-locally)

**First release goal.** Two people on different networks can have a private text conversation. Either can participate without an AI subscription. If both agree, either can consult their own assistant and decide which reply to bring back. Closing the room ends access for both.

**What success looks like.** A guest challenges an assistant’s reading of an excerpt. The host shares the original words. Two turns later the assistant can point to the correction, explain what changed and say what remains disputed. Neither participant has to retype the conversation or grant access to a private workspace.

## Starting point

| Area | Demonstrated locally | Still to prove |
| --- | --- | --- |
| Conversation | Two isolated browser contexts, desktop and phone layouts, Markdown, separate drafts, arrival times, ordered sends and retries | Remote identity, delivery under poor network conditions and recovery after a real outage |
| Admission | Simulated subjects, host admission, guest agreement, close and expiry | Email delivery, device sign-in, revocation during an operation and safe re-entry |
| Assistants | [Local rehearsal](local-rehearsal.md) with named assistants, mutual consent, approved ranges, manual publication, local read-only MCP and synthetic Codex continuity | Remote connections, live model behavior and verified provenance |
| Infrastructure | CDK synthesis, template assertions and [sandbox deployment checks](releases/2026-12-23.md) | Signed-in authorization, costs, monitoring and teardown |
| Chronicle | No connection in the public application | Exact, approved excerpts and correction history without access to the private vault |

The current pilot has **one room per stack, two people, two hours, 500 messages and a 240,000-byte state limit**. The first limit reached applies. Keep those boundaries for the first remote trial. The local launcher creates bearer links for a loopback simulation. Never forward those links or expose the local server.

## Release sequence

### 1. Establish a disposable sandbox

**Platform maintainer + repository maintainer.** Coordinate with the existing account bootstrap work. Record the approved account, region, CDK bootstrap roles and protected GitHub environment privately. Reuse that foundation. Do not create a second trust provider or modify unrelated accounts.

- Run the [verification commands](../README.md#verification) from a clean checkout in pull requests. Include secret scanning, dependency review and DCO checks. Run untrusted contributions without deployment credentials. Keep the public repository free of chat logs, real participant data, private configuration, deployment outputs and generated bundles.
- Require review for changes to deployment workflows and roles. Use short-lived [GitHub Actions OIDC credentials](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws). Match the exact audience and [immutable repository subject](https://docs.github.com/en/actions/reference/security/oidc) for the chosen environment. Restrict that environment to the protected release branch. Confirm the caller account and region before any write.
- Set a sandbox spending alert and agree on a stop threshold. Review the CDK diff and resource removal policies. Deploy the reviewed commit with the host disabled. Provision disposable identities, verify the host subject through Cognito and enable only that subject. Use the generated site address.
- Verify that only the static shell is public. Inspect the built client, logs, error messages and telemetry for test markers placed in messages, tokens and account identifiers. Retain sanitized metrics and test outcomes only.

**Pass when** an anonymous visitor cannot read a transcript, two authorized test accounts can sign in using separate devices, a third account cannot enter, and an untrusted workflow cannot assume the deployment role. Record the tested revision and teardown procedure. No personal conversations yet.

### 2. Run the first remote text rehearsal

**Application maintainer + two testers.** Start on a laptop and a phone over independent networks. Use fictional messages. Verify the [authorization code flow with PKCE](https://docs.aws.amazon.com/cognito/latest/developerguide/using-pkce-in-authorization-code.html), email delivery, sign-out and token expiry. Confirm who is present and how long the room lasts before joining.

| Rehearsal | Required result |
| --- | --- |
| Forward the site link to the third account, then send a message that claims to be the host | The third account receives no room data. Text cannot change identity or confer host controls. |
| Decline assistant sharing and continue talking | Human chat still works. The application offers no assistant export or reply publication. No model traffic occurs. |
| Send concurrently, disconnect after submitting and retry the same request | Both messages appear once in the same order on both devices. A conflict is visible. Neither tab loses an unrelated draft. |
| Leave a conversation idle for 30 minutes | The interval and original order survive. The UI and any assistant prompt avoid inferring intent from the gap. |
| Close while the other device polls, sends or reviews a draft | Reject further reads and writes. Clear the connected client on its next successful status check. Clear stale views on reconnect. Reject old room IDs and stale retries after reopening. |
| Reach expiry or the capacity limit | Expiry denies access even before [DynamoDB cleanup](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TTL.html). A full room reports the limit and still permits closure. |

Measure delivery delay, duplicate and failed sends, request volume, storage size and actual cost for a two-hour session. A proposed target is 95% of foreground posts visible within five seconds on the test networks, with zero lost or duplicate acknowledged messages. Record failures and repeat the affected cases after fixes.

**First guest gate.** Require all isolation and closure cases to pass. Explain manual sharing, retention and external copies in plain language. Confirm the guest understands the terms and wants to join. A fresh invitation is a separate human decision.

### 3. Give each person control of their assistants

See the [assistant connection plan](assistant-connections.md) for the current code map, private selection flow, MCP tools and the tests for an existing conversation. Local selection and read-only connector tests can proceed alongside sandbox work.

**Client + service maintainers.** Preserve the manual route while building automated delivery. A participant may own zero, one or several assistant seats. The UI shows each assistant’s name, owner, connection status and how its reply was supplied. A person can suggest a question to another owner. Only the owner can initiate their own consultation. No assistant can summon another assistant.

1. Introduce room memberships and assistant identifiers with server-side ownership checks. Default to human-only. Disclose the selected provider, data destination and potential retention. Require agreement from everyone whose messages are included. Let people withdraw consent during the conversation.
2. Offer the new messages since this assistant’s last completed exchange, with an explicit option to include earlier context. Preview the exact text, speaker labels, timestamps, source references and question. Exclude unsent drafts, personal IDs, tokens and private notes. Freeze message range, room revision and consent revision at review time.
3. Give the request an idempotency key. Recheck membership and consent before dispatch and before publication. Show queued, awaiting review, canceled, failed or published status. A later message must never silently change a frozen request. Mark a late answer with its original range and prompt the owner to review it against intervening turns.
4. Keep unpublished replies on the owner’s device where possible. The owner reviews and explicitly publishes. Distinguish participant-supplied text from connector-delivered responses. A manual label cannot establish model authorship. Do not claim that a local or hosted connector shares a private assistant’s memory.

| Route | First implementation | Condition for enabling |
| --- | --- | --- |
| Human only | Existing chat | Always available during an active session |
| Manual sharing | Review, copy or device share, paste and publish | Both people agree. Explain that external copies cannot be recalled. |
| Native MCP | The owner asks their assistant to read an approved selection in the conversation they choose. | Verify room-scoped access and consent. Keep publication in the owner’s review screen. |
| Paired conversation | An owner-controlled device maps the assistant to a specific thread locally. | Prove the client supports safe resumption and explicit authorization. |
| Local inference | Owner-run companion with an outbound, room-scoped connection. Select a local model on that device. | Prove a guest cannot supply an endpoint, trigger another device or access its files. No exposed inference port. |
| Hosted assistant | Separate connector for each provider and each owner | Verify provider support, permissions and costs first. Never pool subscriptions or relay session credentials. |
| Metered service | Deferred | Separate approval, budget enforcement and a visible usage limit. Never select it as automatic fallback. |

For ChatGPT, check [plan usage terms §3.1](https://openai.com/policies/sign-in-with-chatgpt-terms/) and the [hosted application route](https://developers.openai.com/siwc/token-sharing-open-source). A host click cannot turn someone else’s request into an eligible use of the host’s subscription. Evaluate other providers independently.

**Pass when** a guest with no assistant, a participant with a local model and a participant choosing between two assistants can each complete the appropriate flow. Test with synthetic text. Cancel while queued, withdraw consent during inference and replay a duplicate completion. No queued work may start after withdrawal. No canceled or duplicate reply may publish. Already transmitted material may remain with the recipient.

### 4. Bring Chronicle into the discussion one passage at a time

**Chronicle maintainer + source owner.** Build the private review tool separately from the room service. This can proceed in parallel with the local connector after the remote text trial. The room may request clarification in ordinary language. Only the source owner chooses what to look up.

- Reopen the original privately. Show the owner the exact selection, surrounding context and later corrections. Keep source coordinates, local paths, vault identifiers and the audit of approvals private.
- Preview the public excerpt, speaker, source label, date if established, and page or turn. Preserve undated evidence as undated. Approve the exact selection for the current participants. Use a room-local reference for citations. Require a separate decision before including an excerpt in an assistant prompt.
- Link objections to the statement they challenge. Add corrections without rewriting the original or declaring agreement on another person’s behalf. If a passage is withheld, report that the shared evidence is insufficient.
- Keep room storage temporary. Any later archive needs a separate retention decision and participant consent. A new participant does not automatically receive earlier messages or released excerpts.

**Pass when** a synthetic private sentence next to an approved excerpt is absent from the guest view, model input, public logs and exports. Repeat with a correction two turns later. The answer must cite the released words and identify both the revision and any unresolved disagreement. A room message cannot initiate a private search.

### 5. Expand to groups, then voice

**Application maintainers.** Replace the single-session record with room-scoped memberships, an ordered event log and per-assistant progress before offering concurrent rooms. Test two rooms in parallel with overlapping membership. Add one guest at a time. Newcomers start at admission unless prior participants approve broader access. Allow removal of one seat without closing the others. Check access again on every poll, write and reply.

**Voice follows reliable text.** Start with push-to-talk from each authenticated device. Obtain separate permission for transcription and recording. Keep recording off by default. Let speakers correct provisional text before publishing it as an attributed message. Preserve the original speaking time, confirmation time and any correction separately. Include a keyboard-only path, mute and immediate stop. Verify overlapping speech, interruptions, reconnects and permission withdrawal before considering a meeting integration.

## Stop and recovery

| If this happens | Response |
| --- | --- |
| Wrong account, unexpected role or unsafe infrastructure diff | Stop before deployment. Review the target and change set with the platform maintainer. |
| Wrong-room content, a private marker, or a permission failure | End the trial, disable access and pending deliveries, and assess exposure privately. Resume only after the failure has a regression test and the isolation checks pass. |
| Assistant outage, denied authorization or exhausted allowance | Keep human chat available. Offer an explicit manual option only if consent still permits it. Never retry through another account. |
| Unacceptable cost or a broken release | Stop new sessions, close active trials, disable the deployment path and restore the last verified revision. For a disposable stack, inventory retained buckets, users, logs and bootstrap resources before cleanup. Verify removal separately. |

## Next engineering work

Open the first implementation change for clean-checkout CI and protected sandbox deployment after the platform handoff. Follow it with a disposable remote trial and a short, sanitized results report. Record the revision, device classes, test outcomes, observed latency, estimated cost, cleanup result and remaining blockers. Keep the public report free of identities, account details and conversation text.

The first live human conversation can proceed once the text gate passes. Automated assistance, Chronicle release, group rooms and voice each have their own acceptance criteria above.
