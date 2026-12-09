import { contextBridge, ipcRenderer } from 'electron';
contextBridge.exposeInMainWorld('promptManagerDesktop', Object.freeze({
  chooseWorkspace: (): Promise<string | null> => ipcRenderer.invoke('choose-workspace'),
}));
