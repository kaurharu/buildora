// Starts the API server.
import { app } from './app.js';
import { env } from './config/env.js';
import { startJobs } from './jobs/scheduler.js';
import { mailSetupMessage } from './lib/mail/providers.js';
import { pushReady, startPush } from './lib/push.js';

app.listen(env.port, () => {
  console.log(`Buildora API running on http://localhost:${env.port}`);
  console.log(mailSetupMessage());
  console.log(pushReady ? 'Push messages: ready' : 'Push messages: off (no PUSH_PUBLIC_KEY and PUSH_PRIVATE_KEY)');
  startPush();
  startJobs();
});
