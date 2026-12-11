# Game contacts and WhatsApp

Administrators can add, correct, or remove a phone number on a game entry. Poker Night validates and stores phone numbers in E.164 using the offline phonenumbers library. It accepts Israeli local numbers and international numbers. The viewer API never includes contact fields, communication status, or the WhatsApp group link.

## Import and invitations

Enter a contact manually, select contacts through the browser picker when available, or choose a VCF file. The picker requests only names and telephone numbers for the contacts you select. The app reads VCF files locally, up to 1 MB and 100 contacts per batch. Choose a number when a contact has several. Review and select contacts, then confirm each player and buy-in separately.

The Contact Picker API needs a supported browser and a secure top-level page. When unavailable, manual entry and VCF import remain available. The automated mobile layout checks use Chromium with Android and iPhone viewports. Native picker behavior is simulated in browser tests. [Contact Picker compatibility](https://developer.mozilla.org/en-US/docs/Web/API/Contact_Picker_API)

A newly created game's viewer code stays in page memory. After a reload, enter it again and let the server verify it before the app produces the invitation. Resetting the code invalidates existing viewer sessions, and administrators stay signed in. The backend stores the code as a hash. Invitations include only the read-only code.

## WhatsApp messages

Select a template and review or edit the message. Use **Open in WhatsApp** or **Copy message**. Group sharing also supports the device share sheet when available. The administrator chooses the conversation or group and presses Send in WhatsApp. The status **WhatsApp opened** records that the browser opened a tab. **Marked sent** records an administrator's manual confirmation. The app stores no message body or delivery receipt.

Associate a game with an existing group by saving an HTTPS invitation link from `chat.whatsapp.com`. The link can be included in invitations. For a group update, select the group manually in WhatsApp.

Keep a returning player's entries separate. A normalized phone match prompts a duplicate-invitation warning. To prepare a combined final message, explicitly link entries for the same person in the contact editor, then select the linked entries option in the message preview. The message uses the original external transfers for those entries, including cash-pool transfers. Transfers between two entries of the same person cancel in their personal message. The game's canonical plan stays intact.

## Optional bit collection

When creating a game, the administrator can paste one bit collection link with an open amount and name the person holding the collection. At entry, the administrator can record verified bit payments, cash, or settlement later. A private invitation for an unpaid entry includes the collection link. On exit, the administrator can share the link and remaining debt in the player's private exit message. Viewers have read access. Only an administrator can record the cumulative amount actually received. Use zero to correct a receipt when no money was received or the full amount was returned. Changing the exit, removing the player, or editing their purchases requires correcting any recorded receipt first.

The settlement allocates confirmed receipts in the existing transfer order. Private final messages direct recipients to the named collection holder for confirmed portions and list any remaining direct transfers separately. The named holder stays the same during admin handoff. Poker Night records amounts manually. WhatsApp and bit are opened by the user. Migration `0004` adds the optional collection and receipt fields, and the existing deployment applies it at startup.

## Database upgrade

Revision `0003` adds optional game-scoped contacts, the group link, and minimal communication status. Existing games and players are preserved. Docker and Render apply the migration at startup. For a native development database, run `uv run alembic upgrade head` from `backend`. Game deletion also deletes its contact and communication data. Reverting the database to revision `0002` removes the new fields and status records.

The existing Render and Supabase free-tier setup handles this feature. WhatsApp navigation uses standard links and does not contact an external service for phone validation.
