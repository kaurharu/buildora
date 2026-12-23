// What a hire costs, as SQL, so the hire screen, the budget and the reports can never disagree (4.10).
// Every calendar day counts, the first and the last too. Nobody returned it? Then the planned days go on until today.
import { env } from '../../config/env.js';

const TODAY = `(now() AT TIME ZONE '${env.timeZone}')::date`;

// h is a row of hires. total: the whole hire. spent: the part up to today, with the delivery from the first day on.
export const hireCost = `
  SELECT d.days, h.day_rate * d.days + h.delivery_fee AS total,
         CASE WHEN d.used > 0 THEN h.day_rate * d.used + h.delivery_fee ELSE 0.00 END AS spent
    FROM (SELECT coalesce(h.returned_on, greatest(h.last_day, ${TODAY})) - h.first_day + 1 AS planned,
                 greatest(coalesce(h.returned_on, ${TODAY}) - h.first_day + 1, 0) AS used) x
    CROSS JOIN LATERAL (SELECT CASE WHEN h.status IN ('booked', 'returned') THEN x.planned ELSE h.last_day - h.first_day + 1 END AS days, x.used) d`;
