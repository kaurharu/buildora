// Payslips (F6, F7): a finalised pay run as one person sees it, in the app and as a PDF.
import { query } from '../../db/pool.js';
import { errors } from '../../lib/errors.js';
import { nextPage } from '../../lib/paging.js';
import { numberText } from '../payRuns/runNumber.js';
import { yearStart } from '../payRuns/tax.js';
import { payslipPdf } from './payslipPdf.js';

const SELECT = `
  SELECT s.id, s.pay_run_id AS "payRunId", s.user_id AS "userId", r.run_number AS n, r.first_day AS "firstDay", r.last_day AS "lastDay", r.pay_on AS "payOn", s.worker_name AS "workerName",
         s.employer_name AS "employerName", s.employer_abn AS "employerAbn", s.gross, s.tax, s.reimbursed, s.net,
         s.super_rate::float8 AS "superRate", s.super_amount AS "superAmount", COALESCE(s.super_fund, e.super_fund) AS "superFund"
    FROM payslips s
    JOIN pay_runs r ON r.id = s.pay_run_id
    LEFT JOIN employee_records e ON e.tenant_id = s.tenant_id AND e.user_id = s.user_id
   WHERE s.tenant_id = $1`;
const view = ({ n, ...s }) => ({ ...s, number: numberText(n) });

export async function mine(auth, { limit, offset }) {
  const { rows } = await query(`${SELECT} AND s.user_id = $2 ORDER BY r.pay_on DESC, r.run_number DESC LIMIT $3 OFFSET $4`, [auth.tenantId, auth.userId, limit + 1, offset]);
  const page = nextPage(rows, limit);
  return { items: page.rows.map(view), hasMore: page.hasMore };
}

// The office opens every payslip of the business, a worker only their own
export async function get(auth, id) {
  const office = ['owner', 'office_admin'].includes(auth.role);
  const { rows: [slip] } = await query(`${SELECT} AND s.id = $2 AND ($3::uuid IS NULL OR s.user_id = $3)`, [auth.tenantId, id, office ? null : auth.userId]);
  if (!slip) throw errors.notFound('Payslip');
  const [{ rows: lines }, { rows: [year] }] = await Promise.all([
    query('SELECT kind, label, minutes, hourly_rate AS rate, amount FROM payslip_lines WHERE payslip_id = $1 ORDER BY sort_order', [id]),
    // Since 1 July, up to and including this payslip
    query(
      `SELECT sum(s.gross) AS gross, sum(s.tax) AS tax, sum(s.super_amount) AS "superAmount" FROM payslips s JOIN pay_runs r ON r.id = s.pay_run_id
        WHERE s.tenant_id = $1 AND s.user_id = $2 AND r.pay_on >= $3 AND (r.pay_on, r.run_number) <= ($4::date, $5::int)`,
      [auth.tenantId, slip.userId, yearStart(slip.payOn), slip.payOn, slip.n]),
  ]);
  return { ...view(slip), lines, year: { from: yearStart(slip.payOn), ...year } };
}

export async function pdf(auth, id) {
  const slip = await get(auth, id);
  const name = slip.workerName.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'Worker';
  return { fileName: `Payslip-${name}-${slip.payOn}.pdf`, file: await payslipPdf(slip) };
}
