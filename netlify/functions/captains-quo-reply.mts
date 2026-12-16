import { getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/functions';
import { createIncomingReplySync } from './_shared/captains-sync.mjs';
import { quoRequest } from '../../integrations/quo-rate-limit.mjs';
import { createQuoReplyHandler, STORE_NAME } from './_shared/captains-count.mjs';

export default async function captainsQuoReply(req: Request, context: Context) {
  return createQuoReplyHandler({
    webhookKey: Netlify.env.get('AMG_QUO_WEBHOOK_KEY'),
    sessionSecret: Netlify.env.get('AMG_SESSION_SECRET'),
    phoneNumberId: Netlify.env.get('QUO_PHONE_NUMBER_ID'),
    onVerifiedMessage: createIncomingReplySync({
      apiKey: Netlify.env.get('QUO_API_KEY'),
      phoneNumberId: Netlify.env.get('QUO_PHONE_NUMBER_ID'),
      fromNumber: Netlify.env.get('QUO_FROM_NUMBER'),
      sessionSecret: Netlify.env.get('AMG_SESSION_SECRET'),
      request: quoRequest,
    }),
    getStore: () => getStore({ name: STORE_NAME, consistency: 'strong' }),
    production: context.deploy.context === 'production',
  })(req);
}

export const config: Config = { path: '/api/captains-quo-reply', method: 'POST' };
