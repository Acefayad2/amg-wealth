# AMG domain map

Public AMG links should use `https://anointedmoneygroup.com` and its paths. This repo owns the main website, `/admin/`, `/captains/`, `/phone-zone/`, `/practice/`, and the app information and support pages under `/app/`.

| Surface | Current public address | Status |
| --- | --- | --- |
| Main website and AMG Communications | `https://anointedmoneygroup.com/` | Canonical |
| Netlify fallback for the main website | `https://anointedmoneygroup.netlify.app/` | Live fallback; use only when the custom domain is unavailable |
| Captains Tracker | `https://anointedmoneygroup.com/captains/` | Canonical |
| App information, support, privacy | `https://anointedmoneygroup.com/app/` | Canonical |
| Agent portal and guest form | `https://agents.anointedmoneygroup.com/` | Existing AMG subdomain; separate HighLevel service |
| iPhone and browser app | `https://anointedmoneygroup.com/workspace/` | Release prepared in app PR #53 and website PR #85; current TestFlight builds still load the old app host |
| Old matchup and exam sites | Netlify site URLs | Already redirect to main-domain routes; retain redirects for existing links |

The signed-in app is being prepared at `/workspace/` in coordinated app and website pull requests. The paired previews served the login, asset, and course routes, and both main-domain and fallback auth callback routes returned to the intended origin. Preview authentication is not configured, so live sign-in and recovery require production verification. Update Supabase Auth redirect allowlists for the main-domain and fallback callback, practice callback, and password-reset paths, retaining the old callback entries during the transition. Deploy the app's Supabase Edge Function CORS updates before redirecting users to the new domain. Release a TestFlight build that opens `/workspace/` before retiring the old app host. Existing HighLevel webhook URLs must continue to resolve throughout the migration.

Netlify uses `.netlify.app` for site URLs. The former `amg-wealth.netlify.app` hostname now returns 404 after the site rename. Keep deployment and preview URLs internal; do not put them in public-facing links.
