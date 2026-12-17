# Matchup entry and normal form — December 16, 2026

Every app launch, including old quick-book query links, starts at the regular Agent / CFT-MD choice page. Agent entry now uses one grouped, mobile-friendly form. App identity and owned-contact prefills remain parent-verified. CFT entry reuses the existing shared Supabase session and retains server approval and own-trainer filtering; no roles, grants or credentials changed.

Acceptance: portal TypeScript, 28 tests and static export; website 401 tests, TypeScript and build; app entry/proxy/receipt 11 tests and full Next build including 18 confirmation gates passed. Browser fixture at 320px/390px had no horizontal overflow, 16px form controls, both entry options, normal validation, matching and explicit pending-booking confirmation. Fixture booking recorded distinct agent/client numbers, one request UUID, both optional text permissions false. No real booking or SMS was created.

Approved fixture CFT opened without a password and withheld a deliberately returned foreign trainer. Pending application stayed on approval screen; ordinary agent had no trainer workspace. Fictional local fixture and logs remain outside the publication root. Physical TestFlight device not used.
