# Matchup Portal integration with AMG App

The public website remains the full portal with its original login and local-session behavior. Only when these same static screens are served on AMG App's exact production/preview origin do they use the app's normal Supabase cookie session. No auth tokens are sent through frame messages or stored in a new storage location. Server-side role, organization and trainer approval boundaries remain authoritative.

The embedded Agent form accepts contact/agent prefills from its same-origin parent window only, preserving explicit unchecked SMS choices. After a server-confirmed booking it reports the original booking reference to the parent. The app rechecks the reference with the backend before saving the calendar receipt. No draft or uncertain booking is reported as a confirmed receipt.

Google consent cannot run inside an iframe. Embedded calendar authorization requests a URL without navigating the frame; AMG opens only the fixed Supabase/Google authorization endpoints in the system browser. A transient, nonpersistent authorization client retains the portal's existing implicit callback on the main website, and the callback verifies the expected trainer account before saving provider access. Returning to the app reloads the workspace to read saved calendar status. No provider permissions, credentials or calendar records were changed while preparing this release; a real provider consent step still requires the account holder.

Validation: 28 portal tests, TypeScript, Next 16.4.5 optimized export, and 8 existing site/booking no-send tests. Browser/iOS evidence is recorded in the AMG App release companion.
