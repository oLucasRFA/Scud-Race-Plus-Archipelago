'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('scudMotion', {
  select: slot => ipcRenderer.send('scud-motion-select', slot),
  onSample: callback => { ipcRenderer.on('scud-motion-data', (_, sample) => callback(sample)); },
});
