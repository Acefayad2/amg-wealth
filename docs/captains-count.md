# Captains Tracker

The private report is served from `https://anointedmoneygroup.com/captains` by the
`captains-report` Netlify function. The passcode is checked server-side; the
browser receives a signed, HTTP-only cookie valid for 12 hours. The report is
excluded from indexing and uses no shared static data file.

AMG Communications has a **Captains Tracker** sidebar view for CRM admins. It
groups guests by workshop month, allows an admin to mark attendance as pending,
attended, or did not attend, and adds a guest manually. Attendance is separate
from the Quo text reply. On both tracker views, translucent green means a guest
replied `1` to confirm, red means they replied `3` that they will not attend,
and yellow means follow-up is needed after reply `2` or no reply. The visible
labels and key explain the colors. An admin's attendance choice is shown
separately and does not change the reply color.

The tracker shows guests for six calendar months after their workshop date.
Guests without an event date use their registration date. A daily scheduled
function removes expired tracker guest and attendance records. This retention
does not delete HighLevel contacts or alter HighLevel's retention settings.
Existing older records are included in the cleanup when it first runs.

Manual guest entry uses a separate HighLevel form embedded in AMG Communications.
The form creates or updates the HighLevel contact directly. A separate HighLevel
workflow, filtered to that form, posts the guest and workshop date to the
private tracker. It contains no text action, so submitting this form does not
send the workshop message or book an appointment. The existing Captains System
form and its Quo workflow remain separate. The manual form is named
`AMG Manual Captains Guest` (`Dg5V1MfMXLoYHGEvo8WX`). It asks for name,
phone, `AMG MDs`, and `Captains workshop date`. The dashboard's Refresh button
loads the newly tracked guest after submission.

The count starts when the form connection is activated. Form submissions count
unique HighLevel contact IDs, so submitting the same guest again does not
increase that record's total. Manual form entries use the HighLevel contact ID and
event date, so the same person can be added for a later workshop. The form
choice in `AMG MDs` is shown as a team breakdown. An absent
or unrecognized choice is grouped under `UNASSIGNED`. The private count store
keeps guest names when supplied by HighLevel and a keyed digest of phone numbers
for reply matching; it does not store or display raw phone numbers.

## Production setup

1. Add `AMG_CAPTAINS_REPORT_PASSCODE` as a secret, Functions-scoped variable
   on the `amg-wealth` Netlify project. Keep its value out of Git and logs.
2. Generate a different random value for `AMG_CAPTAINS_WEBHOOK_SECRET` and add
   it as a secret, Functions-scoped variable on the same project.
3. Deploy the site. Verify `/captains` prompts for a passcode and that wrong
   entries reveal no count.
4. In the Anointed Money Group HighLevel location, create a separate workflow
   triggered by **Form Submitted** for the existing **Captains System** form.
   Add a POST webhook to
   `https://anointedmoneygroup.com/api/captains-intake` with header
   `x-amg-captains-secret` set to the second secret. Map these JSON fields:

   | Key | Value |
   | --- | --- |
   | `amg_captains_form_id` | `9uaKMC8UAtKgK94B0fFk` |
   | `amg_captains_location_id` | `AtelQSh1fxukFliTx7sh` |
   | `amg_captains_contact_id` | HighLevel Contact ID |
   | `amg_captains_baseshop` | Contact custom field `AMG MDs` |
   | `amg_captains_event_date` | Appointment Start Date |
   | `first_name` | HighLevel contact first name |
   | `last_name` | HighLevel contact last name |
   | `phone` | HighLevel contact phone, used only for a keyed reply-matching digest |
   | `event_date` | Workshop date (`YYYY-MM-DD`) when the form supports choosing an event |

   HighLevel's standard Webhook action can place configured Custom Data fields
   inside a `customData` object. The intake reads that object and also accepts
   the earlier flat mapping for compatibility.

   A Form Submitted trigger does not provide the booked appointment date. Use
   a separate webhook-only workflow with **Customer Booked Appointment**
   triggers filtered to the Captains BOM and FSS calendars. Send the same
   authenticated intake fields, with `amg_captains_event_date` mapped to
   `{{appointment.only_start_date}}`. This can run before or after the form
   workflow: the intake adds a new guest or fills the date on the existing one.
   Keep the Quo messaging action in the form workflow only.

