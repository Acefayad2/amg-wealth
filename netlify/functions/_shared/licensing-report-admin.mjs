const headers = { 'cache-control': 'private, no-store', 'content-type': 'application/json; charset=utf-8' };
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers });
export function createLicensingReportHandler({ authenticate, sendReport }) {
  return async request => {
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { ...headers, allow: 'POST' } });
    try {
      if (request.headers.get('origin') !== new URL(request.url).origin) return json({ error: 'Invalid request origin.' }, 403);
      const actor = await authenticate(request);
      if (!actor?.id) return json({ error: 'Sign in required.' }, 401);
      if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) return json({ error: 'JSON required.' }, 415);
      const text = await request.text();
      if (text.length > 1000) return json({ error: 'Request too large.' }, 413);
      let body; try { body = JSON.parse(text); } catch { return json({ error: 'Invalid request.' }, 400); }
      if (!body || body.action !== 'send' || Object.keys(body).length !== 1) return json({ error: 'Only the fixed monthly report can be sent.' }, 400);
      const verify = async () => {
        const current = await authenticate(request);
        if (current?.id !== actor.id) throw Object.assign(new Error('Sign in again.'), { status: 403 });
      };
      const result = await sendReport(verify);
      await verify();
      const errors = { not_configured: 'AMG report email is not configured.', read_failed: 'Licensing records could not be read. No empty report was sent.', preview_disabled: 'Email sending is disabled on previews.', needs_review: 'Email sending needs administrator review.' };
      if (errors[result.status]) return json({ ...result, error: errors[result.status] }, 503);
      return json(result, result.status === 'retry_pending' ? 202 : 200);
    } catch (error) {
      const status = [401,403].includes(error?.status) ? error.status : 503;
      return json({ error: status === 401 ? 'Sign in required.' : status === 403 ? 'AMG administrator access required.' : 'Report delivery could not be confirmed. Check its saved status before trying again.' }, status);
    }
  };
}
