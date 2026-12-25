// Browser storage backup/restore & quota utilities
window.SWStorage = (function () {
  async function estimate() {
    if (navigator.storage && navigator.storage.estimate) {
      return navigator.storage.estimate();
    }
    return { usage: null, quota: null };
  }

  async function downloadFullBackup() {
    const snapshot = await window.SWDB.exportAll();
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `stock-watcher-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    return { ok: true, stores: Object.keys(snapshot.stores).length };
  }

  async function restoreFullBackup(file, { merge = false } = {}) {
    const text = await file.text();
    const snapshot = JSON.parse(text);
    return window.SWDB.restoreAll(snapshot, { merge });
  }

  return { estimate, downloadFullBackup, restoreFullBackup };
})();
