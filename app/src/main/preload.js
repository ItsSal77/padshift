// The only bridge between the window and the rest of the app.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('padshift', {
  init: () => ipcRenderer.invoke('app:init'),
  art: () => ipcRenderer.invoke('art:load'),
  artModel: (id) => ipcRenderer.invoke('art:model', id),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  configure: (key, cfg) => ipcRenderer.invoke('device:config', { key, cfg }),
  rename: (key, nick) => ipcRenderer.invoke('device:rename', { key, nick }),
  forget: (key) => ipcRenderer.invoke('device:forget', { key }),
  hide: (key, path, hide) => ipcRenderer.invoke('device:hide', { key, path, hide }),
  core: (msg) => ipcRenderer.send('core:send', msg),
  drivers: () => ipcRenderer.invoke('drivers:status'),
  installDrivers: (which) => ipcRenderer.invoke('drivers:install', which),
  pickWallpaper: () => ipcRenderer.invoke('wallpaper:pick'),
  trayLabels: (labels) => ipcRenderer.invoke('tray:labels', labels),
  openLogs: () => ipcRenderer.invoke('open:logs'),
  openUrl: (url) => ipcRenderer.invoke('open:url', url),
  checkWindows: () => ipcRenderer.invoke('check:windows'),
  hidHideFix: (what, inst) => ipcRenderer.invoke('check:hidhide', { what, inst }),
  openDeviceManager: () => ipcRenderer.invoke('open:devmgmt'),
  applyUpdate: () => ipcRenderer.invoke('update:apply'),
  updateNotes: () => ipcRenderer.invoke('update:notes'),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  greet: () => ipcRenderer.invoke('app:greet'),
  openUpdates: () => ipcRenderer.invoke('update:open'),
  win: (what) => ipcRenderer.send('win', what),
  on: (channel, cb) => {
    const ok = ['core', 'core:states', 'drivers:progress', 'win:state', 'update', 'greet'];
    if (!ok.includes(channel)) return () => {};
    const h = (_e, data) => cb(data);
    ipcRenderer.on(channel, h);
    return () => ipcRenderer.removeListener(channel, h);
  },
});
