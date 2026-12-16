export const NAME_SYNC_STORE: string;
export function signNameSync(secret: string | undefined, body: string, stamp?: string): Record<string,string>;
export function verifyNameSync(secret: string | undefined, body: string, headers: Headers, now?: number): boolean;
export function createQuoContactClient(options: {apiKey?: string;request?:typeof fetch;now?:()=>number}): any;
export function runAccountNameSync(options: {pool:any;store:any;quo:any;now?:()=>number}): Promise<any>;
