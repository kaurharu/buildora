// Starts the API server.
import { app } from './app.js';
import { env } from './config/env.js';

app.listen(env.port, () => {
  console.log(`Buildora API running on http://localhost:${env.port}`);
});
