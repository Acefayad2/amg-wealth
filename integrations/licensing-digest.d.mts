export const DIGEST_STORE: string;
export function createLicensingDigestJob(options: {
  getPeople: (now: string) => Promise<any[]>;
  getStore: () => any;
  apiKey?: string;
  production?: boolean;
  manual?: boolean;
  send?: typeof fetch;
  now?: () => number;
}): () => Promise<any>;
