import { ZipCrc32,type ZipEntry } from './zip-writer.ts';
export { createZip } from './zip-writer.ts';
export type { ZipEntry } from './zip-writer.ts';
function crc32(data: Uint8Array): number { const crc = new ZipCrc32(); crc.update(data); return crc.finish(); }
export async function readZip(blob:Blob,limits={entries:30,bytes:1_024_000}):Promise<ZipEntry[]> {
  if(blob.size>limits.bytes)throw new Error('ZIP 文件超过大小上限');const bytes=new Uint8Array(await blob.arrayBuffer()),view=new DataView(bytes.buffer);let end=-1;
  for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(view.getUint32(i,true)===0x06054b50&&i+22+view.getUint16(i+20,true)===bytes.length){end=i;break;}
  if(end<0||view.getUint16(end+4,true)||view.getUint16(end+6,true))throw new Error('ZIP 目录无效或为分卷文件');
  const count=view.getUint16(end+10,true),start=view.getUint32(end+16,true),size=view.getUint32(end+12,true);if(count>limits.entries||start+size!==end)throw new Error('ZIP 目录超过上限或不受支持');
  const entries:ZipEntry[]=[],paths=new Set<string>();let cursor=start,total=0;
  for(let i=0;i<count;i++){
    if(cursor+46>end||view.getUint32(cursor,true)!==0x02014b50)throw new Error('ZIP 条目无效');const flags=view.getUint16(cursor+8,true),method=view.getUint16(cursor+10,true),checksum=view.getUint32(cursor+16,true),packed=view.getUint32(cursor+20,true),length=view.getUint32(cursor+24,true),nameLength=view.getUint16(cursor+28,true),extra=view.getUint16(cursor+30,true),comment=view.getUint16(cursor+32,true),offset=view.getUint32(cursor+42,true);
    if(cursor+46+nameLength+extra+comment>end||flags&1||![0,8].includes(method)||length>limits.bytes||(total+=length)>limits.bytes||offset+30>start||view.getUint32(offset,true)!==0x04034b50)throw new Error('ZIP 条目加密、格式不受支持或解压后超过上限');
    const path=new TextDecoder('utf-8',{fatal:true}).decode(bytes.slice(cursor+46,cursor+46+nameLength));cursor+=46+nameLength+extra+comment;
    if(path.startsWith('/')||/[\\\u0000-\u001f:]/u.test(path)||path.split('/').some(part=>part==='..'||part==='.')||paths.has(path.toLowerCase()))throw new Error('ZIP 路径无效或重复');paths.add(path.toLowerCase());
    const localName=view.getUint16(offset+26,true),localExtra=view.getUint16(offset+28,true),dataStart=offset+30+localName+localExtra;if(dataStart+packed>start)throw new Error('ZIP 数据越界');
    const localPath=new TextDecoder('utf-8',{fatal:true}).decode(bytes.slice(offset+30,offset+30+localName));if(localPath!==path||view.getUint16(offset+8,true)!==method)throw new Error('ZIP 本地目录不一致');
    const compressed=bytes.slice(dataStart,dataStart+packed);let data=compressed;
    if(method===8){const reader=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(),parts:Uint8Array[]= [];let received=0;try{while(true){const part=await reader.read();if(part.done)break;received+=part.value.length;if(received>length||received>limits.bytes)throw new Error('ZIP 解压内容超过声明大小');parts.push(part.value);}}finally{await reader.cancel();}data=new Uint8Array(received);let at=0;for(const part of parts){data.set(part,at);at+=part.length;}}
    if(data.length!==length||crc32(data)!==checksum)throw new Error('ZIP 附件校验失败');if(!path.endsWith('/'))entries.push({path,data});
  }
  if(cursor!==end)throw new Error('ZIP 目录长度无效');return entries;
}
