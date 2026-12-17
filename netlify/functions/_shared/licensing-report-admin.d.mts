export function createLicensingReportHandler(options: {
  authenticate: (request: Request) => Promise<{id: string}>;
  sendReport: (verify: () => Promise<void>) => Promise<any>;
}): (request: Request) => Promise<Response>;
