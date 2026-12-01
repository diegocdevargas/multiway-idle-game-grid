import { contextBridge, ipcRenderer } from 'electron'
import { CH, type GridAPI } from '../shared/ipc-contract'
import type { PaneState } from '../shared/types'

const api: GridAPI = {
  listAccounts: () => ipcRenderer.invoke(CH.listAccounts),
  addAccount: (serverId, nickname) => ipcRenderer.invoke(CH.addAccount, serverId, nickname),
  removeAccount: (id, wipe) => ipcRenderer.invoke(CH.removeAccount, id, wipe),
  reorderAccounts: ids => ipcRenderer.invoke(CH.reorderAccounts, ids),
  renameAccount: (id, n) => ipcRenderer.invoke(CH.renameAccount, id, n),
  setCredentials: (id, u, p) => ipcRenderer.invoke(CH.setCredentials, id, u, p),
  hasCredentials: id => ipcRenderer.invoke(CH.hasCredentials, id),
  getLoginUsers: () => ipcRenderer.invoke(CH.getLoginUsers),
  clearCredentials: id => ipcRenderer.invoke(CH.clearCredentials, id),
  openView: id => ipcRenderer.invoke(CH.openView, id),
  closeView: id => ipcRenderer.invoke(CH.closeView, id),
  reloadView: (id, hard) => ipcRenderer.invoke(CH.reloadView, id, hard),
  setLayout: rects => ipcRenderer.send(CH.setLayout, rects),
  setFocus: id => ipcRenderer.send(CH.setFocus, id),
  setOverlayOpen: open => ipcRenderer.send(CH.setOverlayOpen, open),
  getServers: () => ipcRenderer.invoke(CH.getServers),
  addServer: input => ipcRenderer.invoke(CH.addServer, input),
  getUsage: () => ipcRenderer.invoke(CH.getUsage),
  setGridCap: n => ipcRenderer.invoke(CH.setGridCap, n),
  setInjectionLevel: (serverId, level) => ipcRenderer.invoke(CH.setInjectionLevel, serverId, level),
  getInjectionLevels: () => ipcRenderer.invoke(CH.getInjectionLevels),
  markSleeping: (id, hours) => ipcRenderer.invoke(CH.markSleeping, id, hours),
  wake: id => ipcRenderer.invoke(CH.wake, id),
  setEco: (id, on) => ipcRenderer.invoke(CH.setEco, id, on),
  exportData: () => ipcRenderer.invoke(CH.exportData),
  importData: () => ipcRenderer.invoke(CH.importData),
  getMetrics: () => ipcRenderer.invoke(CH.getMetrics),
  onFullscreen: cb => {
    const h = (_e: unknown, on: boolean) => cb(on)
    ipcRenderer.on(CH.fullscreen, h)
    return () => { ipcRenderer.removeListener(CH.fullscreen, h) }
  },
  onZoomToggle: cb => {
    const h = (_e: unknown, id: string | null) => cb(id)
    ipcRenderer.on(CH.zoomToggle, h)
    return () => { ipcRenderer.removeListener(CH.zoomToggle, h) }
  },
  onPaneState: cb => {
    const h = (_e: unknown, id: string, s: PaneState) => cb(id, s)
    ipcRenderer.on(CH.paneState, h)
    return () => { ipcRenderer.removeListener(CH.paneState, h) }
  },
}
contextBridge.exposeInMainWorld('grid', api)
