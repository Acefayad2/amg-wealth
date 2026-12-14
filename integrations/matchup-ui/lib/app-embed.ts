export function isAmgAppHost(host: string) {
  return /^(?:(?:deploy-preview-\d+|[a-f0-9]{24})--)?amg-app\.netlify\.app$/.test(host);
}

export function embeddedInAmg() {
  return typeof window !== "undefined" && window.parent !== window && isAmgAppHost(window.location.hostname);
}

export function notifyAmg(message: Record<string, unknown>) {
  if (embeddedInAmg()) window.parent.postMessage(message, window.location.origin);
}
