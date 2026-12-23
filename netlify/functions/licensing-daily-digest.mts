import { getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/functions';
import { getBigEventTravelResponses, getLicensingDigestPeople } from './_shared/licensing-digest-data.mts';
import { createLicensingDigestJob, DIGEST_STORE } from '../../integrations/licensing-digest.mjs';

export default async function licensingDailyDigest(_request: Request, context: Context) {
  const run = createLicensingDigestJob({
    production: context.deploy.context === 'production',
    apiKey: Netlify.env.get('AMG_LICENSING_RESEND_KEY'),
    getStore: () => getStore({ name: DIGEST_STORE, consistency: 'strong' }),
    getPeople: getLicensingDigestPeople,
    getTravelResponses: getBigEventTravelResponses,
  });
  const result = await run();
  console.log(JSON.stringify({ licensingDigest: result }));
  return Response.json(result, { headers: { 'cache-control': 'private, no-store' } });
}

// Netlify schedules in UTC. The job admits only the 9 AM New York hour,
// handling EST/EDT and safe transient retries without a second daily email.
export const config: Config = { schedule: '0,10,20,30,40,50 13,14 * * *' };
