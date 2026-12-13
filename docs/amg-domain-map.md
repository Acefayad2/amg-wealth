# AMG domain map

Public AMG links should use `https://anointedmoneygroup.com` and its paths. This repo owns the main website, `/admin/`, `/captains/`, `/phone-zone/`, `/practice/`, and the app information and verification pages under `/app/`.

| Surface | Current public address | Status |
| --- | --- | --- |
| Main website and AMG Communications | `https://anointedmoneygroup.com/` | Canonical |
| Netlify fallback for the main website | `https://anointedmoneygroup.netlify.app/` | Live fallback; use only when the custom domain is unavailable |
| Captains Tracker | `https://anointedmoneygroup.com/captains/` | Canonical |
| App information, support, privacy, verification | `https://anointedmoneygroup.com/app/` | Canonical |
| Agent portal and guest form | `https://agents.anointedmoneygroup.com/` | Existing AMG subdomain; separate HighLevel service |
| iPhone and browser app | `https://amg-app.netlify.app/` | Migration required: the TestFlight shell loads this origin; `/app/` currently serves a different page |
| Old matchup and exam sites | Netlify site URLs | Already redirect to main-domain routes; retain redirects for existing links |

The app cannot be relabeled by replacing links alone. Move its Next.js routes, assets, API endpoints, authentication callbacks, and Capacitor URL to a distinct main-domain path (proposed `/workspace/`), test sign-in and account recovery, then update the website's app links and TestFlight build. Only after the new build is available should the old app host redirect. Update Supabase Auth redirect allowlists and any external webhook URLs as part of that migration.

Netlify uses `.netlify.app` for site URLs. The former `amg-wealth.netlify.app` hostname now returns 404 after the site rename. Keep deployment and preview URLs internal; do not put them in public-facing links.
