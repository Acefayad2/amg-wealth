export function createBoardHandler(options: {
  passcode?: string;
  sessionSecret?: string;
  getStore: () => unknown;
  now?: () => number;
}): (req: Request) => Promise<Response>;
