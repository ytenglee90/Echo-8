import type { LocalBufferPortV1,LocalBufferReceipt,LocalBufferRecord,LocalBufferValue,LocalBufferWrite } from '../protocols/local-buffers.ts';
import { createId } from './contracts.ts';
import type { PersistenceStoreV1 } from './persistence-store.ts';

interface OwnedBuffer extends LocalBufferRecord { owner: string }
interface PendingWrite {
  running: boolean;
  latest: { record: OwnedBuffer; sequence: number };
  waiters: Array<{ sequence: number; token: string; resolve: (value: LocalBufferReceipt) => void; reject: (error: unknown) => void }>;
}
const MAX_BUFFER_UNITS = 1024 * 1024;
const MAX_BUFFERS = 32;
const storageKey = (owner: string, key: string) => JSON.stringify([owner, key]);

function checkName(value: string) {
  if (typeof value !== 'string' || !value || value.length > 240) throw new Error('Invalid local buffer identity');
}
function checkValue(value: LocalBufferValue): void {
  let units = 0, entries = 0;
  const seen = new Set<object>();
  const visit = (input: unknown, depth: number) => {
    if (++entries > 4096 || depth > 12) throw new Error('Local buffer structure exceeds its bounded input budget');
    if (typeof input === 'string') { units += input.length; return; }
    if (input === null || typeof input === 'boolean' || typeof input === 'number' && Number.isFinite(input)) return;
    if (typeof input !== 'object' || !input || seen.has(input) || !Array.isArray(input) && Object.getPrototypeOf(input) !== Object.prototype && Object.getPrototypeOf(input) !== null) throw new Error('Local buffers accept finite structured input only');
    seen.add(input);
    for (const [key, item] of Object.entries(input)) { units += key.length; visit(item, depth + 1); }
  };
  visit(value, 0);
  if (units > MAX_BUFFER_UNITS) throw new Error('Local input buffer exceeds one Mi UTF-16 units');
}

/** Storage coordination only: the owner interprets its versioned input schema. */
export class LocalBufferService {
  private readonly memory = new Map<string, OwnedBuffer>();
  private readonly pending = new Map<string, PendingWrite>();
  private sequence = 0;
  private readonly database: () => PersistenceStoreV1 | undefined;
  private readonly run: <T>(work: () => Promise<T>) => Promise<T>;
  constructor(database: () => PersistenceStoreV1 | undefined,
    run: <T>(work: () => Promise<T>) => Promise<T> = work => work()) { this.database=database; this.run=run; }

  private capture(owner:string,input:LocalBufferWrite):OwnedBuffer {
    checkName(input.key);checkName(input.format);checkValue(input.value);
    return {...structuredClone(input),owner,version:1,token:createId('input-buffer'),updatedAt:Date.now()};
  }

  private enqueue(key: string, record: OwnedBuffer): Promise<LocalBufferReceipt> {
    const sequence = ++this.sequence;
    let group = this.pending.get(key);
    if (!group) { group={running:false,latest:{record,sequence},waiters:[]}; this.pending.set(key,group); }
    group.latest={record,sequence};
    const active=group;
    const result=new Promise<LocalBufferReceipt>((resolve,reject) => active.waiters.push({sequence,token:record.token,resolve,reject}));
    const flush=() => {
      active.running=true;
      const completed=this.run(async () => {
        const captured=active.latest;
        const database=this.database();
        if (database) {
          if (await database.count('buffers')>=MAX_BUFFERS && !await database.read('buffers',key)) throw new Error('本机未恢复输入已满，请先恢复或明确放弃已有输入');
          await database.write([{store:'buffers',type:'put',key,value:captured.record}]);
        } else {
          if (this.memory.size>=MAX_BUFFERS && !this.memory.has(key)) throw new Error('Local input buffer capacity reached');
          this.memory.set(key,captured.record);
        }
        return {sequence:captured.sequence,token:captured.record.token,durable:Boolean(database)};
      });
      void completed.then(written => {
        const ready=active.waiters.filter(waiter=>waiter.sequence<=written.sequence);
        active.waiters=active.waiters.filter(waiter=>waiter.sequence>written.sequence);
        active.running=false;
        for(const waiter of ready) waiter.resolve({token:waiter.token,durable:written.durable&&waiter.token===written.token,
          ...(waiter.token!==written.token?{superseded:true}:{})});
        if(active.waiters.length) flush();
        else if(this.pending.get(key)===active) this.pending.delete(key);
      },error=>{
        if(this.pending.get(key)===active)this.pending.delete(key);
        for(const waiter of active.waiters)waiter.reject(error);
        active.waiters=[];
      });
    };
    if(!active.running)flush();
    return result;
  }

  forOwner(owner: string): LocalBufferPortV1 {
    checkName(owner);
    const read = async (key: string) => {
      checkName(key);
      const database = this.database();
      const stored = database ? await database.read<OwnedBuffer>('buffers', storageKey(owner, key)) : this.memory.get(storageKey(owner, key));
      if (!stored) return;
      if (stored.owner !== owner || stored.key !== key || stored.version !== 1 || typeof stored.token !== 'string') throw new Error('Invalid current local input buffer');
      const { owner: _owner, ...record } = stored;
      void _owner;
      return structuredClone(record);
    };
    return {
      version: 1,
      read,
      list: async () => {
        const database = this.database();
        const records: LocalBufferRecord[] = [];
        const accept = (value: OwnedBuffer) => {
          if (value.owner !== owner) return;
          if (value.version !== 1 || typeof value.key !== 'string' || typeof value.token !== 'string') throw new Error('Unsupported local input buffer');
          const { owner: _owner, ...record } = value;
          void _owner;
          records.push(structuredClone(record));
        };
        if (database) await database.scan<OwnedBuffer>('buffers', accept);
        else for (const record of this.memory.values()) accept(record);
        return records.sort((a,b) => b.updatedAt-a.updatedAt);
      },
      write: (input: LocalBufferWrite) => {
        const record=this.capture(owner,input);
        return this.enqueue(storageKey(owner,record.key),record);
      },
      replace: (input,expectedToken) => {
        checkName(expectedToken);const record=this.capture(owner,input),key=storageKey(owner,record.key);
        return this.run(async()=>{
          const database=this.database();
          const accepts=(current:OwnedBuffer|undefined)=>current?.owner===owner&&current.token===expectedToken;
          const replaced=database?await database.replace('buffers',key,record,accepts):accepts(this.memory.get(key));
          if(!replaced)throw new Error('输入已在其他窗口更新，保留了较新的内容');
          if(!database)this.memory.set(key,record);
          return {token:record.token,durable:Boolean(database)};
        });
      },
      remove: (key: string, expectedToken: string) => {
        checkName(key); checkName(expectedToken);
        return this.run(async () => {
          const database = this.database();
          const identity = storageKey(owner,key);
          if (database) return (await database.removeWhere<OwnedBuffer>('buffers', (value, entryKey) =>
            entryKey === identity && value.owner === owner && value.token === expectedToken)) === 1;
          const value = this.memory.get(identity);
          if (!value || value.token !== expectedToken) return false;
          return this.memory.delete(identity);
        });
      },
    };
  }
}
