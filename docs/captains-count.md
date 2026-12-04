# Captains guest count

The private report is served from `https://anointedmoneygroup.com/captains` by the
`captains-report` Netlify function. The passcode is checked server-side; the
browser receives a signed, HTTP-only cookie valid for 12 hours. The report is
excluded from indexing and uses no shared static data file.

The count starts when the form connection is activated. It counts unique
HighLevel contact IDs, so submitting the same guest again does not increase
the total. The form choice in `AMG MDs` is shown as a team breakdown. An absent
or unrecognized choice is grouped under `UNASSIGNED`. No guest names or phone
numbers are copied into this count store; HighLevel retains the form details.

## Production setup

1. Add `AMG_CAPTAINS_REPORT_PASSCODE` as a secret, Functions-scoped variable
   on the `amg-wealth` Netlify project. Keep its value out of Git and logs.
2. Generate a different random value for `AMG_CAPTAINS_WEBHOOK_SECRET` and add
   it as a secret, Functions-scoped variable on the same project.
3. Deploy the site. Verify `/captains` prompts for a passcode and that wrong
   entries reveal no count.
4. In the Anointed Money Group HighLevel location, create a separate workflow
   triggered by **Form Submitted** for the existing **Captains System** form.
   Add a POST webhook to
   `https://anointedmoneygroup.com/api/captains-intake` with header
   `x-amg-captains-secret` set to the second secret. Map these JSON fields:

   | Key | Value |
   | --- | --- |
   | `form_id` | `9uaKMC8UAtKgK94B0fFk` |
   | `location_id` | `AtelQSh1fxukFliTx7sh` |
   | `id` | HighLevel Contact ID |
   | `amg_mds` | Contact custom field `AMG MDs` |

5. Test with an isolated fictional contact. The webhook should return
   `{"status":"added"}` on the first submission and
   `{"status":"already_counted"}` on a repeat. Verify the private report
   total changes once and the team breakdown matches the form choice.

This workflow only counts guests. It does not replace the existing Quo text
workflow or route records into the SOS spreadsheet. Those integrations have
separate verification and access requirements.
