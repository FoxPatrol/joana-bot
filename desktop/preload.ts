import { contextBridge, ipcRenderer } from 'electron';
import { BRIDGE_NAME, CHANNELS } from './consts.ts';

const api = {
  hasToken: (): Promise<boolean> => ipcRenderer.invoke(CHANNELS.hasToken),
  saveToken: (token: string) => ipcRenderer.invoke(CHANNELS.saveToken, token),
  download: () => ipcRenderer.invoke(CHANNELS.download),
  start: () => ipcRenderer.invoke(CHANNELS.start),
  stop: () => ipcRenderer.invoke(CHANNELS.stop),
  onLog: (listener: (text: string) => void) => {
    ipcRenderer.on(CHANNELS.log, (_event, text: string) => listener(text));
  },
  onProgress: (listener: (name: string, received: number, total: number) => void) => {
    ipcRenderer.on(CHANNELS.progress, (_event, name: string, received: number, total: number) => listener(name, received, total));
  },
  onRunning: (listener: (running: boolean) => void) => {
    ipcRenderer.on(CHANNELS.running, (_event, running: boolean) => listener(running));
  },
};

contextBridge.exposeInMainWorld(BRIDGE_NAME, api);

export type Api = typeof api;