5. Create a second workflow named `AMG Manual Captains Guest → tracker (no text)`.
   Filter the Form Submitted trigger to the manual form only. The sole action is
   a POST webhook to `/api/captains-intake` with the existing
   `x-amg-captains-secret` header. Set `amg_captains_form_id` to
   `Dg5V1MfMXLoYHGEvo8WX`, `amg_captains_location_id` to the AMG location ID,
   `amg_captains_contact_id` to Contact ID, `amg_captains_baseshop` to the
   contact's `AMG MDs`, and `amg_captains_event_date` to
   `{{contact.captains_workshop_date}}`. This workflow must contain no Quo,
   SMS, email, or booking actions. Publish only after the site supports the
   manual form ID and the form fields are visually verified.

6. Test with an isolated fictional contact. The webhook should return
   `{"status":"added"}` on the first submission and
   `{"status":"already_counted"}` on a repeat, and
   `{"status":"date_updated"}` when the booking date arrives later. Verify the private report
   total changes once and the team breakdown matches the form choice.

The private page groups guests by workshop/appointment date, then by the form's
`AMG MDs` baseshop choice. The booked appointment date takes priority over an
explicit form `event_date`. The December 5, 2026 fallback applies only to
legacy count-only submissions received by that day. Later submissions without
an appointment or form date appear under "Event date pending". Each
baseshop opens a guest list. Each row is shaded by text reply: reply 1
(confirmed), reply 2 (needs follow-up to reschedule), reply 3 (not attending),
or no reply (needs follow-up). Admin-controlled attendance appears separately.
Booking date/time appears when available.

The form webhook receives `first_name`, `last_name`, and `phone` from the
standard HighLevel contact payload. The server
stores a keyed phone digest for matching replies; it never displays a phone
number. Existing count-only guests appear as "Guest name pending" until a later
booking event supplies their first name. The date navigation and existing counts
work without names.

The confirmed-booking HighLevel workflow remains the trigger for the exact
approved workshop message, delivered by the AMG Quo number through the AMG app
server. After Quo accepts that message, the app POSTs the contact ID, phone,
date, time, and Quo message ID to `/api/captains-booking-status` with the
`x-amg-booking-status-secret` header. Set the same random
`AMG_BOOKING_STATUS_SECRET` as a production Functions secret on both Netlify
sites. Repeated callbacks are safe.

Create a Quo API webhook for `message.received`, scoped to the AMG sending
number, pointing to `/api/captains-quo-reply`. Save its one-time `whsec_` key as
`AMG_QUO_WEBHOOK_KEY` on the website. The endpoint verifies the signature and
accepts only 1, 2, or 3 sent to the AMG number after a recorded booking. It
displays Confirmed, Needs reschedule, or Not attending respectively. It does
not modify the HighLevel appointment or SOS spreadsheet. A coordinator still
handles rescheduling and declined attendance in HighLevel.

## Event-scoped Quo reconciliation — December 15, 2026

AMG Communications now has an Event date filter and **Sync text replies** action
in Captains Tracker. Refresh also checks replies for that selected date, and the
open, visible tracker checks once per minute. This reads the existing AMG Quo
inbox through the server using API version `2026-03-30`; it never sends, retries,
or backfills an SMS. No webhook or signing-secret change is required.

The sync matches only existing, unexpired Captains-form records using their
keyed phone digest. It does not import Quo contacts or raw phone numbers. An
invitation must use the known workshop message with an explicit date/year; the
provider sender, inbox and single-recipient mapping must match AMG. The selected
date is exact, so December 19 invitations cannot change December 17/22 guests.
Older undated registrations acquire a date only from their latest actual dated
invitation; an explicitly different event date is never moved.
The latest original or resent invitation supplies the text, location and real
provider delivery state. Sent and delivered remain distinct. Expand Invitation
to see the unchanged text and its actual address; the December 19 resend names
Baltimore Marriott Waterfront, 700 Aliceanna Street, Baltimore, MD 21202.

Only actual received `1`, `2` or `3` replies following a dated, accepted invitation
are applied. The most recent accepted invitation before the reply determines
its event. Resending for the same event does not clear an existing confirmation.
STOP is displayed separately from attendance; attendance records are untouched.
Missing, failed or incomplete provider history keeps existing replies and shows
an error, rather than resetting everyone to no reply. Conditional ETag writes
withhold a changed record if another writer wins; Refresh can check it again.

