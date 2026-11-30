# Share Your Moment

**Share your moment. Experience it together.**

A social app for sharing real-time experiences with people nearby, or with your followers anywhere. Start a Moment, and people within your radius can join without following you. Nothing is recorded: when the Moment ends, it disappears.

The full app flow works end to end, with dev-only sign-in and a local SQLite database. The app follows familiar social-app patterns: bottom tabs, a row of live "stories" at the top of Home, a camera-style Go Live screen, and a full-screen live room with comments and floating reactions.

## What works

- **Start a Moment** with a title and a starting media type (music/sound, voice, or live camera).
- **Two modes**
  - **Nearby**: pick a radius (50 m to 5 km). Only people inside it can see and join. Anonymous by default.
  - **Followers**: your followers can join from anywhere.
- **Discover**: a list of Moments around you and from people you follow.
- **Join without following**, as a listener with a random alias.
- **Live audio and camera** through LiveKit (WebRTC). The host can switch between music, voice and camera without ending the Moment.
- **Reactions**: listeners send emoji the host sees live.
- **Connection requests**: a participant asks to connect, the broadcaster accepts or ignores (silently). Accepted means they follow you.
- **Followers / following** lists, remove a follower, unfollow.
- **Personal radio (listen-along)**: the host puts a YouTube or Spotify song on their radio and talks over it. No music is re-broadcast: only the song and play position are shared. Listeners play YouTube through the official embedded player, in sync (within about half a second); Spotify listeners get a button to play the same song in their own Spotify. Hosts can also stream **their own music files** (they confirm they have the rights; files are deleted when the Moment ends). Tip: hosts should wear headphones.
- **Photos in a live Moment**: the host puts a photo on stage for everyone in the room. Photos are re-encoded (GPS and other EXIF removed), reachable only by a secret link, and deleted when the Moment ends.
- **Private archive**: the host taps Keep on a photo (or keeps a summary card when ending). Kept items are visible only to them and delete themselves after **7 days**. Never the live stream, never anything from listeners.
- **Live comments** and emoji reactions over the LiveKit data channel. Comments are never sent to the server or stored.
- **Profiles**: name, username, bio, avatar colour, counts. Anonymous Moments are never counted or linked on a profile.
- **Activity**: connection requests (Accept or Ignore) and requests you sent.
- **No recordings**, enforced in code (see below).

Not built yet: real sign-in, video/screen sharing, preserving archive items to the public profile, payments, moderation. See [docs/roadmap.md](docs/roadmap.md) for how each open question in the concept could be tackled.

## How privacy and "no recordings" are enforced

| Promise | How |
|---|---|
| No recordings | The server never calls LiveKit Egress (its recording API), and tokens never include the `roomRecord` grant. A test checks this. |
| The live experience disappears | Ending a Moment deletes the LiveKit room (everyone is disconnected) and wipes the stored location. Only minimal metadata stays (who, when). |
| Anonymous broadcasting | An anonymous Moment shows a random alias (e.g. "Misty Peacock 42"). Your name and user id are never sent to listeners. Listeners get aliases too. |
| Location privacy | Your exact location never leaves the server. Others see only "within 100 m"-style buckets. Joining re-checks the radius on the server, so a Moment's id can't be used to join from far away. |
| Moments don't linger | The host app checks in every 30 s. A Moment drops out of discovery after 2 minutes of silence and is ended after 10. |
| Connect only if you were there | Only people who actually joined can send a request, up to 30 minutes after the Moment ends. Ignoring is never shown to the sender. |

## Stack and why

| Part | Choice | Why |
|---|---|---|
| Mobile app | **Expo (React Native) + Expo Router, TypeScript** | One codebase for Android and iOS; same stack as your other project. Needs a *development build* (not Expo Go) because WebRTC is native code. |
| Live media | **LiveKit** (open-source WebRTC SFU) | Handles audio/video rooms with many listeners, works on mobile networks, and has an official React Native SDK and Expo plugin. Free to self-host; LiveKit Cloud has a free tier to start. Recording is a separate opt-in service, so leaving it out is easy. |
| API | **Python: Django + Django REST Framework** | Django gives us database models, migrations and a structure that grows into accounts, follows and the future archive; DRF handles validation and JSON. The server only decides who may join and mints short-lived LiveKit tokens with the official `livekit-api` Python SDK. It never touches the media, so no Channels/WebSockets are needed yet. |
| Data | **SQLite** via the Django ORM | Zero setup for development. Switch to PostgreSQL (with PostGIS for nearby search at scale) by changing `DATABASES`. |
| Tests | **Django test runner + DRF APIClient** | Cover the whole example journey from the concept, plus the privacy rules. |

## Run it

