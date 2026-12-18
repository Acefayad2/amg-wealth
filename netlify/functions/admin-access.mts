import type { Config } from '@netlify/functions';
import { getAuthenticatedUser } from './_shared/supabase.mts';
import { getInquiryPool } from './_shared/inquiry-db.mts';

export default async function adminAccess(req: Request) {
  const headers = { 'cache-control': 'private, no-store' };
  if (req.method !== 'GET') return new Response(null, { status: 405, headers });
  try {
    const { user } = await getAuthenticatedUser(req);
    const { rows } = await getInquiryPool().query('SELECT 1 FROM amg_private.crm_admins WHERE user_id=$1', [user.id]);
    if (rows.length !== 1) return Response.json({ communications: false }, { status: 403, headers });
    return Response.json({ communications: true, userId: user.id }, { headers });
  } catch (error) {
    const status = Number((error as {status?:number})?.status) === 401 ? 401 : 503;
    return Response.json({ communications: false }, { status, headers });
  }
}
export const config: Config = { path: '/api/admin/access', method: ['GET'] };
