export const FORM_ID: string;
export const LOCATION_ID: string;
export const STORE_NAME: string;
export function eventDate(value: unknown): string | null;
export function eventDay(value: unknown): string;
export function guestKey(value: string): string;
export function isExpired(value: unknown, now?: number): boolean;
export function retentionUntil(value: unknown): number | null;
export function phone(value: unknown): string | null;
export function phoneHash(secret: string, value: string): string;
export function team(value: unknown): string;
export function createReportHandler(options: {
  passcode?: string;
  sessionSecret?: string;
  getStore: () => unknown;
  now?: () => number;
}): (req: Request) => Promise<Response>;
export function createIntakeHandler(options: {
  webhookSecret?: string;
  sessionSecret?: string;
  getStore: () => unknown;
  production?: boolean;
  now?: () => number;
}): (req: Request) => Promise<Response>;
export function sessionCookie(secret: string, now?: number): string;
export function createBookingStatusHandler(options: {
  webhookSecret?: string;
  sessionSecret?: string;
  getStore: () => unknown;
  production?: boolean;
  now?: () => number;
}): (req: Request) => Promise<Response>;
export function createQuoReplyHandler(options: {
  phoneNumberId?: string;
  onVerifiedMessage?: (event: any) => Promise<unknown>;
  webhookKey?: string;
  sessionSecret?: string;
  getStore: () => unknown;
  production?: boolean;
  now?: () => number;
}): (req: Request) => Promise<Response>;

export function guestReplyChoice(value: unknown): string;
