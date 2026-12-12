# Local quota calibration implementation plan

> Execution: superpowers:executing-plans; authorized continuation of the existing quota feature.

**Goal:** Show attributable local consumption when official quota is absent; learn an explicitly approximate remaining percentage from official observations, as selected by the user.

**Architecture:** Reuse the JSONL usage reader and hashed account attribution evidence. Add a native-worker-only enriched quota request (marker removed before any network request) without changing official quota behavior for existing callers. Persist official samples in the independent plugin data folder, one writer file per process to avoid multi-window overwrite. Keep estimated data separate from official `items`.

**Constraints:** No guessed daily limit; no cross-account attribution based on task ownership; no task restart. Missing calibration displays local Tokens/calls, never invented remaining percentage. Only same-model/pool and same official reset cycle observations calibrate. Expired cycles, account changes, incomplete scans and ambiguous attribution must not produce a remaining estimate. Local records reflect saved responses, not each streaming token. Official observations override estimates; identical cached observations do not multiply samples.

## Tasks

- [x] Extend `readUsage` with canonical model ID and optional inline official quota; tests preserve deduplication and safe fields.
- [x] Add `runtime/local-quota.cjs`: scan/cache usage/evidence, account attribution, same-cycle token-delta calibration, per-process persistence, safe failure fallback. Test missing baseline, learning, official correction, shared pools, expiry, duplicates, unknown accounts and network errors.
- [x] Update `tools/profile.cjs` native worker enriched quota wrapper, preserving ordinary callers and identity checks. Carry local rows through `runtime/quota.cjs`; show local tokens/calls and estimated labels. Test request marker stripping and races.
- [x] Browser fixtures: unknown baseline, learned estimate, official override, 10-second refresh and account/model isolation.
- [x] Review, package, native syntax/hash preflight, install without restart and verify idempotence. Document limitations and show synthetic preview.

## Design choice

The user chose automatic collection because daily limits are unknown. Use local total input+output Tokens between two changing official snapshots to learn an approximate percent-per-Token rate (median of recent valid intervals). This is a rough empirical conversion, not the provider's billing formula. No manual quota configuration or fabricated zero baseline. Other-device activity and token weighting can affect the estimate; the UI labels it accordingly.

Review: fixed fresh unchanged official baselines, expired direct data masking a new shared pool, pool A→B→A continuity, and equivalent shared-pool representatives. Added regression tests; 57 core and 36 browser assertions passed. Read-only live scan: 1,337 usage records, 0 request-account attribution records; historical records remain unattributed.

Installed 0.3.7 without restarting CodeBuddy. Verified all five native file hashes and original backups, installed runtime/tools/profile and extension files, and zero writes on repeated apply. Real account estimation awaits the next normal startup and new attributable calls; screenshots use synthetic data.
