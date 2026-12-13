# AMG domain map

Public AMG links should use `https://anointedmoneygroup.com` and its paths. This repo owns the main website, `/admin/`, `/captains/`, `/phone-zone/`, `/practice/`, and the app information and support pages under `/app/`.

| Surface | Current public address | Status |
| --- | --- | --- |
| Main website and AMG Communications | `https://anointedmoneygroup.com/` | Canonical |
| Netlify fallback for the main website | `https://anointedmoneygroup.netlify.app/` | Live fallback; use only when the custom domain is unavailable |
| Captains Tracker | `https://anointedmoneygroup.com/captains/` | Canonical |
| App information, support, privacy | `https://anointedmoneygroup.com/app/` | Canonical |
| Agent portal and guest form | `https://agents.anointedmoneygroup.com/` | Existing AMG subdomain; separate HighLevel service |
| iPhone and browser app | `https://amg-app.netlify.app/` | Migration required: the TestFlight shell loads this origin; `/app/` currently serves a different page |
| Old matchup and exam sites | Netlify site URLs | Already redirect to main-domain routes; retain redirects for existing links |

The signed-in app is being prepared at `/workspace/` in coordinated app and website pull requests. Verify the proxied Next.js routes, assets, API endpoints, sign-in, password recovery, and licensing course before merging. Update Supabase Auth redirect allowlists for the main-domain callback, practice callback, and password-reset paths, retaining the old callback entries during the transition. Release a TestFlight build that opens `/workspace/` before retiring the old app host. Existing HighLevel webhook URLs must continue to resolve throughout the migration.

Netlify uses `.netlify.app` for site URLs. The former `amg-wealth.netlify.app` hostname now returns 404 after the site rename. Keep deployment and preview URLs internal; do not put them in public-facing links.
