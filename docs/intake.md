# AMG insurance intake

The unlisted route `/intake/` reproduces all 279 fields in the supplied ten-page
`Empty intake form 4.pdf` as a guided form. It inherits the CFT flow's Manrope /
Bodoni typography, cream surfaces, forest actions and gold progress treatment.
It is a separate static application: it does not sign up users, book a CFT,
read account sessions, send messages or submit an insurance application.

The owner selected **fill online and download a completed PDF** on December 3,
2026. Answers live only in the current page's memory. There is no backend,
analytics, cookies, browser persistence or submission endpoint. A restrictive
CSP blocks connections and native form submission. Page exit clears the form,
including when returning from the browser's back/forward cache. A refresh loses
undownloaded work, which the page states before starting.

PDF generation is local using pdf-lib, fontkit and an OFL-licensed static Noto
Sans font. The heavy PDF code loads only when Download PDF is chosen. The
initial form code and schema are approximately 42 KB before HTTP compression.
The PDF is reflowed with AMG branding; it is not the original paper layout.
All source fields are represented, with conditional children/other owner/payer
steps and explicit Yes/No choices. Hidden stale explanations and inapplicable
relationships are excluded from export. Unanswered questions say “Not answered”
and are not treated as No. Beneficiary groups validate independently to 100%.
Typed signatures require explicit declaration acknowledgement before export;
the page never signs or submits a carrier application.

The route is omitted from navigation/sitemaps and carries HTML and HTTP noindex
directives, no-store and no-referrer headers. Unlisted is not password protection:
anyone with the URL can open the blank form. Completed PDFs contain sensitive
information and should be kept and shared securely by the person downloading.

## Build and checks

- `npm run build:intake` regenerates `intake/dist/` from local source.
- `npm run build` includes this build after the existing admin bundle build.
- `node --test tests/intake.test.mjs` checks field coverage, conditional stale
  data exclusion, distinct beneficiary totals, private review masking, real PDF
  generation and the absence of transmission/persistence code.
- Full baseline: 295 tests and TypeScript check pass.
- Browser checked at desktop and 390px phone width, without horizontal overflow.
  Fictional values survived forward/back/edit/review and a real PDF downloaded
  from both localhost and a hosted preview, with no browser errors. PDF rendering
  was inspected after replacing a variable font with a static font.
- Preview `6b112f61cfd1f2f0aa4cce5f` preserves homepage, Matchup, CFT and shared
  course CSS byte-for-byte against the current production deploy. All 14 Netlify
  functions, the existing scheduler and the course edge function remain present.

Source font: https://github.com/notofonts/noto-fonts/tree/main/hinted/ttf/NotoSans
License: `intake/FONT-LICENSE.txt`.
