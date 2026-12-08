/** Small bounded ZIP codec for portable file artifacts. Never extracts to the filesystem. */
export interface ZipEntry {path:string;data:Uint8Array<ArrayBuffer>}
const encoder=new TextEncoder();
function crc32(data:Uint8Array){let crc=0xffffffff;for(const byte of data){crc^=byte;for(let bit=0;bit<8;bit++)crc=crc&1?0xedb88320^(crc>>>1):crc>>>1;}return (crc^0xffffffff)>>>0;}
export function createZip(entries:ZipEntry[]):Blob {
  const local:BlobPart[]=[],central:BlobPart[]=[];let offset=0;
  for(const entry of entries){const name=encoder.encode(entry.path),checksum=crc32(entry.data),head=new Uint8Array(30+name.length),view=new DataView(head.buffer);view.setUint32(0,0x04034b50,true);view.setUint16(4,20,true);view.setUint16(6,0x0800,true);view.setUint32(14,checksum,true);view.setUint32(18,entry.data.length,true);view.setUint32(22,entry.data.length,true);view.setUint16(26,name.length,true);head.set(name,30);local.push(head,entry.data);
    const record=new Uint8Array(46+name.length),index=new DataView(record.buffer);index.setUint32(0,0x02014b50,true);index.setUint16(4,20,true);index.setUint16(6,20,true);index.setUint16(8,0x0800,true);index.setUint32(16,checksum,true);index.setUint32(20,entry.data.length,true);index.setUint32(24,entry.data.length,true);index.setUint16(28,name.length,true);index.setUint32(42,offset,true);record.set(name,46);central.push(record);offset+=head.length+entry.data.length;
  }
  const end=new Uint8Array(22),view=new DataView(end.buffer);view.setUint32(0,0x06054b50,true);view.setUint16(8,entries.length,true);view.setUint16(10,entries.length,true);view.setUint32(12,central.reduce((sum,part)=>sum+(part as Uint8Array).byteLength,0),true);view.setUint32(16,offset,true);return new Blob([...local,...central,end],{type:'application/zip'});
}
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
