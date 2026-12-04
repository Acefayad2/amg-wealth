export const FORM_ID: string;
export const LOCATION_ID: string;
export const STORE_NAME: string;
export function createReportHandler(options: {
  passcode?: string;
  sessionSecret?: string;
  getStore: () => unknown;
  now?: () => number;
}): (req: Request) => Promise<Response>;
export function createIntakeHandler(options: {
  webhookSecret?: string;
  getStore: () => unknown;
  production?: boolean;
  now?: () => number;
}): (req: Request) => Promise<Response>;
export function sessionCookie(secret: string, now?: number): string;
