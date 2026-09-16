export async function setupPWA({ store, toast }) {
  const $ = (id) => document.getElementById(id);
  let installPrompt;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    $("install").hidden = false;
  });
  $("install").onclick = async () => {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
    } catch {
      toast("Use your browser menu to install this app.");
    }
    installPrompt = null;
    $("install").hidden = true;
  };
  window.addEventListener("appinstalled", () => {
    $("install").hidden = true;
    $("install-help").textContent =
      "Installed. Your data remains in this browser on this device.";
  });
  if (!import.meta.env.PROD) {
    $("offline-status").textContent =
      "Development mode. Offline caching is enabled in production builds only.";
    return;
  }
  if (!("serviceWorker" in navigator)) {
    $("offline-status").textContent =
      "Offline access is unavailable in this browser. Use HTTPS and a current browser.";
    return;
  }
  try {
    const registration = await navigator.serviceWorker.register("./sw.js", {
      scope: "./",
      updateViaCache: "none",
    });
    let updating = false;
    const ready = () => {
      $("offline-status").textContent =
        "Ready offline. This app can open without a connection on this device.";
    };
    navigator.serviceWorker.ready.then(ready);
    const showUpdate = () => {
      if (registration.waiting) $("update-banner").hidden = false;
    };
    showUpdate();
    registration.addEventListener("updatefound", () => {
      registration.installing?.addEventListener("statechange", (event) => {
        if (event.target.state === "installed") {
          if (navigator.serviceWorker.controller) showUpdate();
          else ready();
        }
        if (event.target.state === "redundant")
          $("offline-status").textContent =
            "Offline setup did not finish. Reconnect and reopen the app to retry.";
      });
    });
    $("update-app").onclick = async () => {
      await store.queue;
      if (store.mode !== "saved") {
        toast("Export your unsaved session before updating.");
        return;
      }
      if (registration.waiting) {
        updating = true;
        registration.waiting.postMessage("ACTIVATE_UPDATE");
      }
    };
    let hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", async () => {
      await store.queue;
      if (updating || hadController) {
        if (store.mode === "saved") location.reload();
        else
          toast(
            "App updated in another tab. Export your unsaved data before reloading.",
          );
      }
      hadController = true;
    });
    let checked = Date.now();
    window.addEventListener("focus", () => {
      if (Date.now() - checked > 3600000) {
        checked = Date.now();
        registration.update().catch(() => {});
      }
    });
  } catch {
    $("offline-status").textContent =
      "Offline setup failed. Check your connection and reopen over HTTPS; counting still works.";
  }
}
