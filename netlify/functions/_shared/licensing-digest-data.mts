import { getInquiryPool } from './inquiry-db.mts';

export async function getLicensingDigestPeople(now: string) {
  const { rows } = await getInquiryPool().query(`SELECT id, full_name AS name, track,
    exam_date::text AS exam_date, exam_time::text AS exam_time, exam_status, tasks,
    blocker, next_action, follow_up_date::text AS follow_up_date, created_at
    FROM amg_private.licensing_people
    WHERE created_at >= (date_trunc('month', $1::timestamptz AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York')
      AND created_at < ((date_trunc('month', $1::timestamptz AT TIME ZONE 'America/New_York') + interval '1 month') AT TIME ZONE 'America/New_York')
    ORDER BY full_name, id`, [now]);
  return rows;
}

export async function getBigEventTravelResponses() {
  const { rows } = await getInquiryPool().query(`SELECT full_name, team_name,
    flight_booked, ticket_purchased, room_booked
    FROM amg_private.big_event_travel_responses
    WHERE event_key = $1
    ORDER BY full_name, user_id`, ['san-diego-2027']);
  return rows;
}
