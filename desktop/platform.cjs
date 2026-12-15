// Pass only the runtime target. No filesystem, IPC or installer API.
const {contextBridge}=require('electron');
contextBridge.exposeInMainWorld('universeTarget',process.platform+'-'+process.arch);
