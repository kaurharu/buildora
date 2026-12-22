// Runs the jobs shortly after the API starts and then every 5 minutes while it is awake.
// The next run is planned only when the last one has finished, so runs never pile up.
import { runOrderJobs } from './orderJobs.js';

const FIRST_AFTER = 10_000;
const EVERY = 5 * 60_000;

export function startJobs(run = runOrderJobs) {
  let timer;
  const tick = async () => {
    try {
      const { replies, reminders, overdue } = await run();
      if (replies || reminders || overdue) console.log(`Jobs: ${replies} new replies, ${reminders} reminders sent, ${overdue} overdue alerts`);
    } catch (err) {
      console.error('Jobs failed, trying again in 5 minutes:', err.message);
    }
    timer = setTimeout(tick, EVERY);
  };
  timer = setTimeout(tick, FIRST_AFTER);
  return () => clearTimeout(timer);
}
