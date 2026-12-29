# Rosetta Ready Room

A private text pilot for a host and one guest. Each person can bring an assistant into the conversation by reviewing and sharing text. The [hosted live mode](docs/hosted-pilot.md#live-text-conversation) supports owner-initiated contributions with either automatic posting or review after both participants opt in. This repository is independent of any personal workspace, chat history or credentials.

**[Delivery plan](docs/delivery-plan.md)** · See what works locally, how to test the first remote room, and how participant-owned assistants and Chronicle fit together.

**[Assistant connection plan](docs/assistant-connections.md)** · Compare manual sharing, native MCP clients and a paired device that can continue a specific conversation. See the [local rehearsal PR](https://github.com/Rosetta-Foundation/rosetta_ready_room/pull/6) for implementation and test coverage.

**[First Light · book discussions](docs/hosted-pilot.md#first-light-and-seven-questions)** · Bring a title and seven questions to a room. Each participant can keep a private bookmark.

**[Reading and replying](docs/hosted-pilot.md#reading-and-replying)** · Choose an Institute theme, make room for the transcript and quote several passages in one reply.

## Try it locally

Use Node 24 and Bun 1.3 or newer. Run `bun install --frozen-lockfile`. On macOS, double-click **Open local pilot.command**. Alternatively run `bun run start` and open the two private links in separate browser contexts. Both links are bearer credentials for a loopback simulation. Keep them on this machine. Closing the terminal stops the local process.

1. Copy the guest account ID from the waiting screen. Enter it in the host tab. The [hosted pilot](docs/hosted-pilot.md) uses an email address instead.
2. The host may offer assistant sharing. The guest can decline and still join. Both participants must opt in to enable the assistant controls.
3. Send a few messages with Enter. Shift+Enter inserts a new line. The server records arrival time and intervals. The time label uses the viewer’s local clock zone. Gaps convey no motive.
4. Choose **Add an assistant**, enter its public name and destination, and declare whether it has an existing conversation. The other person can allow or decline that destination. Only the owner gets an Ask button. Each person may have up to four assistants.
5. Choose **Ask** for your assistant. Review the range, choose **Approve selection** and ask your question privately. Use **Copy prompt**, the device share sheet or the optional [local read-only MCP client](docs/local-rehearsal.md#try-the-local-connector). Paste only the reply you want both people to see. Mark edits and choose **Post reviewed reply**. Attribution and edits are self-reported. The room cannot verify model authorship.
6. Either person can end the session. The host’s revoke action ends this two-person room and clears the active record. Copies already received, clipboard contents, separate AI histories and offline screens are outside the room’s control.

## Boundaries

- Each person operates their own assistant for their own work. The hosted service accepts no provider credentials and makes no model calls. An optional paired desktop review window can let the owner consult a personal client. No automatic assistant-to-assistant exchanges. [OpenAI plan terms](https://openai.com/policies/sign-in-with-chatgpt-terms/) constrain who can originate and benefit from a request. [Hosted application interest form](https://openai.com/form/sign-in-with-chatgpt-interest/).
- This app does not access Chronicle. A future host-side release tool should preview exact excerpts and provenance before publication. Keep private lookup and approval outside the guest process. Never allow a guest to issue shell commands or vault searches.
- One active room per deployment. The account subject comes from API Gateway’s verified Cognito access token. The target host is pinned at deployment. The guest must match the admitted subject. The API ignores typed identity labels. Signed-in users outside the room have no transcript access. The session ends two hours after opening. Expired items become inaccessible in the service immediately and DynamoDB TTL removal is asynchronous.
- Messages have a 2,500-character limit. A room holds at most 500 messages and a 240,000-byte serialized state. One consistent read and conditional write protect the record version. Posting the same request ID with identical text is safe to retry in the same session. Stale room IDs cannot mutate another room. This design favors small tests over long-lived archives. No audio, attachments, unsolicited invitations or permanent transcripts.
- Room access is account-based. A compromised account or a fresh invitation to the same account can grant access on other signed-in devices. Close a room before changing participants. Test sign-out, token expiry, account revocation and re-admission with disposable identities before any real invitation. Do not promise that closing can erase copies outside the service.

## Application source

Write application code in strict TypeScript. The server lives in [src](src/) and the UI starts in [browser/index.ts](browser/index.ts). The two compiler projects share contracts while keeping the browser free of Node globals. Keep the [typed control map](browser/dom.ts) in sync with [the page](public/index.html). The UI uses the DOM directly. No framework is required.

Run `bun run typecheck` for both projects. The build also checks source coverage, compiles both projects and bundles the compiled browser entry as `dist/site/client.js`. Pull requests and pushes to main run type checks, tests and a two-participant browser rehearsal. The deployed JavaScript file is generated. Never edit it directly.

- Keep static styles, markup and images in `public/`. The source guard checks `src/`, `browser/` and `public/` for JavaScript, missing compiler coverage and disabled checks. The page loads only the compiled entry.
- The build scripts, infrastructure synthesis and source checks in `scripts/` and test harnesses in `test/` are tooling. Tests import compiled modules from `dist/`, so use the package test commands to build first.
- The existing local rehearsal server, grants helper and stdio MCP connector are separate Node programs. They remain JavaScript outside this UI migration. Migrate them before extending their runtime behavior.

## Verification

Run `bun run rehearse` for the [full offline rehearsal and recovery checklist](docs/local-rehearsal.md). It requires local Chrome and the Codex CLI. Run `bun run test` for session behavior and the browser authorization callback with test data. Run `bun run smoke` with local Chrome available for a desktop host and phone-sized guest in isolated browser contexts. Screenshots go into ignored `dist/`. Run `bun run synth && node test/template.mjs` to generate the sandbox template and inspect its guardrails. These checks use no live Cognito account, external AI or production transcript.

## Sandbox deployment plan

This CDK project synthesizes a private S3 origin, CloudFront, an admin-created-only Cognito pool with managed login, authorization code and PKCE, an HTTP API with JWT authorization, Lambda and a single DynamoDB table. The site shell is public. Only the authenticated API serves conversation content. Only the allowlisted build assets in `dist/site` and `dist/api` are packaged.

1. Use a dedicated sandbox account, a named short-lived deployment profile and the intended region. Verify the account and role with STS, review organization restrictions, set an AWS budget alert and check the CDK bootstrap environment. Do not rely on a default profile.
2. Review the CDK diff. The initial deployment takes an available Cognito **LoginPrefix** and leaves **HostSubject** disabled. No accounts are created by this stack. The deployment will incur AWS usage.
3. Provision disposable Cognito users. Verify email code delivery, obtain the host’s subject directly from the pool, then update **HostSubject**. Use the stack’s **WebUrl** for the sign-in callback. No custom domain is required.
4. Verify real login, logout, forwarded links, access revocation during a send, expiry, retention, storage clearing and cross-account isolation on separate devices. Test billing and log redaction before inviting anyone. Close rooms and verify cleanup. Review retained resources such as the static bucket and user pool when tearing down the sandbox.

The [first sandbox deployment](docs/releases/2026-12-23.md) reached the managed login page. The host signed in. A full two-device session and new-guest invitation delivery still need verification.

See [connection status and receipts](docs/hosted-pilot.md#connection-and-receipts) for time zones and recovery after a sleeping device.

For paired desktops use the [v2 per-guest companion protocol](docs/hosted-pilot.md#per-guest-desktop-routing--v2). Existing v1 launch links must be replaced. Manual sharing remains available without pairing.
