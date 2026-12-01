const { contextBridge, ipcRenderer } = require('electron')

function subscribe(channel, callback) {
  const listener = (_event, value) => callback(value)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

contextBridge.exposeInMainWorld('electronAPI', Object.freeze({
  minimize: () => ipcRenderer.send('window:minimize'),
  toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
  close: () => ipcRenderer.send('window:close'),
  isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
  connectChat: () => ipcRenderer.invoke('chat:connect'),
  sendChat: (text) => ipcRenderer.invoke('chat:send', text),
  onChatStatus: (callback) => subscribe('chat:status', callback),
  onChatMessage: (callback) => subscribe('chat:message', callback),
}))
