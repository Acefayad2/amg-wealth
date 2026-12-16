import { getDeployStore, getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/functions';
import { STORE_NAME } from './_shared/captains-count.mjs';
import { createBoardHandler } from './_shared/bom-board-page.mjs';
import { canonicalCaptainsRedirect } from './_shared/captains-route.mjs';

export default async function captainsReport(req: Request, context: Context) {
  if (req.method === 'GET') return canonicalCaptainsRedirect(req);
  return createBoardHandler({
    passcode: Netlify.env.get('AMG_CAPTAINS_REPORT_PASSCODE'),
    sessionSecret: Netlify.env.get('AMG_SESSION_SECRET'),
    getStore: () => context.deploy.context === 'production'
      ? getStore({ name: STORE_NAME, consistency: 'strong' })
      : getDeployStore(STORE_NAME),
  })(req);
}

export const config: Config = {
  path: '/captains',
  method: ['GET', 'POST'],
  rateLimit: { action: 'rate_limit', aggregateBy: 'ip', windowSize: 60, windowLimit: 30 },
};
