# Voice lifecycle
- Use audioStreams helpers with cancellation signals for application-owned microphone streams; stop tracks and clear only matching global references so stale cleanup cannot stop a newer session.
- End SDK-owned call audio through endSession, including after a cancelled start resolves; SDK ownership must not be bypassed by reaching into private connection fields.
- Keep voice effect dependencies stable and invalidate async operations when a session closes; late permission, AI or playback results must not restart a closed session.
- Playback cancellation must settle its promise and cancel requests, timers and object URLs; callers must not trigger fallback speech after cancellation.
