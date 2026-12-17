import { getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/functions';
import { getAuthenticatedUser } from './_shared/supabase.mts';
import { getInquiryPool } from './_shared/inquiry-db.mts';
import { getLicensingDigestPeople } from './_shared/licensing-digest-data.mts';
import { createLicensingReportHandler } from './_shared/licensing-report-admin.mjs';
import { createLicensingDigestJob, DIGEST_STORE } from '../../integrations/licensing-digest.mjs';

export default async function licensingReport(request: Request, context: Context) {
  return createLicensingReportHandler({
    authenticate: async req => {
      const { user } = await getAuthenticatedUser(req);
      const { rows } = await getInquiryPool().query('SELECT 1 FROM amg_private.crm_admins WHERE user_id=$1', [user.id]);
      if (rows.length !== 1) throw Object.assign(new Error('AMG administrator access required.'), { status: 403 });
      return user;
    },
    sendReport: verify => createLicensingDigestJob({
      production: context.deploy.context === 'production', manual: true,
      apiKey: Netlify.env.get('AMG_LICENSING_RESEND_KEY'),
      getStore: () => getStore({ name: DIGEST_STORE, consistency: 'strong' }),
      getPeople: getLicensingDigestPeople,
      send: async (...args: Parameters<typeof fetch>) => { await verify(); return fetch(...args); },
    })(),
  })(request);
}
export const config: Config = { path: '/api/admin/licensing-report', method: ['POST'], rateLimit: { action: 'rate_limit', aggregateBy: 'ip', windowSize: 60, windowLimit: 5 } };
