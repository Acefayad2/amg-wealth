import { getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/functions';
import { createIntakeHandler, STORE_NAME } from './_shared/captains-count.mjs';

export default async function captainsIntake(req: Request, context: Context) {
  return createIntakeHandler({
    webhookSecret: Netlify.env.get('AMG_CAPTAINS_WEBHOOK_SECRET'),
    sessionSecret: Netlify.env.get('AMG_SESSION_SECRET'),
    getStore: () => getStore({ name: STORE_NAME, consistency: 'strong' }),
    production: context.deploy.context === 'production',
  })(req);
}

export const config: Config = { path: '/api/captains-intake', method: 'POST' };