You need Python 3.12+, Node 22+ (for the app), Docker (for LiveKit), and Android Studio or Xcode for the dev build.

```bash
# 1. LiveKit (local, dev keys)
docker compose up livekit

# 2. API
cd server
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver 0.0.0.0:3000   # http://localhost:3000
python manage.py test

# 3. App (in another terminal)
cd app
npm install
cp .env.example .env # set EXPO_PUBLIC_API_URL to your computer's LAN IP for a real phone
npx expo run:android # or: npx expo run:ios   (first build takes a while)
```

For two phones on the same Wi-Fi, also point the server at LiveKit by your LAN IP so the phones can reach it: `LIVEKIT_URL=ws://192.168.x.x:7880 python manage.py runserver 0.0.0.0:3000`.

To try it alone: sign in as "Asha" on one device and start a Nearby Moment, then sign in as "Ravi" on a second device (or emulator with a mocked location close by) and join.

## See it in a browser (quickest)

The app also runs in a desktop browser, with real live audio and camera through LiveKit. Handy for a first look; the phone app is the real target.

```bash
docker compose up livekit                       # terminal 1
cd server && python manage.py runserver 3000    # terminal 2 (after the setup above)
cd app && EXPO_PUBLIC_API_URL=http://localhost:3000 npm run web   # terminal 3
```

Open two browser windows (one normal, one private) to be two people. Each window's location comes from the browser, so both will be "nearby". In the web build, `@livekit/react-native` is swapped for a small shim over LiveKit's web SDK (`app/src/lib/web/livekit.web-shim.js`); phones use the native SDK.

## Try it on your Android phone

LiveKit uses native code, so the app needs a **development build**; it will not open in Expo Go.

**Option A: build on your computer** (needs Android Studio and a USB cable)

1. Turn on Developer options and USB debugging on the phone, and plug it in.
2. Run LiveKit and the server so the phone can reach them on your Wi-Fi:
   `docker compose up livekit`, then in `server/`:
   `LIVEKIT_URL=ws://<your-computer-LAN-IP>:7880 python manage.py runserver 0.0.0.0:3000`
3. In `app/`, create `.env` with `EXPO_PUBLIC_API_URL=http://<your-computer-LAN-IP>:3000`, then run `npx expo run:android`. It installs the app on the phone.

**Option B: get an APK from Expo's cloud** (needs a free Expo account, no Android Studio)

1. `npm install -g eas-cli`, `eas login`, then in `app/`: `eas build:configure` and `eas build -p android --profile preview`.
2. Open the link it prints on your phone and install the APK.
3. The phone still needs to reach the server and LiveKit. For testing away from your Wi-Fi, use a free LiveKit Cloud project (set `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` on the server) and host the Django server somewhere public.

A second phone, or the browser preview, can be the other person.

## API at a glance

| Method | Path | What |
|---|---|---|
| POST | `/dev/users` | Dev sign-up `{ name }` |
| POST | `/moments` | Start a Moment (nearby: `radiusM`, `location`, `anonymous`; followers: just `title`, `media`) |
| GET | `/moments/discover?lat&lng` | `{ nearby, following }` |
| POST | `/moments/:id/join` | Listener token. Nearby needs `{ location }` |
| PATCH | `/moments/:id` | Host switches `media` |
| POST | `/moments/:id/heartbeat` | Host keep-alive, optional new `location` |
| POST | `/moments/:id/end` | End and close the room |
| POST | `/moments/:id/connect` | Participant sends a connection request |
| GET | `/connections/incoming` / `outgoing` | Requests |
| POST | `/connections/:id/accept` / `ignore` | Broadcaster decides |
| GET/DELETE | `/me/followers`, `/me/following` | Manage follows |
| GET/PATCH | `/me` | Your profile; edit `name`, `handle`, `bio`, `avatarHue` |
| GET | `/members/:id` | Someone's profile |
| GET/POST | `/moments/:id/photos` | Photos in the room (multipart `photo` to share, host only) |
| POST/DELETE | `/moments/:id/photos/:pid/keep` | Keep / un-keep a photo in your archive |
| GET | `/me/archive`, DELETE `/me/archive/:id` | Your private archive (7-day retention) |
| PUT/DELETE | `/moments/:id/now-playing` | Host sets the radio: `{provider: youtube\|spotify\|file, link \| trackId, positionMs, playing}` |
| POST | `/moments/:id/tracks` | Host uploads own music (multipart `audio`, `ownRights=true`) |

Auth is a dev-only `x-user-id` header and is switched off when `DJANGO_DEBUG=false`.

## Layout

```
app/      Expo app (screens in app/src/app)
server/   Django API (routes in server/moments/urls.py, logic in server/moments/views.py)
docs/     Roadmap and open questions
```
