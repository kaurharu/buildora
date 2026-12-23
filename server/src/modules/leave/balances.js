// Leave balances (F2). A balance is never stored: it is added up from the hours each time, so it cannot drift.
//   starting balance + earned - approved leave
// Full time and part time staff earn 4 weeks of annual leave and 10 days of personal leave a year,
// from their ordinary hours (Fair Work Act, National Employment Standards). Paid leave earns leave too.
// Casual staff and ABN workers earn none.
const ANNUAL_PART = 13; // 4 of 52 weeks
const PERSONAL_PART = 26; // 2 of 52 weeks
const ORDINARY_WEEK_MINUTES = 38 * 60; // more than this in one week is overtime, which earns no leave

// Returns a Map: user id → { from, annualMinutes, personalMinutes }. People without paid leave are not in it.
export async function leaveBalances(db, { tenantId, userIds, today }) {
  const { rows } = await db.query(
    `WITH people AS (
       SELECT r.user_id, r.leave_from, COALESCE(r.leave_from, '-infinity'::date) AS since, r.leave_annual_minutes, r.leave_personal_minutes
         FROM employee_records r JOIN memberships m ON m.tenant_id = r.tenant_id AND m.user_id = r.user_id
        WHERE r.tenant_id = $1 AND r.user_id = ANY($2) AND r.employment_basis IN ('full_time', 'part_time') AND COALESCE(m.employee_type, 'tfn') = 'tfn'
     ), leave AS (
       SELECT l.user_id, l.type, d.day, d.minutes
         FROM people p
         JOIN leave_requests l ON l.tenant_id = $1 AND l.user_id = p.user_id AND l.status = 'approved'
         JOIN leave_days d ON d.request_id = l.id AND d.day >= p.since
     ), paid AS (
       SELECT t.user_id, t.work_date AS day, floor(extract(epoch FROM t.clocked_out_at - t.clocked_in_at) / 60) - t.break_minutes AS minutes
         FROM people p JOIN time_entries t ON t.tenant_id = $1 AND t.user_id = p.user_id AND t.work_date >= p.since AND t.approved_at IS NOT NULL
       UNION ALL
       SELECT user_id, day, minutes FROM leave WHERE day <= $3
     ), ordinary AS (
       SELECT user_id, sum(week_minutes) AS minutes
         FROM (SELECT user_id, least(sum(minutes), $4::int) AS week_minutes FROM paid GROUP BY user_id, date_trunc('week', day)) w
        GROUP BY user_id
     )
     SELECT p.user_id, p.leave_from AS "from",
            floor(p.leave_annual_minutes + COALESCE(o.minutes, 0) / ${ANNUAL_PART}
              - COALESCE((SELECT sum(minutes) FROM leave l WHERE l.user_id = p.user_id AND l.type = 'annual'), 0))::int AS "annualMinutes",
            floor(p.leave_personal_minutes + COALESCE(o.minutes, 0) / ${PERSONAL_PART}
              - COALESCE((SELECT sum(minutes) FROM leave l WHERE l.user_id = p.user_id AND l.type = 'personal'), 0))::int AS "personalMinutes"
       FROM people p LEFT JOIN ordinary o ON o.user_id = p.user_id`,
    [tenantId, userIds, today, ORDINARY_WEEK_MINUTES],
  );
  return new Map(rows.map(({ user_id: id, ...balance }) => [id, balance]));
}
