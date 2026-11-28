import { app, BrowserWindow, Menu, nativeImage, Tray } from 'electron'
import { join } from 'node:path'
import { CH } from '../shared/ipc-contract'
import type { ViewManager } from './viewManager'

/**
 * Bandeja + menu com atalhos. Fechar a janela só ESCONDE (os jogos continuam rodando: é um app idle);
 * quem encerra de verdade é "Sair" (Ctrl+Q) ou o encerramento do sistema.
 * Atalhos são aceleradores do menu da janela, não globais: não tomam teclas de outros programas.
 */
export function installTray(win: BrowserWindow, views: ViewManager, isQuitting: () => boolean): { destroy(): void } {
  const show = () => { if (win.isDestroyed()) return; if (win.isMinimized()) win.restore(); win.show(); win.focus() }
  const toggleEco = () => views.setEco('all', views.ecoIds().length === 0)

  win.on('enter-full-screen', () => win.webContents.send(CH.fullscreen, true))
  win.on('leave-full-screen', () => win.webContents.send(CH.fullscreen, false))
  win.on('close', e => { if (!isQuitting()) { e.preventDefault(); win.hide() } })

  const template: Electron.MenuItemConstructorOptions[] = [
    { label: 'Mostrar idle-grid', click: show },
    { id: 'eco', label: 'Eco em todas (liga/desliga)', accelerator: 'CommandOrControl+E', click: toggleEco },
    { id: 'fullscreen', label: 'Tela cheia da janela', accelerator: 'F11', click: () => win.setFullScreen(!win.isFullScreen()) },
    { id: 'zoom', label: 'Ampliar/restaurar a conta em foco', accelerator: 'CommandOrControl+Shift+F', click: () => win.webContents.send(CH.zoomToggle, views.focusedPaneId()) },
    { id: 'hide', label: 'Esconder na bandeja', accelerator: 'CommandOrControl+Shift+H', click: () => win.hide() },
    { type: 'separator' },
    { id: 'quit', label: 'Sair', accelerator: 'CommandOrControl+Q', click: () => app.quit() },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'idle-grid', submenu: template }]))

  const image = nativeImage.createFromPath(join(__dirname, '../assets/tray.png'))
  const tray = new Tray(image.isEmpty() ? nativeImage.createEmpty() : image)
  tray.setToolTip('idle-grid')
  tray.setContextMenu(Menu.buildFromTemplate(template.filter(t => t.id !== 'hide')))
  tray.on('click', show)
  return { destroy: () => tray.destroy() }
}
