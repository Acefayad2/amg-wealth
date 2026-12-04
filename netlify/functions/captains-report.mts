import { getStore } from '@netlify/blobs';
import type { Config } from '@netlify/functions';
import { createReportHandler, STORE_NAME } from './_shared/captains-count.mjs';

export default async function captainsReport(req: Request) {
  return createReportHandler({
    passcode: Netlify.env.get('AMG_CAPTAINS_REPORT_PASSCODE'),
    sessionSecret: Netlify.env.get('AMG_SESSION_SECRET'),
    getStore: () => getStore({ name: STORE_NAME, consistency: 'strong' }),
  })(req);
}

export const config: Config = {
  path: '/captains',
  method: ['GET', 'POST'],
  rateLimit: { action: 'rate_limit', aggregateBy: 'ip', windowSize: 60, windowLimit: 30 },
};
