// Safe bridge between the window and the Electron main process
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("tasky", {
  isDesktop: true,
  minimize: () => ipcRenderer.send("win:minimize"),
  toggleMaximize: () => ipcRenderer.send("win:toggle-maximize"),
  close: () => ipcRenderer.send("win:close"),
  isMaximized: () => ipcRenderer.invoke("win:is-maximized"),
  onMaximized: cb => ipcRenderer.on("win:maximized", (_e, v) => cb(v)),
  getSettings: () => ipcRenderer.invoke("settings:get"),
  setSettings: patch => ipcRenderer.invoke("settings:set", patch),
  applyLayout: () => ipcRenderer.invoke("settings:apply-layout"),
  info: () => ipcRenderer.invoke("app:info"),
  oauth: url => ipcRenderer.invoke("auth:oauth", url),
  setTheme: t => ipcRenderer.send("app:theme", t),
  onAnim: cb => ipcRenderer.on("win:anim", (_e, kind) => cb(kind))
});