This is reconciliation on an authenticated tracker view, not an assertion that
Quo webhooks are configured or that every provider-accepted message was delivered.
The standalone `/captains` report reads the same reconciled replies. Manual-form
records without a matching digest remain separate and do not acquire a text
receipt merely because another person has a similar name.

Conversation discovery is restricted to the AMG inbox. Only conversations whose
single participant matches an eligible existing guest digest are read; each
message request has exact sender and recipient filters. Unrelated broadcasts
therefore do not consume the guest history pagination budget.


### Manual registration reply reconciliation (December 15, 2026)
The existing count-only guest form now stores the same private HMAC phone digest as the Captains form, never a raw phone number. This allows an explicitly registered dated guest to reconcile an already-sent, verified Quo invitation and subsequent replies. Manual submission itself still sends no text and creates no booking. Entries without a digest remain unmatched; no receipt or reply is inferred from registration. Cards distinguish a verified provider receipt from “No text sent by this form.”

Reply reconciliation retains the original numeric choice and interprets “2” as not attending only when the actual matched invitation explicitly instructs that response. Older rescheduling invitations retain their follow-up meaning.

Exact `confirm` replies (case-insensitive, outer whitespace ignored) also count as confirmation, using the same guest/date/sender boundaries. Invitation wording is unchanged; partial phrases such as `not confirm` do not confirm attendance.

### Server-side automatic reply receiver
`/api/captains-quo-reply` accepts a verified signed `message.received` event from Quo for the configured AMG inbox and a single guest recipient. It recognizes 1/confirm and invitation-specific decline 2, preserves untouched fields with conditional writes, rejects older replies and repeat events, and separately records STOP/START. This updates private saved status without an open browser. The portal's existing polling refreshes the displayed saved result.

The receiver supports the documented modern Standard Webhooks signature (`whsec_` key) and the legacy Quo UI HMAC signature (base64 key), using the exact raw request body and five-minute tolerance. A legacy signature cannot be substituted for a modern key or vice versa. Preview deployments cannot receive production events.

The owner explicitly approved activation and signing-key storage on December 15. Quo subscription 106606 is enabled for message.received only, scoped to AMG number PNqGQouhRT with URL `https://anointedmoneygroup.com/api/captains-quo-reply`, its versioned signing key is saved as protected production-only `AMG_QUO_WEBHOOK_KEY` in the existing Netlify site (platform secret scopes Builds/Functions/Runtime; other deploy contexts have no value). Do not rotate an existing API key or alter other inboxes. Inspect the received-event delivery log and perform the phone-5111 1→green/2→red test with the portal closed before claiming automatic operation. No additional invitations or old-booking backfill are triggered.

Validation: 332 tests, typecheck/build. Covers both documented signature/payload families, incoming-only inbox and one-recipient boundaries, out-of-order events, STOP/START, duplicate delivery, and conditional-write conflict retry. Tests do not establish that a Quo subscription is active.

The production receiver verifies the exact registered sender's real Quo invitation history before processing an incoming notification. It can hydrate a new registration's dated receipt on its first reply without a previous browser visit or booking-status callback. Provider reads are restricted to that registered guest and are bounded to 6.5 seconds; missing/undated invitations never inherit the submission date. A signed incoming event is included when the history endpoint has not indexed it yet. Failed reads/conflicts return a retriable response rather than recording a guessed status.

### Tracker troubleshooting disclosure (December 16, 2026)
The tracker keeps the automatic-reply notice visible and places the manual “Recheck text replies” control inside a closed native Troubleshooting disclosure. Quo and Communications may both be closed while the signed server webhook records replies. Existing visible-page reconciliation and manual backup behavior remain unchanged; rechecking sends no texts. Verified live owner replies previously changed the saved December 19 record 2→red and 1→green before opening the tracker. This presentation change does not alter messaging, attendance or webhook configuration.

### Individual inviter credit

The existing intake also accepts explicit `amg_captains_agent_first`,
`amg_captains_agent_last`, `amg_captains_agent_phone`, and
`amg_captains_agent_code` custom data. Use the original Captains custom fields
`contact.agent_first_name`, `contact.agent_last_name`,
`contact.agent_phone_number`, and `contact.agent_code`; never map the guest's
first name/last name/phone as the inviter. Missing name/code is uncredited,
not a default broker. Event-specific sidecars use conditional writes and keep
conflicting claims uncredited without replacing guest/SMS records. See
[bom-guest-board.md](bom-guest-board.md) for ranking and historical evidence.
