export function createCaptainsSync(options: {
  apiKey?: string;
  phoneNumberId?: string;
  fromNumber?: string;
  sessionSecret?: string;
  request?: typeof fetch;
  now?: () => number;
}): (options: { store: unknown; eventDate: unknown }) => Promise<unknown>;

export function createIncomingReplySync(options: {apiKey?: string;phoneNumberId?: string;fromNumber?: string;sessionSecret?: string;request?: typeof fetch;now?:()=>number}): (event: any) => Promise<unknown>;
