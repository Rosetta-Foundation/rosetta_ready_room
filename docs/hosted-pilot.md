# Hosted pilot

## Invite one person

1. The host signs in and checks the guest’s email address with them. Choose whether to allow assistant proposals. Both people must still agree to each destination.
2. Select **Email a sign-in link** if a new guest should receive an invitation from Cognito. This is off by default. Choose **Invite guest** and check the destination in the confirmation dialog. The two-hour clock starts when the room is opened.
3. **Copy invitation** gives you a message to share directly, including the sign-in address and end time. Existing accounts use the same site without a new welcome email. The site link carries no room credential.
4. On a separate browser or device, the guest signs in with the exact invited address and their own email code. Never exchange sign-in codes. The guest can decline assistant sharing and still join.
5. To end access, close the room before changing guests. The login remains in this pool for later invitations. Closing removes active room content and invalidates outstanding selections. It cannot recall copies in email, clipboards, personal clients or other devices.

The host alone can invite. The service reserves the room before contacting Cognito, releases a failed reservation and lets an interrupted one expire after 45 seconds. Check the current room before retrying an uncertain send. A login can exist even if delivery or room creation failed. Use the link for a returning user. Account administration is limited to looking up and creating users in this stack’s pool. Email addresses stay out of room records. One person controlling two inbox aliases can exercise both interfaces but cannot establish another person’s consent.

## Reading and replying

**System** follows your device, switching between Daylight and Midnight as the device changes. Choose **Midnight**, **Harbor** or **Daylight** in the header to keep a fixed theme. Existing choices carry over. System clears the saved override. The preference stays in this browser for this site. If storage is blocked the choice lasts for the current page.

Use **Room details** to open or hide session controls, assistant permissions and the option to leave or close the room. On narrow screens these controls start collapsed below the conversation. A pending assistant request has a shortcut above the transcript. Live status and disconnect stay in the conversation.

1. Highlight part of a single message. Choose **Quote** or press Alt+Q (Option+Q on Mac). **Copy** puts just the selected text on your clipboard. You can also tab to a message’s **Quote** button and press Enter to quote the whole message.
2. Write below the quote. Each new quote goes at the end of your draft, even if you selected text in the editor. **Undo** reverses one edit at a time. Shorten a quote or paste if it would exceed 2,500 characters, including Markdown.
3. Format selected text with the toolbar. Use Command or Ctrl with B for bold, I for italic and Z for undo. Shift+Enter adds a line. **Preview** renders your draft locally. Choose **Edit** to keep writing, or send the message.
4. In preview or in the conversation, select the speaker and message number above a quote to go back to the original. Quotes are editable, so check the original when the exact wording matters.

Unsent drafts and editor history live in the open page. Reloading loses them. Closing the room clears them. Copies made on your clipboard remain there.

## Optional desktop review

The ordinary room supports manual copy and review. A private companion can open the site on the host’s computer with a temporary pairing in a URL fragment. Only launch a companion you trust. Never share the launcher or its pairing link. The deployed code contains no private companion, workspace path, personal thread identifier, provider key or archive connection.

1. Open the paired host tab. Select **Propose Addi on this Mac**. The guest sees the destination and whether existing context may be used. The guest can decline or revoke.
2. Send messages normally. Choose **Ask Addi**, inspect the range, then **Approve selection**. Leave the private question blank for a draft responding to the last speaker in that selection. Enter a question if you want a different focus. Both options require your confirmation.
3. **Review with Addi** opens a separate window on loopback. The companion checks pairing and asks for private confirmation. The browser rechecks current permission before passing the range, confirming dispatch and accepting the returned draft. The companion may show owner-selected reference material privately. Review what will enter the existing client conversation. The client can retain its own history.
4. Return only a draft you want to review in the host tab. The guest sees nothing until the owner selects **Post reviewed reply**. Mark any edits. New messages after selection require review. The server checks ownership, selection expiry and current consent on publication.
5. If the window cannot open, the client is busy or consent changes, check the private client before retrying. Never resend automatically. Use manual copy only for an authorized destination. Revocation can block subsequent sharing but cannot retract an already dispatched request.

## Live text conversation

