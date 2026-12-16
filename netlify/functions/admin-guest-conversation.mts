import { getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/functions';
import { getAuthenticatedUser } from './_shared/supabase.mts';
import { getPool } from './_shared/db.mts';
import { STORE_NAME, phoneHash } from './_shared/captains-count.mjs';
import { createGuestConversationHandler } from './_shared/guest-conversation.mjs';
import { quoRequest } from '../../integrations/quo-rate-limit.mjs';

export default async function guestConversation(req: Request, context: Context) {
  const secret = Netlify.env.get('AMG_SESSION_SECRET');
  return createGuestConversationHandler({
    authenticate: async request => {
      const { user } = await getAuthenticatedUser(request);
      const { rows } = await getPool().query('SELECT 1 FROM amg_private.crm_admins WHERE user_id=$1', [user.id]);
      if (rows.length !== 1) throw Object.assign(new Error('AMG Communications admin access required.'), { status: 403 });
      return user;
    },
    getStore: () => getStore({ name: STORE_NAME, consistency: 'strong' }),
    findPhone: async hash => {
      if (!secret) return null;
      const { rows } = await getPool().query('SELECT phone FROM amg_private.crm_contacts');
      const phones = [...new Set(rows.filter(row => phoneHash(secret, row.phone) === hash).map(row => row.phone))];
      return phones.length === 1 ? phones[0] : null;
    },
    findContact: async phone => {
      const { rows } = await getPool().query('SELECT id,consent_status FROM amg_private.crm_contacts WHERE phone=$1', [phone]);
      return rows.length === 1 ? rows[0] : null;
    },
    sendStatus: async (key, actor, contact, phone) => {
      const { rows } = await getPool().query(`SELECT m.status,
        count(*) FILTER (WHERE r.status='sending')::int AS uncertain,
        count(*) FILTER (WHERE r.status='scheduled')::int AS pending
        FROM amg_private.crm_messages m JOIN amg_private.crm_message_recipients r ON r.message_id=m.id
        WHERE m.idempotency_key=$1 AND m.created_by=$2 AND m.target_type='individual'
          AND m.target_id=$3 AND r.phone_snapshot=$4 GROUP BY m.id`, [key, actor, contact, phone]);
      return rows[0] || null;
    },
    apiKey: Netlify.env.get('QUO_API_KEY'), phoneNumberId: Netlify.env.get('QUO_PHONE_NUMBER_ID'), sessionSecret: secret,
    request: quoRequest, production: context.deploy.context === 'production',
  })(req);
}
export const config: Config = { path: '/api/admin/guest-conversation', method: ['GET'], rateLimit: { action: 'rate_limit', aggregateBy: 'ip', windowSize: 60, windowLimit: 40 } };
