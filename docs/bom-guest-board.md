# Agent BOM guest board

Agent link: https://anointedmoneygroup.com/bom-guests

The owner selected baseshop standings and the existing Captains team passcode on December 16, 2026. The page reuses the existing signed, HTTP-only Captains cookie and passcode. No new account, role, credential or database permission is granted. The admin tracker is unchanged.

The server renders a month selector, clickable event cards, exact-event guest lists, optional baseshop filtering and invited/attended leaderboards for the month and selected event. Ties share ranks; no team is announced as an attendance leader when everyone is at zero. Attended means the admin attendance record says attended, not that a text was confirmed.

Counts use tracked registrations. Exact private phone digests deduplicate a guest within one event; records without a phone digest retain their unique tracker identity. Matching names alone never merges people. Repeat visits on different event dates count once for each event in the monthly total. Conflicting baseshop credit becomes unassigned and is excluded from rankings, while remaining in guest totals. Explicit test flags and the known legacy Fictional Captains QA Date19B fixture are excluded from this agent view without deleting or changing records. Undated records are excluded from month totals and disclosed separately. Existing six-month retention is honored.

Read-only: no phone numbers, phone digests, private tracker IDs, invitation bodies, admin tools, SMS send, sync write or attendance write action is exposed. The board reads the same saved guest replies and attendance as Communications. Its external script refreshes the server-rendered view once per minute while visible and not editing a control. It does not retain private data in browser storage. Responses are private/no-store and noindex. Authentication and store failures withhold guest data. Production reads the strongly consistent production store; previews use an isolated deploy store.

The board uses `Referrer-Policy: same-origin` so browser login posts retain their origin. Other sites receive no referrer. Foreign and opaque (`null`) form origins remain rejected; the passcode and signed-cookie checks remain required.

Validation: authorization/expiry, correct passcode cookie, wrong passcode, request size/origin, month/event isolation, exact deduplication, tied rankings, attendance/confirmation separation, ambiguous credit, fixture/retention exclusion, escaping/private-field projection, current attendance reads and read-only method checks. Browser review exercised desktop and 390px phone layouts, event selection, baseshop filtering and attendance ranking.

The exact owner-only manual registration created for the December 19 SMS acceptance test is also excluded from agent standings (Jacob Fayad / ACE / December 19 / manual form). Its original admin tracker record, reply history and attendance remain unchanged. This exclusion does not apply to other dates or people.

## December 16 live consistency repair

The website and the app open the same `/bom-guests` board. Communications now uses the same exact-event deduplication and test exclusions for its default totals; original records remain available under Troubleshooting. `/captains` redirects to that board while retaining valid event/team filters. Public invite links use the AMG guest form rather than the separate SOS page.

Normal Communications refresh reads saved records every 30 seconds and on foreground. It no longer starts a whole-event Quo reconciliation; the explicit backup reconciliation stays under Troubleshooting. A failed/15-second timed-out read retains the last verified list and displays its check time and an update-failed notice. The guest board refreshes every minute while visible, on foreground, and on back/forward cache restoration. Attendance is still an explicit admin action, separate from SMS confirmation.

Read-only production audit at 11:28 AM Eastern: 47 real December 19 registrations, 3 retained test records, and 61 December dated registrations. Website and app-opened board had identical guest rows and monthly/event standings. One additional undated registration is excluded from monthly totals. All 47 December 19 invitations were checked for the Marriott address: 44 saved invitation bodies and three direct Quo conversation checks. A subsequent direct delivery check confirmed Magnus A's replacement invitation Delivered; Allahlayah Bland's latest Marriott invitation remained Sent, with carrier delivery unconfirmed. No additional texts were sent during this audit. Historical wrong messages remain in conversation history; latest invitations are the relevant address check.

Validation: 388 tests, TypeScript check, production bundle build, local browser review of shared totals/test visibility/stale notice. Review deploy `6b22bec99319cd9b67bef7e1` verified legacy route preservation; private board access is intentionally unavailable there because production-only authentication secrets are not provisioned for previews. Local fixture review exercised the changed UI without production writes. Final production acceptance evidence is saved outside the public site root in the worktree's evidence directory.

## December 19 ACE and CWG website forms

The ACE and CWG event pages submit to the AMG workshop RSVP endpoint. It checks
the page origin, event cutoff, name, phone, and inviter against the event roster.
The endpoint waits for Google Sheets to acknowledge the event row before showing
success to the guest. CWG also attempts to credit the existing inviter tab.
Known codes route to Captains as dated ACE or CWG registrations. Unmapped
inviters and Flyer / Other stay in Sheets. Captains stores a keyed phone digest
and keeps inviter codes on the server. Existing Captains deduplication still
counts a phone once for the same event.

