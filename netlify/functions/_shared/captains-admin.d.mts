export function createAdminCaptainsHandler(options: {
  authenticate: (req: Request) => Promise<{ id: string }>;
  getStore: () => unknown;
  upsertContact: null | ((guest: { name: string; phone: string; eventDate: string; team: string }) => Promise<{ id: string }>);
  sessionSecret?: string;
  now?: () => number;
}): (req: Request) => Promise<Response>;
export function purgeExpiredGuests(options: { getStore: () => unknown; now?: () => number }): Promise<{ deleted: number }>;
export function createHighLevelContactWriter(options: { token?: string; fetcher?: typeof fetch }): null | ((guest: { name: string; phone: string; eventDate: string; team: string }) => Promise<{ id: string }>);
