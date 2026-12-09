// Bridge for the updater window
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("updater", {
  onStatus: cb => ipcRenderer.on("updater:status", (_e, s) => cb(s)),
  theme: () => ipcRenderer.invoke("updater:theme")
});
