const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('onInstalled',callback=>{ipcRenderer.on('installed',()=>callback())});
contextBridge.exposeInMainWorld('publish',(op,data)=>ipcRenderer.invoke('publish',op,data));
