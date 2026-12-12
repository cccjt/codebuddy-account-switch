# Implementation ledger — 2026-12-08-multi-account

User explicitly requested implementation at D:\soft\ide\plugin\account-switch\CodeBuddy after confirming requirements. Proceed inline without another design approval round.
No existing repository. Isolated staging repo created in work/codebuddy-plugin, feature/multi-account branch. Deploy only after tests.
Current build: CodeBuddy CN 5.0.0, VS Code core 1.122.1. Local history uses global JSONL under .codebuddy/projects; native catalog database uses account-scoped rows. All research has been read-only.
Ruling: do not auto-restart the user's live IDE to load the initial integration. Provide first-load instructions and distinguish this from daily hot switching.
Ruling: limit initial adapter to local personal accounts. Enterprise and remote-workspace identity/permission boundaries must not be flattened.

## Installed and verified
- Deployed full source and VSIX to the requested D: directory. Installed local.codebuddy-account-switch 0.1.0 via the real buddycn CLI.
- Applied three pinned native patches with original-file backups; final installed and original hashes verified, native files parsed, repair check requires zero changes.
- Independent reviewer found native Rdr/PTe restore misuse and stale patch-upgrade skipping. Fixed with red/green regression tests; reviewer verified fixes against real vendor source. 19 tests passed from the actual deployed directory.
- Windows PowerShell 5.1 scripts use UTF-8 BOM. Interactive launch script shows the IDE normally; automated smoke instances were hidden.
- Initial actual-app smoke succeeded: extension active, native IPC command registered, state adapter 1, settings command opened, empty login state and no busy task. No real-account switching verified.
- A later negative-path smoke stopped before mutation because the plugin account vault is shared outside the isolated IDE profile. Do not assume user-data-dir isolates the plugin vault. The test process was identified by PID + executable + smoke profile command line and stopped. No test-initiated real-account switch occurred.
- Final state: no switch.lock, installed native and backup hashes correct. Current user's IDE was not deliberately restarted or closed. Initial native loading requires a normal startup after their tasks finish.
- Remaining acceptance: two user-authorized real account logins, switch A→B→A and continue a noncritical existing task; running/pending approval guard; persistence after normal startup. Unknown future builds require adapter updates; data persistence is separate from compatibility.

## 0.1.1 menu revision
User requested management entry on the right of the avatar row and native select switching. Implemented runtime/menu.cjs, embedded only into the marked account action renderer. Removed standalone account management menu row. Added direct pick(id) command path. Actual browser DOM checks: 9 passed, covering right-side placement, separate management click, switching, busy/expired disable, and failure restore. Existing 19 tests passed. Reviewer verified real Hyt/Rf event contracts, return values, disposal, and deployed syntax; no blockers. Installed 0.1.1; only workbench native file changed; all backup hashes remain valid. User window not restarted. Real two-account continuation acceptance remains pending.