For the optional HighLevel contact sync, set
`AMG_HIGHLEVEL_CONTACTS_TOKEN` on the AMG Netlify project as a production,
Functions-scoped secret. It must be a HighLevel sub-account integration token
with `contacts.write` for the AMG location. Set
`AMG_HIGHLEVEL_PHP_CODE_FIELD_ID` to the HighLevel contact field ID if the PHP
code should be stored there too. The integration upserts the contact by the
location's duplicate-contact rules and records the returned contact ID. It
does not enroll the contact in a workflow, request a booking, or send a text.
A CRM failure after the Sheets write is logged without showing a retry prompt
that could duplicate the spreadsheet row.

## Monthly leaders summary

The board now highlights the selected month's top three baseshop invitation places and a separate actual-attendance leader above the BOM calendar. The invitation podium includes all ties at a qualifying place rather than excluding a tied team by name. Attendance leaders require at least one guest explicitly marked attended; no leader is invented when all attendance is pending. Confirmed text replies do not count as attendance. Tied attendance leaders are all displayed.

Both summaries are computed from the same deduplicated, test-excluded monthly records as the existing standings. They remain monthly even when a particular BOM, baseshop guest filter, or Attended ranking is selected. Choosing another month recalculates them without modifying older records. The embedded AMG app reads this same board and assets, so it receives the summary through its existing live refresh, without an app binary or app deployment.

Validation:394tests, TypeScript, bundle build; local browser desktop/390px review with fictional recorded attendance, ties, and no horizontal overflow. No production attendance or guest records were changed to test the feature.

## Individual inviters and Captain (December 16, 2026)

The guest board now has a separate monthly Top 5 individual-inviter section,
above the existing Top 3 baseshops and attendance panel. The top individual has
a gold Captain card and an inline captain-hat icon beside their recorded name.
Equal totals share ranks and Captain; at most five people display, with tied
names ordered alphabetically. Month highlights do not change with BOM/team
filters. Attendance remains explicitly recorded, never inferred from SMS.

Individual credit comes from original Captains registrations, not baseshop
ownership, a guest-name match or the guest's phone as an agent identity.
`inviter-credit/<guest record digest>/<exact event date>` sidecars preserve the
original guest, booking, SMS history and attendance. Initial history was matched
against all 137 original HighLevel submissions using exact guest phone digest
and selected event date, restoring credit for 60 current real registrations.
The old `Fictional Captains QA Date15B` test is excluded alongside the prior
explicit fixtures; it had previously inflated the December total by one.

Credit uses the submitted agent name and code, with a separate private agent
phone digest. Matching name/code or phone/code joins variants; shared code alone
does not merge people. Conflicting inviter claims for one guest/event withhold
credit. No phone, code, digest or underlying identity appears in board HTML.
The section states how many registrations have individual credit; missing
metadata does not invent a Captain or silently assign credit to a broker.

Existing signed Captains webhooks accept these explicit custom-data fields:
`amg_captains_agent_first`, `amg_captains_agent_last`,
`amg_captains_agent_phone`, `amg_captains_agent_code`, mapped respectively to
`{{contact.agent_first_name}}`, `{{contact.agent_last_name}}`,
`{{contact.agent_phone_number}}`, `{{contact.agent_code}}`.
The published original form and BOM booking-date workflows reuse their existing
intake action; no duplicated workflows, enrollments or texts are needed.
Incomplete name/code mappings remain uncredited. Manual or other RSVP sources
without these complete mappings must not be described as fully attributed.
New signed credit uses conditional writes and retains disagreement instead of
blindly replacing an inviter. Historical restoration creates only sidecars and
requires an empty target namespace before applying a reviewed plan.

Validation: 401 tests, TypeScript and production build passed. New coverage
checks monthly/pinned scope, Top 5, tied Captains, exact guest/event dedup,
conflicting credit, code reuse, name/phone variants, private identifiers,
concurrent sidecar writes, original SMS history preservation and fixture
exclusion. Desktop and 390px fictional UI reviews passed with no overflow.
Evidence lives outside the publication root under `../evidence/individual-*`.

## Daily individual leaderboards (December 17, 2026)

Each BOM date card now names that exact day's leading individual inviter and
invited count. Selecting a date opens **Top 5 inviters for this day**, using the
existing bubble cards and Captain hat for first place. Equal totals share rank
and Captain, with the existing five-person/alphabetical tie limit.

Daily rankings use the same exact-event deduplication and verified inviter credit
as the monthly board. Another event, another month, the baseshop guest filter or
the Invited/Attended baseshop switch cannot change a day's individual invitation
ranking. The section displays credit coverage and does not invent inviters for
missing or conflicting metadata. Monthly Top 5 remains monthly. Attendance still
requires an admin's recorded attendance, independently of SMS replies.

The website and embedded app read the same server-rendered board and refresh
path. This release changes no guest records, attendance, credit sidecars, SMS,
accounts or permissions and requires no app binary update. Validation covers
different leaders on different days, exact dedup, tied Captains, partial/conflicting
credit, filter boundaries, Top 5, private-field exclusion and unique heading IDs.
