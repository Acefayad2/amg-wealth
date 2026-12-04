import { getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/functions';
import { createBookingStatusHandler, STORE_NAME } from './_shared/captains-count.mjs';

export default async function captainsBookingStatus(req: Request, context: Context) {
  return createBookingStatusHandler({
    webhookSecret: Netlify.env.get('AMG_BOOKING_STATUS_SECRET'),
    sessionSecret: Netlify.env.get('AMG_SESSION_SECRET'),
    getStore: () => getStore({ name: STORE_NAME, consistency: 'strong' }),
    production: context.deploy.context === 'production',
  })(req);
}

export const config: Config = { path: '/api/captains-booking-status', method: 'POST' };
