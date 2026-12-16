import { getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/functions';
import { getInquiryPool } from './_shared/inquiry-db.mts';
import { createLicensingDigestJob, DIGEST_STORE } from '../../integrations/licensing-digest.mjs';

export default async function licensingDailyDigest(_request: Request, context: Context) {
  const run = createLicensingDigestJob({
    production: context.deploy.context === 'production',
    apiKey: Netlify.env.get('AMG_LICENSING_RESEND_KEY'),
    getStore: () => getStore({ name: DIGEST_STORE, consistency: 'strong' }),
    getPeople: async now => {
      const { rows } = await getInquiryPool().query(`SELECT id, full_name AS name, track,
        exam_date::text AS exam_date, exam_time::text AS exam_time, exam_status, tasks,
        blocker, next_action, follow_up_date::text AS follow_up_date, created_at
        FROM amg_private.licensing_people
        WHERE created_at >= (date_trunc('month', $1::timestamptz AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York')
          AND created_at < ((date_trunc('month', $1::timestamptz AT TIME ZONE 'America/New_York') + interval '1 month') AT TIME ZONE 'America/New_York')
        ORDER BY full_name, id`, [now]);
      return rows;
    },
  });
  const result = await run();
  console.log(JSON.stringify({ licensingDigest: result }));
  return Response.json(result, { headers: { 'cache-control': 'private, no-store' } });
}

// Netlify schedules in UTC. The job admits only the 9 AM New York hour,
// handling EST/EDT and safe transient retries without a second daily email.
export const config: Config = { schedule: '0,10,20,30,40,50 13,14 * * *' };
