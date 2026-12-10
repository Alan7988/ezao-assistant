const fs=require('node:fs'),path=require('node:path'),{crc32}=require('node:zlib');
module.exports=async function unpack(file,tmp,excluded,omit,secret){
 const zip=await require('./reader.cjs').openPromise(file,{autoClose:false,strictFileNames:false});
 const rows=[],modes=new Set();let total=0;
 try{
  if(zip.entryCount>30000)throw Error('压缩包文件过多，请选择源码目录。');
  for await(const e of zip.eachEntry()){
   const name=e.fileName;
   if(name.endsWith('/'))continue;
   const parts=name.split('/');
   if(parts.some(p=>!p||/[\\:*?"<>|\x00-\x1f]|[. ]$|^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(p)))throw Error('压缩包包含不安全路径。');
   const mode=e.externalFileAttributes>>>16;
   if(parts.some(p=>omit.test(p)||/^(?:__MACOSX|\.DS_Store|\._.*|git~1|\.gitmodules|\.gitattributes)$/i.test(p))||
      ((mode&0xf000)&&(mode&0xf000)!==0x8000)||e.uncompressedSize>50*1024*1024){excluded.push(name);continue}
   total+=e.uncompressedSize;
   if(total>768*1024*1024)throw Error('解压内容过大，请单独选择源码目录。');
   rows.push({parts,e,mode});
  }
  const strip=rows.every(r=>r.parts.length>1&&r.parts[0]===rows[0].parts[0])&&!/^(src|app|lib|public|resources|scripts|tools|assets)$/i.test(rows[0]?.parts[0])&&!rows[0]?.parts[0].endsWith('.app');
  for(const {parts,e,mode} of rows){
   const rel=parts.slice(strip?1:0).join('/'),target=path.resolve(tmp,rel);
   if(!target.startsWith(path.resolve(tmp)+path.sep))throw Error('无效路径');
   const chunks=[];let size=0;
   for await(const chunk of await zip.openReadStreamPromise(e)){
    size+=chunk.length;if(size>e.uncompressedSize)throw Error('压缩包大小不符');chunks.push(chunk);
   }
   const bytes=Buffer.concat(chunks);
   if(size!==e.uncompressedSize||crc32(bytes)!==(e.crc32>>>0))throw Error('压缩包校验失败，请重新选择。');
   if(secret.test(bytes.toString('utf8'))){excluded.push(rel);continue}
   fs.mkdirSync(path.dirname(target),{recursive:true});
   fs.writeFileSync(target,bytes,{flag:'wx'});
   if((mode&0o111)||/\.(command|sh)$/i.test(rel))modes.add(rel);
  }
  return modes;
 }finally{zip.close()}
};