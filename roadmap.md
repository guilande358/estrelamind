# Audio lifecycle refactor
- [x] Release microphone tracks and references, including late permission results.
- [x] Reset recognition and playback states on errors, cancellation and closure.
- [x] Guard unavailable audio APIs and prevent stale voice sessions restarting.
- [ ] Run lifecycle regression tests and preview checks.
- [ ] Verify microphone release and Alice response on a physical Android APK (requires device).
