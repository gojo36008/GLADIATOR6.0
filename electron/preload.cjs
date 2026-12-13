const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("gladiator", {
  getConfig: () => ipcRenderer.invoke("config:get"),
  setConfig: (value) => ipcRenderer.invoke("config:set", value),
  health: () => ipcRenderer.invoke("system:health"),
  weather: (city) => ipcRenderer.invoke("data:weather", city),
  headlines: (topic) => ipcRenderer.invoke("data:headlines", topic),
  dictionary: (word) => ipcRenderer.invoke("data:dictionary", word),
  tts: (text) => ipcRenderer.invoke("voice:tts", text),
  conversation: (prompt, history) => ipcRenderer.invoke("conversation:send", prompt, history),
  action: (payload) => ipcRenderer.invoke("action:execute", payload),
});
