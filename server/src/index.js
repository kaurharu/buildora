// Starts the API server.
import { app } from './app.js';
import { env } from './config/env.js';
import { mailSetupMessage } from './lib/mail/providers.js';

app.listen(env.port, () => {
  console.log(`Buildora API running on http://localhost:${env.port}`);
  console.log(mailSetupMessage());
});
