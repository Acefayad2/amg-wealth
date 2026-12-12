import { getStore } from '@netlify/blobs';
import type { Config } from '@netlify/functions';
import { purgeExpiredGuests } from './_shared/captains-admin.mjs';
import { STORE_NAME } from './_shared/captains-count.mjs';

export default async function captainsRetention() {
  await purgeExpiredGuests({ getStore: () => getStore({ name: STORE_NAME, consistency: 'strong' }) });
}

export const config: Config = { schedule: '0 7 * * *' };
