# Model quota hover card implementation plan

Use superpowers:executing-plans inline.

**Goal:** Add a usage icon immediately below the native question-history floating icon; hovering shows the current account's official per-model remaining allowance.
**Spec:** User's screenshot and explicit hover/remaining quota request, 2026-12-08.
**Architecture:** Extend the existing native bottomToolbarItems array. A disposable DOM hover card uses existing ProductViewService.getModels, ChatViewService.getUserInfo and getModelFreeQuota RPCs. Native endpoint /v2/chat/rate-limit/progress returns consumed percent and Unix reset seconds, not absolute remaining request/token quantities. Preserve existing account/task protections.
**Approaches:** Reusing the existing authenticated RPC needs one version-pinned webview bundle edit and does not duplicate credentials. Local usage inference cannot establish server quota. A separate extension status icon would not match the requested position. Proceed with native RPC and toolbar integration.

- [x] Tests: consumed→remaining conversion, shared models, absent/invalid quota, elapsed reset, response age and identity race.
- [x] Implement runtime/quota.cjs: normalization + self-contained mount/dispose; safe text rendering; hover/focus/click/Escape; viewport positioning; only poll while open; event-driven identity invalidation.
- [x] Pin webview bundle hash and add exact toolbar edit to tools/profile.cjs, preserving originals and idempotent updates.
- [x] Browser fixture with native toolbar structure: placement, hover, empty/error/retry, low/exhausted models, account change, disposal; no real task submission.
- [x] Read-only native syntax/preflight, review, full tests, package/install 0.3.0; verify native/extension hashes; leave regular CodeBuddy running.

No fabricated totals or daily reset assumptions. Missing results are unavailable, never 100%. Expired snapshots request refresh and show waiting, not an inferred reset. Native result cache age is surfaced. Account switch/logout invalidates pending results; pre/post identity checks prevent crossed responses. This update retains the independent plugin/data path and refuses unknown future builds.

Verified: 34 core tests, 19 browser assertions, 4 installed native hashes/original backups/syntax, 6 extension files; repeat install plan has zero changes. Real logged-in quota still requires next normal startup; no app restart or task submission performed.
