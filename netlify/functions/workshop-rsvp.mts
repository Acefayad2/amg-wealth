import { getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/functions';
import { STORE_NAME } from './_shared/captains-count.mjs';
import { createWorkshopRsvpHandler } from './_shared/workshop-rsvp.mjs';

export default async function workshopRsvp(request: Request, context: Context) {
  const team = context.params.team;
  if (team !== 'ACE' && team !== 'CWG') return new Response(null, { status: 404 });
  return createWorkshopRsvpHandler({
    getStore: () => getStore({ name: STORE_NAME, consistency: 'strong' }),
    sessionSecret: Netlify.env.get('AMG_SESSION_SECRET'),
    highLevelToken: Netlify.env.get('AMG_HIGHLEVEL_CONTACTS_TOKEN'),
    phpFieldId: Netlify.env.get('AMG_HIGHLEVEL_PHP_CODE_FIELD_ID'),
    production: context.deploy.context === 'production',
  })(request, team);
}

export const config: Config = { path: '/api/workshop-rsvp/:team', method: 'POST' };
