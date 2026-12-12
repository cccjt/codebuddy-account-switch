# Five-section account dashboard implementation plan

> Implement inline using superpowers:executing-plans. User explicitly confirmed linked conversations and account/task Token statistics.

**Goal:** Deliver working 账号管理 / 关联会话 / Token 统计 / 积分统计 / 设置 sections, matching the reference sidebar's icon-and-label structure.
**Architecture:** Retain existing secure account bridge and task switch guards. A read-only insights module reads enrolled-account catalog metadata and local usage records; native live-request evidence records known account ownership and credit snapshots. The extension handles native task reveal and persistent display settings. No prompt text or credentials enter the webview.
**Tech stack:** Existing CJS extension, vanilla HTML/CSS/JS, native SQLite catalog API, streamed JSONL.
**Spec:** User's five-section screenshot and confirmed conversation/account usage meaning; preserve same-window switching and upgrade persistence from docs/design.md.

## Constraints and decisions
- Keep busy-task interlock and credential encryption; these are not user-disableable preferences.
- Historical consumption with no observed account identity is explicitly unknown; catalog ownership is not proof of billing identity.
- Deduplicate native usage by conversationRequestId + messageId; retain latest revision. Parse vendor rawUsage aliases. Do not add cached tokens to total input+output a second time.
- Do not infer spending from balance decreases. Display official balance snapshots and their changes, with missing/unlimited values distinct from zero.
- Scope history access to enrolled accounts and catalog-derived runtime session IDs; ignore paths supplied by the webview.
- Settings: theme, account masking, default statistics range, page refresh interval; backup/import, data-folder access, repair, recovery.

## Tasks
- [x] Add tests for dedup, unknown account attribution, live request evidence, malformed JSONL, safe credit snapshot serialization; observe failing tests.
- [x] Implement runtime/insights.cjs and tests/insights.test.cjs; read catalog and stream local files. Integrate insights/conversation/credits operations into runtime/main.cjs; record exact native request/account evidence and official balance snapshots.
- [x] Rebuild extension/ui.html, ui.css, ui.js around five sidebar tabs, filters, metric cards, model/account/task breakdowns, credit table/history, and settings.
- [x] Wire settings persistence and native conversation reveal in extension/extension.cjs. Opening another account's conversation explicitly uses existing guarded switching.
- [x] Browser-fixture verification of all five sections, filters, empty/unknown values, errors, settings persistence messages and open-task payloads. Run the complete core suite and syntax checks.
- [x] Review changes, package 0.2.0, update the authorized D: installation without restarting the user's app; verify installed hashes and document actual verification limits.

## Review focus
- Shared/forked histories must not duplicate model-call counts; per-task totals remain usable while global totals deduplicate records.
- Account intervals from another process must not accidentally label unknown historical records.
- Read failure/unsupported records must surface as coverage information rather than zero usage.
- A stale webview cannot access a removed account's task or skip the switch busy guard.
- Large histories stream asynchronously and reuse file metadata caches; scan failures do not mutate history.

Review corrections: removed timestamp-based ownership inference; use EDe(activeTurn) to match actual harness IDs; retain conflicting evidence even after account removal; isolate responses by webview instance. Final deployment checks recorded in outputs/CodeBuddy-安装验证.json.
