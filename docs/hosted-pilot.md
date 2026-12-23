# Hosted pilot

## Invite one person

1. The host signs in and checks the guest’s email address with them. Choose whether to allow assistant proposals. Both people must still agree to each destination.
2. Select **Email a sign-in link** if a new guest should receive an invitation from Cognito. This is off by default. Choose **Invite guest** and check the destination in the confirmation dialog. The two-hour clock starts when the room is opened.
3. **Copy invitation** gives you a message to share directly, including the sign-in address and end time. Existing accounts use the same site without a new welcome email. The site link carries no room credential.
4. On a separate browser or device, the guest signs in with the exact invited address and their own email code. Never exchange sign-in codes. The guest can decline assistant sharing and still join.
5. To end access, close the room before changing guests. The login remains in this pool for later invitations. Closing removes active room content and invalidates outstanding selections. It cannot recall copies in email, clipboards, personal clients or other devices.

The host alone can invite. The service reserves the room before contacting Cognito, releases a failed reservation and lets an interrupted one expire after 45 seconds. Check the current room before retrying an uncertain send. A login can exist even if delivery or room creation failed. Use the link for a returning user. Account administration is limited to looking up and creating users in this stack’s pool. Email addresses stay out of room records. One person controlling two inbox aliases can exercise both interfaces but cannot establish another person’s consent.

## Optional desktop review

The ordinary room supports manual copy and review. A private companion can open the site on the host’s computer with a temporary pairing in a URL fragment. Only launch a companion you trust. Never share the launcher or its pairing link. The deployed code contains no private companion, workspace path, personal thread identifier, provider key or archive connection.

1. Open the paired host tab. Select **Propose Addi on this Mac**. The guest sees the destination and whether existing context may be used. The guest can decline or revoke.
2. Send messages normally. Choose **Ask Addi**, inspect the range, then **Approve selection**. Leave the private question blank for a draft responding to the last speaker in that selection. Enter a question if you want a different focus. Both options require your confirmation.
3. **Review with Addi** opens a separate window on loopback. The companion checks pairing and asks for private confirmation. The browser rechecks current permission before passing the range, confirming dispatch and accepting the returned draft. The companion may show owner-selected reference material privately. Review what will enter the existing client conversation. The client can retain its own history.
4. Return only a draft you want to review in the host tab. The guest sees nothing until the owner selects **Post reviewed reply**. Mark any edits. New messages after selection require review. The server checks ownership, selection expiry and current consent on publication.
5. If the window cannot open, the client is busy or consent changes, check the private client before retrying. Never resend automatically. Use manual copy only for an authorized destination. Revocation can block subsequent sharing but cannot retract an already dispatched request.

## Deployment checks

Deploy from a reviewed build. Preserve the existing host subject and login prefix. Check that the identity pool and distribution stay in place, the pool is invitation-only, and the application role receives only the two guest actions on that pool. The invitation template uses the generated site address. The distribution’s browser policy derives its login origin from the prefix parameter to avoid a dependency cycle.

Run the [local checks](local-rehearsal.md) with invented messages before a remote trial. Verify delivery, login, access from separate networks, withdrawal, sign-out, expiry and closure with consenting test participants. No assistant is required.
