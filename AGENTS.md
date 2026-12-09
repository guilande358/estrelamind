# Voice lifecycle
- Use audioStreams helpers with cancellation signals for application-owned microphone streams; stop tracks and clear only matching global references so stale cleanup cannot stop a newer session.
- End SDK-owned call audio through endSession, including after a cancelled start resolves; SDK ownership must not be bypassed by reaching into private connection fields.
- Keep voice effect dependencies stable and invalidate async operations when a session closes; late permission, AI or playback results must not restart a closed session.
- Playback cancellation must settle its promise and cancel requests, timers and object URLs; callers must not trigger fallback speech after cancellation.
- Generate spoken replies through the authenticated Lovable TTS function and normalize Gemini PCM to WAV, so mobile WebViews can decode it.
- Reuse a shared Web Audio context unlocked by a user gesture, because native WebViews may block delayed media autoplay.
- Resolve voice recognition from an explicit app language choice or default to `pt-BR`; Offload must leave the microphone exclusively to SpeechRecognition and submit after silence.
