import { getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/functions';
import { createQuoReplyHandler, STORE_NAME } from './_shared/captains-count.mjs';

export default async function captainsQuoReply(req: Request, context: Context) {
  return createQuoReplyHandler({
    webhookKey: Netlify.env.get('AMG_QUO_WEBHOOK_KEY'),
    sessionSecret: Netlify.env.get('AMG_SESSION_SECRET'),
    phoneNumberId: Netlify.env.get('QUO_PHONE_NUMBER_ID'),
    getStore: () => getStore({ name: STORE_NAME, consistency: 'strong' }),
    production: context.deploy.context === 'production',
  })(req);
}

export const config: Config = { path: '/api/captains-quo-reply', method: 'POST' };
