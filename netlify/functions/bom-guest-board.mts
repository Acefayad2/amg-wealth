import { getDeployStore, getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/functions';
import { createBoardHandler } from './_shared/bom-board-page.mjs';
import { STORE_NAME } from './_shared/captains-count.mjs';

export default async function bomGuestBoard(req: Request, context: Context) {
  return createBoardHandler({
    passcode: Netlify.env.get('AMG_CAPTAINS_REPORT_PASSCODE'),
    sessionSecret: Netlify.env.get('AMG_SESSION_SECRET'),
    getStore: () => context.deploy.context === 'production'
      ? getStore({ name: STORE_NAME, consistency: 'strong' })
      : getDeployStore(STORE_NAME),
  })(req);
}

export const config: Config = {
  path: ['/bom-guests', '/bom-guests/'], method: ['GET', 'POST'],
  rateLimit: { action: 'rate_limit', aggregateBy: 'ip', windowSize: 60, windowLimit: 30 },
};
