# Shared app session and attendance safety

The existing Communications workspace can be embedded through AMG app's narrow `/communications/` proxy. It is the original admin page and private APIs, not a second data store. On approved AMG app production/immutable-review hosts only, the page uses the same Supabase SSR cookie client as the app. Standalone website sign-in keeps its existing storage behavior. Original CRM admin authorization remains mandatory.

`GET /api/admin/access` verifies the existing Bearer identity and exact `amg_private.crm_admins` membership. It returns only `{communications:true,userId}` to an existing admin and denies other accounts. No account roles, grants or secrets change. The iframe has no token URL/message bridge. The website continues denying external framing; the app's proxy applies same-origin framing only to the original workspace it serves.

Phone navigation uses two columns, expandable contacts/search, 16px form inputs and compact embedded chrome. Existing guest conversations, consent controls, contact editing and message scheduling remain available. Mobile visibility changes do not enable dispatch or send anything.

Attendance listing now includes `attendanceAt`. `set_attendance` requires the displayed `expectedAttendance`, `expectedAttendanceAt` and `expectedEventDate`; absent/old snapshots fail 409. The handler rechecks the admin and exact guest/event, compares the existing record and uses Netlify Blobs `onlyIfNew`/`onlyIfMatch`. It never blindly overwrites a newer attendance record. Old cached clients must reload before saving. After a save or conflict the UI reads current records without replaying the write; account retirement withholds pending private results. A denied refresh removes the private guest list.

Tests cover stale and concurrent writes, changed event dates, revoked membership, original guest board attendance totals, access denial and existing Communications regressions. Local mobile browser review used fictional memory-only data and sent no SMS. Hosted attendance acceptance, simulator review and deployment IDs belong in the release evidence/handoff.
