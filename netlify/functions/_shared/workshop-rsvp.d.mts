export function createWorkshopRsvpHandler(options: {
  getStore: () => unknown;
  sessionSecret?: string;
  highLevelToken?: string;
  phpFieldId?: string;
  production?: boolean;
}): (request: Request, team: 'ACE' | 'CWG') => Promise<Response>;
