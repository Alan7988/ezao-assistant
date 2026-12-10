const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('publish',(op,data)=>ipcRenderer.invoke('publish',op,data));
