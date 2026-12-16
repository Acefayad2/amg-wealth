export function appointmentConversion(row) {
  return row.calls > 0 ? row.appointments / row.calls : 0;
}

export function phoneZoneScore(row) {
  const rateBonus = Math.round(25 * appointmentConversion(row) * Math.min(row.calls / 5, 1));
  return row.calls + 10 * row.appointments + 6 * row.guests
    + 3 * (row.field_training + row.office_invites + row.recruiting_interviews)
    + rateBonus;
}

export function rankPhoneZone(rows, sort) {
  return [...rows].sort((a, b) => {
    const first = sort === 'score'
      ? phoneZoneScore(b) - phoneZoneScore(a)
      : sort === 'conversion'
      ? appointmentConversion(b) - appointmentConversion(a)
      : b[sort] - a[sort];
    return first || b.appointments - a.appointments
      || appointmentConversion(b) - appointmentConversion(a)
      || b.calls - a.calls
      || a.name.localeCompare(b.name);
  });
}