1. Use an updated, paired desktop companion. After the guest approves the desktop assistant, finish or cancel any pending private selection. Choose **Go live** above the messages.
2. The host chooses whether to attach the invitation questions and whether to post replies automatically. Review is the default. The existing conversation has private history. An automatic reply can expose private details before anyone reviews it. Keep the room and companion window open.
3. The guest checks the displayed settings and chooses **Agree and start** or **Decline**. Only new human messages after acceptance are eligible. Earlier history in the existing client still applies. Automated replies are labeled in the transcript.
4. Send a host message to request a contribution. If the guest spoke last, the host can choose **Bring Addi in** to include their words as context. The guest cannot initiate requests against the host’s personal plan. Use **Solo rehearsal** exclusively when the same person operates both seats. See the [plan usage terms, section 3.1](https://openai.com/policies/sign-in-with-chatgpt-terms/).
5. Either participant can choose **Disconnect** to return to ordinary chat. A stopped session cannot publish an outstanding reply. Disconnect cannot retract material already delivered. When reopening, check the private client for any unfinished turn before consenting again.

The host tab groups adjacent messages, waits for the paired conversation to become idle and sends one range at a time. The service checks the live agreement, cursor and range again on dispatch and matches the outstanding claim on publication. A new message during a reply remains available for the following turn. Other assistant messages never become new requests.

A host heartbeat renews the agreement every 20 seconds. Without renewal, the service stops accepting it after 75 seconds or at room expiry, whichever comes first. Closing the popup, losing the pairing or an uncertain result stops automatic delivery. After a reload, disconnect any remaining agreement and start a new one. Manual review remains available outside live mode.

## Connection and receipts

**Room connected** means the web app has a live notification channel. A separate Addi indicator shows the state of the paired Mac. **Reconnecting · polling** means the browser is checking for updates every two seconds while it retries the socket. A healthy socket uses an additional 20-second reconciliation read. Opening or waking the tab also requests a current snapshot. Pre-join and local simulations use polling.

**Temporal Loom · local time** uses the device’s time zone. The same server timestamp and elapsed intervals underlie every participant’s display. A sleeping device can miss updates until it resumes.

| Message label | Evidence |
| --- | --- |
| Saved to room | The service returned a stored message. |
| Saved · waiting for host | In a live session the owner can include a guest message with their next request. |
| Queued for Addi | An eligible live message is waiting for confirmed receipt. |
| Delivered to Addi | The paired desktop reported a turn receipt to the service. Requires a current companion. |
| Answered by Addi | A published answer covers this message. |

A temporary network failure retries the host heartbeat while its agreement is valid. The same request key is used to recover lost claim and publication acknowledgements. A model turn with uncertain delivery is never automatically submitted again. If **Addi disconnected** appears, read the last receipt and check the private client before retrying. Choose **Reconnect** on the paired host and ask both participants to approve again. Messages saved during a disconnection stay in the transcript and do not automatically enter the new agreement.

The signed-in browser requests a single-use ticket for the current room over the existing authenticated HTTP endpoint. The WebSocket connection handler checks the site origin and consumes this opaque ticket within 20 seconds. Its only frame is a fixed change notification. Message reads, writes, and permission checks use the signed-in HTTP endpoint. The last four subscriptions per seat can receive notifications until the earlier of token or room expiry. Ticket and connection records use separate keys with automatic expiry. No chat content is stored in those records.

## Deployment checks

Deploy from a reviewed build. Preserve the existing host subject and login prefix. Check that the identity pool and distribution stay in place, the pool is invitation-only, and the application role receives only the two guest actions on that pool. The invitation template uses the generated site address. The distribution’s browser policy derives its login origin from the prefix parameter to avoid a dependency cycle.

Run the [local checks](local-rehearsal.md) with invented messages before a remote trial. Verify delivery, login, access from separate networks, withdrawal, sign-out, expiry and closure with consenting test participants. No assistant is required.

## First Light and seven questions

To start a book discussion, open **Book discussion · optional** in host setup. Choose a local JSON file, review the preview and check **Share these details with the invited guest** before opening the room. Remove the file to continue with a regular session. This works in the local rehearsal too.

Here is a fictional example.

```json
{
  "title": "The Far Shore",
  "hostName": "Sam",
  "guestName": "Jo",
  "questions": [
    "Who is speaking?",
    "Where does the crossing begin?",
    "Who stays behind?",
    "What did the narrator miss?",
    "Whose account changes?",
    "Which passage would you revisit?",
    "What happens next?"
  ]
}
```

Use single lines and exactly seven questions. Limits are 80 UTF-16 units for the title, 32 per display name and 300 per question. The file must be at most 20,000 bytes. Display names are host-supplied labels. The service uses the authenticated host and guest roles for access, transcript attribution and assistant permissions.

The browser previews locally and sends only the listed fields with the host's open or invite request. They become part of the temporary room record. The invited guest receives them after joining. The invitation link and welcome email do not contain them. Closing removes them from the active record. Keep personal discussion files outside public repositories.

Open **Seven questions** below Temporal Loom. Choose a bookmark to light the matching star, or choose **Clear bookmark**. Each tab keeps its own mark in memory across chat updates and reconnections. Reloading, ending the session or losing access clears it. Marking a question sends no chat message, assistant request or progress signal. The separate live option to include a reference still requires the host's choice.

## Per-guest desktop routing · v2

The paired host must relaunch the updated companion and use its new tab. A v1 pairing cannot open the v2 controls. Unpaired copying stays manual. Refresh old tabs on both devices. End any earlier live agreement first.

After admission and desktop approval, only the host view includes a stable opaque guest key. The service derives it from the deployment’s user pool and the authenticated host and admitted guest subjects. It is a pseudonymous correlation key, not an access grant. Changing accounts or replacing the pool creates a new identity. Names, book fields, addresses and messages never choose a thread.

The host tab passes the key, room ID, desktop profile ID and room expiry to the paired local window for manual review or live setup. Live batches repeat this binding. Stale or mismatched views stop the handoff. Existing grant, host initiation, claim, review and cancellation requirements still apply. The trusted host tab and local companion enforce routing. This is not protection against a compromised host.

The companion keeps thread IDs local, asks the host to create or resume the guest conversation, and must never fall back to another conversation. Treat rehearsal and real discussions separately. Room closure does not delete local or provider conversation history. Confirm retention with the guest before sharing. A separate thread provides conversational separation, not a separate computer or provider account.

## Crawler policy

The site serves a root robots.txt that asks all user agents, including AI crawlers, to stay out. HTML metadata and the CloudFront X-Robots-Tag response header also request no indexing, following, archiving, snippets or image indexing. These are voluntary directives. A crawler that honors the crawl block may never read the indexing directives, and a link can still reveal a URL. Keep invitation links private. The sign-in and room authorization checks remain essential.
