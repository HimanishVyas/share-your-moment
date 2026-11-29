# Roadmap and open questions

This maps the open areas from the product concept to where the starter stands and a suggested next step.

| # | Open question | Starter today | Suggested next step |
|---|---|---|---|
| 1 | Music and third-party video sync | Broadcaster's **microphone** carries the music around them. | Phase 2: "listen along" for Spotify/YouTube by sharing *what* is playing (track id + position) over the data channel, and each listener plays it from their own account. No re-streaming of copyrighted audio. Android-only: capture app audio via `AudioPlaybackCapture` for the user's own files. |
| 2 | Stream directly or sync via external services | Live audio/camera stream through LiveKit (SFU). | Keep LiveKit for camera/voice; use sync (see 1) for licensed media; send photos as short-lived uploads referenced on the data channel. |
| 3 | Anonymous broadcasting and location privacy | Random per-Moment alias; listener aliases too; exact location stays server-side; distance shown only in buckets; location wiped on end; join re-checks radius. | Minimum radius stays at 50 m. Add rate limits on discover/join so nobody can triangulate by moving and polling. Consider fuzzing the centre point by a random offset per Moment. |
| 4 | Discovering nearby Moments | Pull-to-refresh list, filtered by each Moment's own radius. | Push a notification when a Moment opens near you (opt-in). Move live Moments to Redis GEO or PostGIS. |
| 5 | What participants can do inside | Listen/watch, emoji reactions, send a connection request. | Text chat (ephemeral, never stored), "raise hand" to speak (host grants publish permission), host can remove/block a participant. |
| 6 | Connection requests and followers | Only real participants can ask; ignore is silent; accepted = follows; remove follower / unfollow. | Notifications, block list, mutual follow view, request expiry. |
| 7 | Handling temporary media securely | No recording grants in tokens; Egress is never called; room deleted on end; tokens expire in 2 h. | Photos/videos shared during a Moment go to a bucket with a TTL (e.g. 24 h) that only the broadcaster's archive can read. |
| 8 | Private Moment Archive without recordings | Not built. | The archive holds only items the **broadcaster** shared (a photo they posted, a short clip they chose to capture on their own device), kept for e.g. 24 h for them alone. Preserving to the profile copies the item out and charges the per-item fee. Never the live stream, never listeners. |
| 9 | Copyright, consent, moderation, safety | Not built. | Report button and host block; keep minimal safety metadata (who started/joined a Moment, when) for a fixed period; age gate; terms on music. Talk to a lawyer about IT Rules 2021 and DPDP Act 2023 obligations in India. |
| 10 | Infrastructure cost and scale | One LiveKit server. | LiveKit Cloud to start (free tier, pay as you go), or self-host LiveKit on a few VMs. Audio-only Moments are cheap; camera Moments are the main cost. |

Monetization (customization packs, pay-per-preserved-Moment) comes after 8 is built.
