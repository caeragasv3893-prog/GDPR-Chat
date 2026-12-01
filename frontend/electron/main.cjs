const { app, BrowserWindow, ipcMain } = require('electron')
const path = require('node:path')
const net = require('node:net')
const { createInterface } = require('node:readline')

const isDevelopment = !app.isPackaged
const chatSockets = new Map()

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    show: false,
    frame: false,
    backgroundColor: '#313338',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  window.once('ready-to-show', () => window.show())
  const contentsId = window.webContents.id
  window.on('closed', () => chatSockets.get(contentsId)?.destroy())
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  if (isDevelopment) {
    window.loadURL('http://127.0.0.1:5173')
  } else {
    window.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  }
}

ipcMain.handle('chat:connect', (event) => {
  const contents = event.sender
  const id = contents.id
  const existing = chatSockets.get(id)
  if (existing) {
    if (!existing.pending && existing.writable) contents.send('chat:status', 'Ligado')
    return
  }

  const socket = net.createConnection({ host: '127.0.0.1', port: 12340 })
  chatSockets.set(id, socket)
  socket.setEncoding('utf8')
  const messages = createInterface({ input: socket, crlfDelay: Infinity })

  function notify(channel, value) {
    if (!contents.isDestroyed()) contents.send(channel, value)
  }

  socket.once('connect', () => notify('chat:status', 'Ligado'))
  messages.on('line', (text) => notify('chat:message', text))
  messages.on('error', () => socket.destroy())
  socket.once('close', () => {
    messages.close()
    chatSockets.delete(id)
    notify('chat:status', 'Desligado')
  })
})

ipcMain.handle('chat:send', (event, text) => {
  const socket = chatSockets.get(event.sender.id)
  if (!socket?.writable || socket.pending || typeof text !== 'string'
      || !text.trim() || /[\r\n]/.test(text) || text === 'exit') return false

  return new Promise((resolve) => {
    socket.write(text + '\n', (error) => resolve(!error))
  })
})

ipcMain.on('window:minimize', (event) => {
  BrowserWindow.fromWebContents(event.sender)?.minimize()
})

ipcMain.on('window:toggle-maximize', (event) => {
  const window = BrowserWindow.fromWebContents(event.sender)
  if (!window) return
  if (window.isMaximized()) window.unmaximize()
  else window.maximize()
})

ipcMain.handle('window:is-maximized', (event) => {
  return BrowserWindow.fromWebContents(event.sender)?.isMaximized() ?? false
})

ipcMain.on('window:close', (event) => {
  BrowserWindow.fromWebContents(event.sender)?.close()
})

app.whenReady().then(() => {
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
