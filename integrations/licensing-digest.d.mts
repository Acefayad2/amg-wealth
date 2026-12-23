export const DIGEST_STORE: string;
type TravelResponse = {
  full_name: string;
  team_name: string;
  flight_booked: boolean;
  ticket_purchased: boolean;
  room_booked: boolean;
};
export function createLicensingDigestJob(options: {
  getPeople: (now: string) => Promise<any[]>;
  getTravelResponses?: () => Promise<TravelResponse[]>;
  getStore: () => any;
  apiKey?: string;
  production?: boolean;
  manual?: boolean;
  send?: typeof fetch;
  now?: () => number;
}): () => Promise<any>;
