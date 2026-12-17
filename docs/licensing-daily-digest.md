# Simi’s monthly licensing digest

Owner’s December 16 request: send a daily update at 9:00 AM America/New_York to `simiaji@amgfinancialagency.com` from AMG’s existing sender. Include **only people added to licensing that calendar month**, exclude people fully complete in all five licensing steps, and begin a fresh cohort on the 1st. Never delete or reset historical licensing records.

Source: private `amg_private.licensing_people` used by Communications. Monthly boundaries are calculated in Eastern Time, not UTC. Completion uses the same `licensing-progress/steps.js` logic as the admin UI, including exam-status fallbacks. Appointment alone does not substitute for completing all five steps. Each included person shows their current stage, completed steps, exam date/time if recorded, next action, blocker and follow-up date. No phone numbers, personal email addresses, or unrelated contact lists are included. An empty month receives a clear zero-person update rather than older people.

Established sender verified in Resend’s actual delivered November 29 iPad-instructions email: **Anointed Money Group <no-reply@auth.anointedmoneygroup.com>**. Resend email `01a227a0-2e6f-7522-91e4-5cbfda0057c8` was delivered to Simi. Its one-time key “AMG iPad instructions — temporary” was deleted. Do not rotate or reuse the separate AMG Supabase Auth key for this reporting integration. No Hover/DNS change is needed for the already verified sender.

## Activation

On December17 the owner explicitly approved a dedicated Resend send-only key restricted to `auth.anointedmoneygroup.com` and its secure Netlify storage. `AMG_LICENSING_RESEND_KEY` was saved as a protected secret in the existing site's production context only. The Auth key was not reused or changed. Activation requires the subsequent production deploy; its identity and delivery evidence are recorded in the handoff. Never place the credential in Git, local files, client bundles, automation prompts or logs.

Netlify function `licensing-daily-digest` checks the two UTC hours that can contain 9 AM Eastern. It admits only local hour 9, so daylight-saving changes do not shift delivery. The first attempt is at 9:00; transient retries are allowed within that hour. Scheduled functions are not public HTTP send endpoints. The recipient and sender are fixed in server code; no caller-provided recipient or template is accepted. Non-production runs, missing keys and other hours never send or query licensing people.

Private Blobs store `amg-licensing-digest-v1`, record `daily/YYYY-MM-DD`, reserves the first report payload before sending and retries the same frozen body with the Resend idempotency key `amg-simi-licensing/YYYY-MM-DD`. Provider deduplication covers the retry window. Accepted receipts retain only date, count, provider email ID and acceptance timestamp; the report body is removed. A provider rejection stops automatic retries and requires review. Database failures do not produce a misleading empty report. API acceptance is **not** a delivered claim; verify the corresponding Resend delivery event.

Paused device verification automation `3625b7ec-ae1c-4033-851e-fe391066d672` checks the first delivery at 9:05 Eastern after activation, does not send another report, and pauses itself after verified delivery. Its paused state does not establish that mail is active. The hosted schedule, once configured, runs without browser tabs or this laptop being open.

## Explicit immediate report

Communications → Licensing → **Email Simi’s monthly report** sends one current-month report now, outside the scheduled hour. The protected POST `/api/admin/licensing-report` accepts only `{action:"send"}` and requires same-origin JSON, a verified Supabase session and existing CRM administrator membership. Membership and actor identity are rechecked immediately before provider delivery and before returning its receipt. A caller cannot choose another recipient, sender, report body or month. Preview deployments never send.

Manual reports use a separate `manual/YYYY-MM-DD` reservation and `amg-simi-licensing/manual/YYYY-MM-DD` provider key. Repeated or uncertain attempts retain the frozen report rather than sending duplicates; they do not suppress the normal daily report. API acceptance remains distinct from actual Resend delivery. No licensed-person records or course answers are changed by reporting.

December17 read-only source: Edward Alexander is at step2/5(20%, exam booked but date absent); Ethiopia is at step1/5(0%). Tamunoibi Dabipi has all five steps complete and is excluded. Earlier-month records are excluded. Validation:408 repository tests, including manual deduplication, authorization revocation, cross-origin/recipient rejection and daily scheduling boundaries; TypeScript and build passed.

Validation covers Eastern month-boundary inclusion and monthly rollover, full-step exclusion, matching UI progress, missing exam dates, escaping, no contact-information leakage, empty-month reports, both EST/EDT, inactive keys/previews, fixed sender/recipient, repeat and overlapping attempts, uncertain-result frozen-payload retries, permanent rejections and database failure. The December 16 read-only snapshot contains three incomplete records added in December. A report preview is saved outside the published directory in the task evidence folder.

Provider references: [Resend idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys), [Netlify scheduled functions](https://docs.netlify.com/build/functions/scheduled-functions/).
