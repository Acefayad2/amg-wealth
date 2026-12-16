export function createAdminCaptainsHandler(options: {
  authenticate: (req: Request) => Promise<{ id: string }>;
  getStore: () => unknown;
  syncReplies?: (options: { store: unknown; eventDate: unknown }) => Promise<unknown>;
  now?: () => number;
}): (req: Request) => Promise<Response>;
export function purgeExpiredGuests(options: { getStore: () => unknown; now?: () => number }): Promise<{ deleted: number }>;
