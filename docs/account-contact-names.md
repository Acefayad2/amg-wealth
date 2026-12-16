# Automatic AMG account contact names

The owner requested phone-only contact labels to resolve to an AMG account name in both AMG Communications and Quo, including future signups. Source: `public.amg_app_profiles` joined to live, unbanned `auth.users`; this is the real app account table, not the separate legacy `profiles` or CFT workspace. Test accounts, missing names, generic default names, invalid US phones, and phone numbers shared by multiple accounts are excluded.

A Netlify scheduled function queues a signed background job every five minutes. It reuses the existing AMG session secret and Quo API credential; there is no new billable project, DNS change, or credential rotation. Production-only execution and purpose-specific signed internal requests prevent public calls from running the worker. A Postgres transaction advisory lock prevents overlapping runs even through the transaction pooler.

For existing Communications contacts, only a blank/phone-only name or a previously managed unchanged name is updated. The phone, consent, groups, and other fields stay intact. The update checks the captured timestamp and name so a concurrent manual edit wins. New accounts are not automatically opted into messages or added to CRM audiences.

Quo contact lookup completes all pages and reads contact phone properties before determining absence. Existing custom labels and shared/multiple-number contacts are preserved. New contacts use a deterministic external account/phone reference so interrupted creation can recover without blindly creating another record. Name-only PATCH uses the current versioned API and never replaces emails, phone properties, or custom fields. A new phone is attached only to a contact created for that exact account reference; a manually edited existing phone is preserved.

The private `amg-account-name-sync-v1` Blobs store tracks only matched AMG account links, last managed names, and aggregate worker status. If an account is retired, disabled, has a changed phone, or becomes ambiguous, an old automatically managed name is cleared only when the actual contact still contains that exact last-managed name. Contact records and numbers are never deleted.

This worker never sends texts, invitations, emails, or changes access. Quo's API does not document a conditional-name PATCH; the worker refreshes the contact and phones immediately before a name-only update. CRM updates have an explicit timestamp/name guard.

Validation: 340 repository tests, TypeScript check and production build. Meaningful cases cover exact/ambiguous phone matching, generic-name exclusion, custom labels, separate phone-property attachment, incomplete provider pagination, partial creation recovery, repeat-run idempotency, edited provider phones, concurrent CRM changes, and job-lock/signature boundaries. Live deployment and initial-run verification are required before calling the sync active.
