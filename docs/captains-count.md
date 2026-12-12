# Captains guest count

The private report is served from `https://anointedmoneygroup.com/captains` by the
`captains-report` Netlify function. The passcode is checked server-side; the
browser receives a signed, HTTP-only cookie valid for 12 hours. The report is
excluded from indexing and uses no shared static data file.

The count starts when the form connection is activated. It counts unique
HighLevel contact IDs, so submitting the same guest again does not increase
the total. The form choice in `AMG MDs` is shown as a team breakdown. An absent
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
   | `form_id` | `9uaKMC8UAtKgK94B0fFk` |
   | `location_id` | `AtelQSh1fxukFliTx7sh` (HighLevel also includes `location.id` in standard webhook data) |
   | `id` | HighLevel Contact ID |
   | `amg_mds` | Contact custom field `AMG MDs` |
   | `first_name` | HighLevel contact first name |
   | `last_name` | HighLevel contact last name |
   | `phone` | HighLevel contact phone, used only for a keyed reply-matching digest |
   | `event_date` | Workshop date (`YYYY-MM-DD`) when the form supports choosing an event |

5. Test with an isolated fictional contact. The webhook should return
   `{"status":"added"}` on the first submission and
   `{"status":"already_counted"}` on a repeat. Verify the private report
   total changes once and the team breakdown matches the form choice.

The private page groups guests by workshop/appointment date, then by the form's
`AMG MDs` baseshop choice. The booked appointment date takes priority over an
explicit form `event_date`. The current form invitation is fixed to December 5,
2026, so count-only submissions received by that date appear under December 5;
submissions without an event date after that day appear under "Event date pending"
until a booking or form date is supplied. Each
baseshop opens a guest list. Status badges show green for reply 1 (confirmed),
red for reply 2 (rescheduled), yellow for no reply, and gray for reply 3
(not attending). Booking date/time appears on each guest row when available.

The form webhook must additionally map
`first_name`, `last_name`, and `phone` from the HighLevel contact. The server
stores a keyed phone digest for matching replies; it never displays a phone
number. Existing count-only guests appear as "Guest name pending" until a later
booking event supplies their first name; the current production form action only
sends ID and baseshop, so this mapping is required for future registrations to
show names immediately. The date navigation and existing counts work without it.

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
