import { initialState, validate, migrate, backup } from "./model.js";
export const KEY = "adhkaar_app_v2";
export const LEGACY_KEY = "azkaar_app_v1";
export const RECOVERY_KEY = "adhkaar_before_import_v2";
export const LEGACY_BACKUP_KEY = "azkaar_app_v1_original_backup";
const LOCK = "adhkaar-v2-write";
// Firefox checkpoints localStorage snapshots at task boundaries. Yield while still
// holding the lock so another tab cannot read a pre-checkpoint snapshot. Message
// tasks avoid the one-second throttling of background-tab timers.
const checkpoint = () =>
  new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      channel.port2.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });

// Every persistent mutation re-reads the latest snapshot inside an origin-wide lock.
// No unsafe last-writer-wins fallback: older browsers remain explicitly session-only.
export class Store {
  constructor({ storage, locks, onChange = () => {} }) {
    this.storage = storage;
    this.locks = locks;
    this.onChange = onChange;
    this.state = initialState();
    this.mode = "saved";
    this.message = "";
    this.raw = null;
    this.queue = Promise.resolve();
    this.pending = 0;
    this.initialized = false;
    this.dirty = false;
  }
  get needsLeaveWarning() {
    return this.pending > 0 || (this.mode === "session" && this.dirty);
  }
  locked(fn) {
    return this.locks.request(LOCK, async () => {
      await checkpoint();
      try {
        return fn();
      } finally {
        await checkpoint();
      }
    });
  }
  emit() {
    this.onChange(this.state, this);
  }
  volatile(message) {
    this.mode = "session";
    this.message = message;
  }
  async init() {
    const load = () => {
      try {
        const current = this.storage.getItem(KEY);
        this.raw = current;
        if (current !== null) this.state = validate(JSON.parse(current));
        else {
          const legacy = this.storage.getItem(LEGACY_KEY);
          this.raw = legacy;
          if (legacy !== null) {
            this.state = migrate(legacy);
            if (this.locks) {
              // Never modify the original legacy key. An extra exact copy aids recovery.
              if (this.storage.getItem(LEGACY_BACKUP_KEY) === null)
                this.storage.setItem(LEGACY_BACKUP_KEY, legacy);
              this.storage.setItem(KEY, JSON.stringify(this.state));
            }
            this.message =
              "Existing counters and layouts imported. Old name-based history is marked as legacy.";
          } else if (this.locks)
            this.storage.setItem(KEY, JSON.stringify(this.state));
        }
        if (!this.locks)
          this.volatile(
            "Session only on this connection. Changes are not saved; export in Settings before closing. Existing saved data is untouched. HTTPS enables coordinated saving in supported browsers.",
          );
      } catch (error) {
        this.volatile(
          `Saved data could not be loaded or saved. It was not overwritten. Export this session before closing. ${error.message}`,
        );
      }
    };
    if (this.locks) {
      try {
        await this.locked(load);
      } catch {
        this.locks = undefined;
        load();
        this.volatile(
          "Session only: browser coordination is unavailable. Export in Settings before closing. Existing saved data is untouched.",
        );
      }
    } else load();
    this.initialized = true;
    this.emit();
    return this;
  }
  transact(change) {
    this.pending++;
    const task = async () => {
      const mutate = () => {
        let latest = this.state;
        if (this.mode === "saved") {
          try {
            const raw = this.storage.getItem(KEY);
            if (raw === null)
              throw new Error("Saved data was removed in another tab.");
            latest = validate(JSON.parse(raw));
          } catch (error) {
            this.volatile(
              `Storage changed unexpectedly. Your session is retained; export it before closing. ${error.message}`,
            );
          }
        }
        const next = structuredClone(latest);
        change(next);
        next.revision = latest.revision + 1;
        validate(next);
        if (this.mode === "saved") {
          try {
            this.storage.setItem(KEY, JSON.stringify(next));
          } catch {
            this.volatile(
              "Changes are only in this tab: browser storage is full or unavailable. Export a backup before closing. Use Import / restore to save it again when storage is available.",
            );
          }
        }
        this.state = next;
        this.dirty = this.mode === "session";
        this.emit();
      };
      if (this.locks) await this.locked(mutate);
      else mutate();
    };
    const result = this.queue.then(task);
    this.queue = result.catch(() => {});
    return result.finally(() => {
      this.pending--;
    });
  }
  sync() {
    if (!this.initialized || this.mode !== "saved") return;
    try {
      const raw = this.storage.getItem(KEY);
      if (raw === null) throw new Error("Saved data was removed.");
      const next = validate(JSON.parse(raw));
      if (
        next.revision !== this.state.revision ||
        JSON.stringify(next) !== JSON.stringify(this.state)
      ) {
        this.state = next;
        this.emit();
      }
    } catch {
      this.volatile(
        "Saved data changed or was removed outside this tab. Export this retained session before closing.",
      );
      this.dirty = true;
      this.emit();
    }
  }
  async export() {
    await this.queue;
    return backup(this.state);
  }
  async replace(data) {
    validate(data);
    if (!this.locks)
      throw new Error(
        "Restoring saved data requires Web Locks support. Use a current browser over HTTPS or localhost.",
      );
    const task = () =>
      this.locked(() => {
        // Abort replacement if recovery cannot be written. Preserve raw corruption, too.
        const old = this.storage.getItem(KEY);
        const recovery = {
          format: "adhkaar-recovery",
          saved: old,
          session: backup(this.state),
        };
        this.storage.setItem(RECOVERY_KEY, JSON.stringify(recovery));
        const next = structuredClone(data);
        let rev = this.state.revision;
        try {
          rev = Math.max(rev, validate(JSON.parse(old)).revision);
        } catch {
          /* preserved above */
        }
        next.revision = rev + 1;
        validate(next);
        this.storage.setItem(KEY, JSON.stringify(next));
        this.state = next;
        this.mode = "saved";
        this.dirty = false;
        this.message =
          "Backup restored. A pre-import recovery copy is available below.";
        this.raw = null;
        this.emit();
      });
    const result = this.queue.then(task);
    this.queue = result.catch(() => {});
    return result;
  }
  recovery() {
    const raw = this.storage.getItem(RECOVERY_KEY);
    if (!raw) throw new Error("No pre-import recovery copy is available yet.");
    const r = JSON.parse(raw);
    if (r.format !== "adhkaar-recovery" || typeof r.session !== "string")
      throw new Error("Recovery copy is malformed.");
    return r;
  }
}
