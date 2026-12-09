// Bridge for the minimize edge tab
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("slider", {
  hover: open => ipcRenderer.send("slider:hover", open),
  open: () => ipcRenderer.send("slider:open"),
  drag: (y, done) => ipcRenderer.send("slider:drag", y, !!done),
  onTheme: cb => ipcRenderer.on("slider:theme", (_e, t) => cb(t))
});
