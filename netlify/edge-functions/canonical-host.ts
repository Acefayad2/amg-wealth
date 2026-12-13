const legacyHosts = new Set(['amg-wealth.netlify.app', 'main--amg-wealth.netlify.app']);

export default function canonicalHost(request: Request, context: { next: () => Promise<Response> }) {
  const url = new URL(request.url);
  if (!legacyHosts.has(url.hostname)) return context.next();

  url.protocol = 'https:';
  url.hostname = 'anointedmoneygroup.com';
  url.port = '';
  return Response.redirect(url, 308);
}

export const config = { path: '/*' };
