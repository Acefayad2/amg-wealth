import { getDeployStore, getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/functions';
import { createAdminCaptainsHandler } from './_shared/captains-admin.mjs';
import { STORE_NAME } from './_shared/captains-count.mjs';
import { getInquiryPool } from './_shared/inquiry-db.mjs';
import { getAuthenticatedUser } from './_shared/supabase.mjs';
import { createCaptainsSync } from './_shared/captains-sync.mjs';
import { quoRequest } from '../../integrations/quo-rate-limit.mjs';

export default async function adminCaptains(req: Request, context: Context) {
  const handler = createAdminCaptainsHandler({
    authenticate: async request => {
      const { user } = await getAuthenticatedUser(request);
      const { rows } = await getInquiryPool().query('SELECT 1 FROM amg_private.crm_admins WHERE user_id = $1', [user.id]);
      if (rows.length !== 1) throw Object.assign(new Error('AMG Communications admin access required.'), { status: 403 });
      if (request.method === 'POST' && new URL(request.url).origin !== request.headers.get('origin')) throw Object.assign(new Error('Invalid request origin.'), { status: 403 });
      return user;
    },
    getStore: () => context.deploy.context === 'production' ? getStore({ name: STORE_NAME, consistency: 'strong' }) : getDeployStore(STORE_NAME),
    syncReplies: context.deploy.context === 'production' ? createCaptainsSync({
      apiKey: Netlify.env.get('QUO_API_KEY'),
      phoneNumberId: Netlify.env.get('QUO_PHONE_NUMBER_ID'),
      fromNumber: Netlify.env.get('QUO_FROM_NUMBER'),
      sessionSecret: Netlify.env.get('AMG_SESSION_SECRET'),
      request: quoRequest,
    }) : undefined,
  });
  return handler(req);
}

export const config: Config = { path: '/api/admin/captains', method: ['GET', 'POST'], rateLimit: { action: 'rate_limit', aggregateBy: 'ip', windowSize: 60, windowLimit: 60 } };
