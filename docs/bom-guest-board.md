# Agent BOM guest board

Agent link: https://anointedmoneygroup.com/bom-guests

The owner selected baseshop standings and the existing Captains team passcode on December 16, 2026. The page reuses the existing signed, HTTP-only Captains cookie and passcode. No new account, role, credential or database permission is granted. The admin tracker is unchanged.

The server renders a month selector, clickable event cards, exact-event guest lists, optional baseshop filtering and invited/attended leaderboards for the month and selected event. Ties share ranks; no team is announced as an attendance leader when everyone is at zero. Attended means the admin attendance record says attended, not that a text was confirmed.

Counts use tracked registrations. Exact private phone digests deduplicate a guest within one event; records without a phone digest retain their unique tracker identity. Matching names alone never merges people. Repeat visits on different event dates count once for each event in the monthly total. Conflicting baseshop credit becomes unassigned and is excluded from rankings, while remaining in guest totals. Explicit test flags and the known legacy Fictional Captains QA Date19B fixture are excluded from this agent view without deleting or changing records. Undated records are excluded from month totals and disclosed separately. Existing six-month retention is honored.

Read-only: no phone numbers, phone digests, private tracker IDs, invitation bodies, admin tools, SMS send, sync write or attendance write action is exposed. The board reads the same saved guest replies and attendance as Communications. Its external script refreshes the server-rendered view once per minute while visible and not editing a control. It does not retain private data in browser storage. Responses are private/no-store and noindex. Authentication and store failures withhold guest data. Production reads the strongly consistent production store; previews use an isolated deploy store.

The board uses `Referrer-Policy: same-origin` so browser login posts retain their origin. Other sites receive no referrer. Foreign and opaque (`null`) form origins remain rejected; the passcode and signed-cookie checks remain required.

Validation: authorization/expiry, correct passcode cookie, wrong passcode, request size/origin, month/event isolation, exact deduplication, tied rankings, attendance/confirmation separation, ambiguous credit, fixture/retention exclusion, escaping/private-field projection, current attendance reads and read-only method checks. Browser review exercised desktop and 390px phone layouts, event selection, baseshop filtering and attendance ranking.

The exact owner-only manual registration created for the December 19 SMS acceptance test is also excluded from agent standings (Jacob Fayad / ACE / December 19 / manual form). Its original admin tracker record, reply history and attendance remain unchanged. This exclusion does not apply to other dates or people.
