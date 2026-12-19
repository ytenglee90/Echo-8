import type { ProjectOpenPayload,ProjectPluginDescriptor } from '../protocols/files.ts';
import type { PluginDefinition } from './contracts.ts';

/** Admit only current plugin schemas. Unknown owners remain opaque and removable. */
export function prepareProjectData(payload: ProjectOpenPayload, definitions: ReadonlyMap<string, PluginDefinition>): ProjectOpenPayload {
  const seen=new Set<string>();
  const owners=new Map<string,string>();
  for (const definition of definitions.values()) for (const namespace of documentNamespaces(definition)) owners.set(namespace,definition.manifest.id);
  const descriptors:ProjectPluginDescriptor[]=payload.manifest.plugins.map(descriptor=>{
    if (seen.has(descriptor.id)) throw new Error('书籍包含重复插件描述：'+descriptor.id);
    seen.add(descriptor.id);
    const definition=definitions.get(descriptor.id);
    if (!definition) return structuredClone(descriptor);
    if (descriptor.dataVersion!==definition.manifest.dataVersion) throw new Error(`插件 ${descriptor.id} 只支持当前数据版本 ${definition.manifest.dataVersion}`);
    const namespaces=documentNamespaces(definition);
    for (const namespace of descriptor.namespaces) {
      if (owners.get(namespace)!==descriptor.id || !namespaces.includes(namespace)) throw new Error(`插件 ${descriptor.id} 包含不支持的命名空间 ${namespace}`);
    }
    return {id:descriptor.id,version:definition.manifest.version,dataVersion:definition.manifest.dataVersion,namespaces,available:true};
  });
  for (const namespace of Object.keys(payload.document.namespaces)) {
    const owner=owners.get(namespace);
    if (owner && !seen.has(owner)) throw new Error('书籍缺少命名空间所有者描述：'+owner);
  }
  return {...payload,manifest:{...payload.manifest,plugins:descriptors}};
}

function documentNamespaces(definition:PluginDefinition):string[] {
  return definition.manifest.namespaces.filter(namespace=>(definition.manifest.namespaceDomains[namespace]??'document')==='document');
}
