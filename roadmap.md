# Audio lifecycle refactor
- [x] Release microphone tracks and references, including late permission results.
- [x] Reset recognition and playback states on errors, cancellation and closure.
- [x] Guard unavailable audio APIs and prevent stale voice sessions restarting.
- [x] Run lifecycle regression tests and preview checks (12 tests passed; authenticated Alice open/close checked without runtime errors).
- [ ] Verify microphone release and Alice response on a physical Android APK (requires device).

# Cloud voice reliability
- [ ] Move spoken replies to Lovable cloud TTS and retain safe playback cancellation.
- [ ] Use Portuguese (Brazil) for voice recognition unless the user chose another app language.
- [ ] Remove the duplicate microphone capture in Offload and auto-send after natural silence.
- [ ] Add regression tests and verify the flows in preview; physical Android audio still needs device testing.
