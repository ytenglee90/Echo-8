import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {BUILTIN_SKILLS} from '../src/plugins/ai-assistant/builtin-skills.ts';
import {skillBundleFromRecord} from '../src/plugins/ai-assistant/skill-bundle-layout.ts';
import {skillExportArtifact} from '../src/plugins/ai-assistant/skill-file-import.ts';
for(const [id,label]of [['collaboration-manager','collaboration-manager'],['builtin/novel-chapter-length','novel-chapter-length'],['builtin/prose-writing','prose-writing'],['builtin/fiction-longform','fiction-longform']]){
  const skill=BUILTIN_SKILLS.find(skill=>skill.id===id)!;const bundle=skillBundleFromRecord(skill),name=label+'-revision-'+skill.revision;
  const directory=join('artifacts','skills',name);await mkdir(directory,{recursive:true});await writeFile(join(directory,'SKILL.md'),bundle.markdown);
  for(const file of bundle.files){const path=join(directory,...file.path.split('/'));await mkdir(join(path,'..'),{recursive:true});await writeFile(path,file.text);}
  const exported=skillExportArtifact([{filename:name,...bundle}]);await writeFile(join('artifacts',name+'.zip'),new Uint8Array(await exported.blob.arrayBuffer()));
  console.log(JSON.stringify({id,revision:skill.revision,zip:join('artifacts',name+'.zip')}));
}
