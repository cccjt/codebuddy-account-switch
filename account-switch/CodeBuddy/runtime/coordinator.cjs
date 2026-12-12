'use strict';
class Coordinator {
  constructor(host) { this.host = host; this.running = false; }
  async switchTo(id) {
    if (this.running) throw Error('SWITCH_IN_PROGRESS');
    this.running = true;
    const h = this.host;
    let lease, before, journal, historyStarted = false, activationStarted = false, release = true;
    try {
      lease = await h.acquire();
      await h.assertIdle();
      before = await h.capture();
      if (before?.account?.uid === id) return {changed: false};
      const target = await h.prepare(id);
      if (target?.account?.uid !== id) throw Error('TARGET_IDENTITY_MISMATCH');
      journal = await h.prepareHistory(before, target);
      await h.assertIdle();
      historyStarted = true;
      await h.applyHistory(journal);
      activationStarted = true;
      await h.activate(target);
      await h.reconfigure();
      await h.verify(target, journal);
      await h.finish(journal, true);
      return {changed: true};
    } catch (error) {
      if (journal || historyStarted || activationStarted) {
        try {
          if (historyStarted) await h.restoreHistory(journal);
          if (activationStarted && before) await h.activate(before);
          if (historyStarted || activationStarted) await h.reconfigure();
          await h.finish(journal, false);
        } catch (rollbackError) {
          release = false;
          throw new AggregateError([error, rollbackError], 'RECOVERY_REQUIRED');
        }
      }
      throw error;
    } finally {
      try { if (lease && release) await h.release(lease); } finally { this.running = false; }
    }
  }
}
module.exports = {Coordinator};
