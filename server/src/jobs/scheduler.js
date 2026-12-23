// Runs the jobs shortly after the API starts and then every 5 minutes while it is awake.
// The next run is planned only when the last one has finished, so runs never pile up.
import { runOrderJobs } from './orderJobs.js';
import { runComplianceJobs } from './complianceJobs.js';
import { runInductionJobs } from './inductionJobs.js';
import { runAssetJobs } from './assetJobs.js';
import { runProjectJobs } from './projectJobs.js';
import { runPayrollJobs } from './payrollJobs.js';
import { runPushJobs } from '../lib/push.js';

const FIRST_AFTER = 10_000;
const EVERY = 5 * 60_000;
const NAMES = { replies: 'new replies', reminders: 'supplier reminders', overdue: 'overdue alerts', payrollReminders: 'payroll reminders', complianceAlerts: 'compliance alerts', inductionNotices: 'induction notices', assetReminders: 'asset reminders', hireReminders: 'hire reminders', lateWarnings: 'late warnings', pushes: 'push messages' };

export function startJobs(jobs = [runOrderJobs, runPayrollJobs, runComplianceJobs, runInductionJobs, runAssetJobs, runProjectJobs, runPushJobs]) {
  let timer;
  const tick = async () => {
    // A job that fails does not stop the next one
    for (const job of jobs) {
      try {
        const done = Object.entries(await job()).filter(([, n]) => n > 0).map(([key, n]) => `${n} ${NAMES[key]}`);
        if (done.length) console.log(`Jobs: ${done.join(', ')}`);
      } catch (err) {
        console.error('A job failed, trying again in 5 minutes:', err.message);
      }
    }
    timer = setTimeout(tick, EVERY);
  };
  timer = setTimeout(tick, FIRST_AFTER);
  return () => clearTimeout(timer);
}
