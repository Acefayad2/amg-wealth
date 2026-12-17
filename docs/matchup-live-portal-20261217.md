# Same live Matchup Portal inside AMG App

The recorded original URL is https://amg-matchup-portal.netlify.app. Netlify site fadfc011-1121-421a-858c-613df8081271 deploy6af37f71f8c07b37aa3c464f retired that signup page on November10 and forwards to https://anointedmoneygroup.com/matchups/. This canonical portal remains the app's live source through its existing GET/HEAD-only same-origin proxy.

Removed the app-only body flag and visual overrides that hid portal branding and changed card sizing, spacing and content padding. The canonical portal page component and shared theme are unchanged. The app companion removes its duplicate heading/subtitle; the portal owns its interface. No rollback to an earlier app recreation, new booking form or copied independent portal is introduced.

Existing shared Supabase cookie login, server CFT approval, exact owned-trainer filtering, agent/contact prefills, fixed Google authorization targets and verified booking receipts remain unchanged. No credentials or account cookies are forwarded upstream. App changes require a full Next/Netlify adapter deployment; the portal export is published to the existing website site.

Validation:28 portal tests, portal TypeScript/export;11 app entry/proxy/receipt tests and full Next build with18 confirmation gates. Local390px real SDK/store fixture showed the portal header and same shared styling, no overflow, approved CFT workspace without another password and no foreign trainer. No production booking, availability or message writes.
