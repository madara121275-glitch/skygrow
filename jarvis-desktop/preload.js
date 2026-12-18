const { contextBridge, shell } = require("electron");
contextBridge.exposeInMainWorld("jarvisDesktop", {
  openExternal: (url) => {
    if (typeof url === "string" && /^https:\/\//i.test(url)) {
      return shell.openExternal(url);
    }
  }
});