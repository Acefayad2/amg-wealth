export function createGuestConversationHandler(options: {
  authenticate: (req: Request) => Promise<{id: string}>;
  getStore: () => any;
  findContact: (phone: string) => Promise<any>;
  findPhone: (hash: string) => Promise<string | null>;
  sendStatus: (key: string, actor: string, contact: string, phone: string) => Promise<any>;
  apiKey?: string; phoneNumberId?: string; sessionSecret?: string;
  request?: typeof fetch; production?: boolean; now?: () => number;
}): (req: Request) => Promise<Response>;
