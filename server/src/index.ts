import { createApp } from './app.js';
import { livekit } from './livekit.js';

const port = Number(process.env.PORT ?? 3000);
const devAuth = process.env.NODE_ENV !== 'production' && process.env.DEV_AUTH !== 'false';

// Defaults match `livekit-server --dev` running locally.
const media = livekit({
  url: process.env.LIVEKIT_URL ?? 'ws://localhost:7880',
  apiKey: process.env.LIVEKIT_API_KEY ?? 'devkey',
  apiSecret: process.env.LIVEKIT_API_SECRET ?? 'secret',
});

const app = createApp({ media, devAuth });
app.listen(port, () => {
  console.log(`Share Your Moment API on http://localhost:${port} (LiveKit: ${media.url}${devAuth ? ', DEV AUTH ON' : ''})`);
});
