#!/usr/bin/env python3
"""Lightweight governance starter. Python 3.10+, standard library only."""
from __future__ import annotations
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[1]
PROJECT = Path('docs/project')
REQUIRED = ['AGENTS.md', 'docs/CONSTITUTION.md', 'docs/INDEX.md',
            *['docs/governance/'+x+'.md' for x in ('workflow','continuous-evolution','quality','security-release','knowledge-collaboration','brownfield-governance')],
            *['docs/knowledge/'+x+'.md' for x in ('architecture','interaction-ui','data-runtime')],
            *['docs/project/'+x for x in ('profile.json','module-catalog.json','capability-catalog.json','verification.json','architecture-baseline.md','requirements.md','decisions.md','debt-handoff.md')],
            *['docs/templates/'+x+'.md' for x in ('project-init','feature-task','module-contract','state-machine','evolution-adr')],
            'docs/project/brownfield-adoption.json',
            *['docs/templates/brownfield/'+x+'.md' for x in ('START-HERE','architecture-audit','as-is-architecture','to-be-architecture','gap-analysis','transition-architecture','refactoring-backlog','behavior-baseline','compatibility-matrix')]]
MECHANISMS = ('ui','interaction','command_query','domain','shared_services','plugins_extensions','core','data_state','infrastructure','security','performance','verification','continuous_evolution','knowledge')
STATUSES = ('planned','implemented','verified','deprecated','retired')
ID = re.compile(r'^[A-Za-z0-9][A-Za-z0-9_.:-]*$')
# Deliberately limited heuristic. No alias resolution or full language parsing.
IMPORT = re.compile(r'''(?:\b(?:import|export)\s+(?:[^;"'`]*?\bfrom\s+)?|\b(?:import|require)\s*\(\s*)["'](\.{1,2}/[^"'\r\n]+)["']''',re.MULTILINE)
EXTENSIONS = {'.js','.jsx','.ts','.tsx','.mjs','.cjs','.mts','.cts'}
SKIP = {'node_modules','.git','dist','build','coverage','vendor'}


def nonempty(x):
    return isinstance(x,str) and bool(x.strip())


def relpath(x):
    if not nonempty(x) or '\\' in x or ':' in x or '\x00' in x:
        return False
    p=PurePosixPath(x)
    return not p.is_absolute() and '..' not in p.parts and p.as_posix() not in ('.','') and p.as_posix()==x


def under(p, prefix):
    return p == prefix or p.startswith(prefix + '/')


def load(root, filename, errors):
    try:
        data=json.loads((root/PROJECT/filename).read_text(encoding='utf-8'))
        if not isinstance(data,dict): raise ValueError('expected a JSON object')
        return data
    except (OSError,UnicodeError,ValueError) as e:
        errors.append(f'{filename}: {e}')
        return {}


def arr(data,key,errors):
    v=data.get(key)
    if not isinstance(v,list):
        errors.append(f'{key}: expected array')
        return []
    return v


def rowid(row,kind,seen,errors):
    if not isinstance(row,dict):
        errors.append(f'{kind}: entry must be object'); return None
    k=row.get('id')
    if not isinstance(k,str) or not ID.fullmatch(k):
        errors.append(f'{kind}: invalid id {k!r}'); return None
    if k in seen:
        errors.append(f'{kind}: duplicate id {k}'); return None
    seen.add(k)
    return k


def safe_path(root,value):
    if not relpath(value): return None
    try:
        path=(root/value).resolve()
        return path if path.is_relative_to(root) else None
    except (OSError,RuntimeError):
        return None


def check_instruction_records(root, ready, errors, notes):
    # Record validation only: not a Codex runtime hook or security boundary.
    files=('skill-catalog.json','instruction-registry.json')
    spec=('docs/governance/skill-governance.md','docs/governance/instruction-governance.md','docs/governance/context-governance.md','docs/templates/skill-conflict-audit.md')
    if not any((root/PROJECT/f).exists() for f in files) and not any((root/f).exists() for f in spec):
        notes.append('LEGACY: skill/instruction governance records absent; not reviewed by this checker.')
        return
    for f in spec:
        if not (root/f).is_file(): errors.append(f'Missing: {f}')
    catalog,registry=(load(root,f,errors) for f in files)
    for data,label in ((catalog,'skill-catalog'),(registry,'instruction-registry')):
        if type(data.get('schema_version')) is not int or data['schema_version']!=1: errors.append(f'{label}: schema_version must be 1')
    skills=set(); sources=set(); conflicts=set(); unresolved=False
    for row in arr(catalog,'skills',errors):
        k=rowid(row,'skill',skills,errors)
        if not k: continue
        for field in ('name','source','scope','revision','purpose','evidence'):
            if not nonempty(row.get(field)): errors.append(f'Skill {k}: missing {field}')
        if row.get('status') not in ('pending','reference','allowed','manual-only','blocked','retired'): errors.append(f'Skill {k}: invalid status')
        if row.get('invocation') not in ('observed-implicit','observed-explicit','unknown','not-observed'): errors.append(f'Skill {k}: invalid invocation')
    for row in arr(registry,'sources',errors):
        k=rowid(row,'instruction source',sources,errors)
        if not k: continue
        for field in ('kind','source','scope','evidence'):
            if not nonempty(row.get(field)): errors.append(f'Instruction source {k}: missing {field}')
        if row.get('load_state') not in ('loaded','discovered','unknown'): errors.append(f'Instruction source {k}: invalid load_state')
    for row in arr(registry,'conflicts',errors):
        k=rowid(row,'instruction conflict',conflicts,errors)
        if not k: continue
        refs=row.get('source_ids')
        if not isinstance(refs,list) or not all(isinstance(x,str) and x in sources for x in refs) or len(set(refs))<2: errors.append(f'Instruction conflict {k}: requires at least two known source_ids')
        for field in ('evidence','impact'):
            if not nonempty(row.get(field)): errors.append(f'Instruction conflict {k}: missing {field}')
        for field in ('resolution','approval_ref'):
            if not isinstance(row.get(field),str): errors.append(f'Instruction conflict {k}: {field} must be string')
        if row.get('status') not in ('open','resolved'): errors.append(f'Instruction conflict {k}: invalid status')
        if row.get('status')=='resolved':
            if not nonempty(row.get('resolution')): errors.append(f'Instruction conflict {k}: resolved requires resolution')
        else: unresolved=True
    status=registry.get('status')
    if status not in ('draft','reviewed','blocked'): errors.append('Instruction registry: invalid status')
    if not isinstance(registry.get('review_evidence'),str): errors.append('Instruction registry: review_evidence must be string')
    if not all(nonempty(x) for x in arr(registry,'limitations',errors)): errors.append('Instruction registry: limitations must be nonempty strings')
    if status=='reviewed':
        if not nonempty(registry.get('review_evidence')) or not sources: errors.append('Reviewed instruction registry requires review_evidence and at least one source')
        if unresolved: errors.append('Reviewed instruction registry contains unresolved conflicts')
    if ready and (status!='reviewed' or unresolved): errors.append('Instruction governance review not ready; review sources and resolve conflicts.')
    if status!='reviewed' or unresolved: notes.append('INSTRUCTION DRAFT/BLOCKED: do not execute affected tasks; resolve conflicts before ready.')
    notes.append('Skill/instruction records checked structurally only; runtime loading, invocation and approval not authenticated.')


def check(root:Path,ready=False,quiet=False):
    root=root.resolve(); errors=[]; notes=[]
    for file in REQUIRED:
        if not (root/file).is_file(): errors.append(f'Missing: {file}')
    check_instruction_records(root,ready,errors,notes)
    p=load(root,'profile.json',errors)
    m=load(root,'module-catalog.json',errors)
    c=load(root,'capability-catalog.json',errors)
    v=load(root,'verification.json',errors)
    mode=p.get('development_mode','greenfield')
    if mode not in ('greenfield','brownfield'): errors.append('profile.development_mode must be greenfield or brownfield')
    if mode=='brownfield':
        a=load(root,'brownfield-adoption.json',errors)
        ast=a.get('status')
        if ast not in ('draft','approved'): errors.append('Brownfield adoption status must be draft or approved')
        fields=('approved_by','approval_ref','baseline_ref','behavior_baseline_ref','transition_plan_ref','protection_evidence_ref')
        for key in fields:
            if not isinstance(a.get(key),str): errors.append(f'Brownfield adoption {key}: expected string')
            elif ast=='approved' and not nonempty(a[key]): errors.append(f'Approved brownfield adoption requires {key}')
        if not isinstance(a.get('limitations'),list) or not all(nonempty(x) for x in a.get('limitations',[])):
            errors.append('Brownfield adoption limitations: expected array of nonempty strings')
        if ast!='approved':
            if ready: errors.append('Brownfield adoption is not approved; setup is not ready.')
            else: notes.append('BROWNFIELD DRAFT: audit and protection evidence required before approved refactoring.')
        else: notes.append('Brownfield adoption record checked structurally only; approval and evidence not authenticated.')
    status=p.get('status')
    if status not in ('draft','approved'): errors.append('profile.status must be draft or approved')
    for key in ('name','approved_by','product_goal','architecture_style'):
        if not isinstance(p.get(key),str): errors.append(f'profile.{key}: expected string')
    for key in ('non_goals','quality_targets'):
        arr(p,key,errors)
    mechs=p.get('mechanisms')
    if not isinstance(mechs,dict): errors.append('mechanisms: expected object'); mechs={}
    for key in MECHANISMS:
        if key not in mechs: errors.append(f'Missing mechanism: {key}')
    for key,val in mechs.items():
        if not isinstance(val,dict) or val.get('status') not in ('undecided','now','later','not-applicable') or not isinstance(val.get('reason'),str):
            errors.append(f'Mechanism {key}: invalid status/reason'); continue
        if status=='approved' and (val['status']=='undecided' or not nonempty(val['reason'])):
            errors.append(f'Approved profile: decide and explain {key}')
    if status=='approved':
        for key in ('name','approved_by','product_goal','architecture_style'):
            if not nonempty(p.get(key)): errors.append(f'Approved profile requires {key}')
        if not p.get('quality_targets'): errors.append('Approved profile requires quality_targets')
    elif ready: errors.append('Profile is not approved; setup is not ready.')
    else: notes.append('DRAFT: no approved architecture yet.')
    modules=set(); caps=set(); commands=set(); ruleids=set()
    for row in arr(m,'modules',errors):
        k=rowid(row,'module',modules,errors)
        if not k: continue
        for key in ('owner','responsibility'):
            if not nonempty(row.get(key)): errors.append(f'Module {k}: missing {key}')
        s=row.get('status')
        if s not in STATUSES: errors.append(f'Module {k}: invalid status')
        path=safe_path(root,row.get('path'))
        if path is None: errors.append(f'Module {k}: unsafe path')
        elif s in ('implemented','verified') and not path.exists(): errors.append(f'Module {k}: implemented path missing')
        if not isinstance(row.get('public_contracts'),list) or not all(nonempty(x) for x in row.get('public_contracts',[])):
            errors.append(f'Module {k}: invalid public_contracts')
    for row in arr(c,'capabilities',errors):
        k=rowid(row,'capability',caps,errors)
        if not k: continue
        if not isinstance(row.get('provider'),str) or row['provider'] not in modules: errors.append(f'Capability {k}: unknown provider')
        for key in ('version','contract','evidence'):
            if not nonempty(row.get(key)): errors.append(f'Capability {k}: missing {key}')
        if row.get('status') not in STATUSES: errors.append(f'Capability {k}: invalid status')
    if ready and not modules: errors.append('Ready setup requires a module catalog (planned entries allowed).')
    roots=[]
    for val in arr(v,'source_roots',errors):
        path=safe_path(root,val)
        if path is None or not path.is_dir(): errors.append(f'Invalid/missing source root: {val!r}')
        else: roots.append(path)
    rules=[]
    for row in arr(v,'forbidden_imports',errors):
        k=rowid(row,'rule',ruleids,errors)
        if not k: continue
        if not all(safe_path(root,row.get(key)) is not None for key in ('from','to')): errors.append(f'Rule {k}: invalid from/to path')
        elif not all((root/row[key]).exists() for key in ('from','to')): errors.append(f'Rule {k}: from/to path missing')
        else: rules.append(row)
    if rules and not roots: errors.append('Import rules require source_roots.')
    for row in arr(v,'commands',errors):
        k=rowid(row,'command',commands,errors)
        if not k: continue
        argv=row.get('argv')
        if not isinstance(argv,list) or not argv or not all(nonempty(x) and '\x00' not in x for x in argv): errors.append(f'Command {k}: invalid argv')
    for val in arr(v,'required_checks',errors):
        if not isinstance(val,str) or val not in commands: errors.append(f'Required check not configured: {val!r}')
    if not commands: notes.append('No project verification commands configured; application not verified.')
    if not rules: notes.append('No import rules configured; dependency boundaries not checked.')
    else:
        scanned=0; edges=0; visited=set(); rule_sources={r['id']:0 for r in rules}
        for source in roots:
            for f in source.rglob('*'):
                if not f.is_file() or f.suffix not in EXTENSIONS or f.is_symlink() or any(part in SKIP for part in f.relative_to(root).parts): continue
                f=f.resolve()
                if not f.is_relative_to(root) or f in visited: continue
                visited.add(f); scanned+=1
                origin=f.relative_to(root).as_posix()
                for r in rules:
                    if under(origin,r['from']): rule_sources[r['id']]+=1
                try: content=f.read_text(encoding='utf-8')
                except (OSError,UnicodeError) as e: errors.append(f'{origin}: {e}'); continue
                for hit in IMPORT.finditer(content):
                    edges+=1
                    target=(f.parent/hit.group(1)).resolve()
                    if not target.is_relative_to(root): continue
                    dest=target.relative_to(root).as_posix()
                    for r in rules:
                        if under(origin,r['from']) and under(dest,r['to']):
                            errors.append(f"{r['id']}: {origin}:{content.count(chr(10),0,hit.start())+1} -> {dest}")
        for k,n in rule_sources.items():
            if n==0: errors.append(f'Rule {k}: no JS/TS files scanned in from scope; check coverage.')
        notes.append(f'Heuristic JS/TS relative import scan: {scanned} files, {edges} matches. Not a complete dependency analysis.')
    if not quiet:
        for n in notes: print('NOTE:',n)
        for e in errors: print('FAIL:',e,file=sys.stderr)
        print(f'Governance check: {"FAILED" if errors else "PASSED (limited scope)"}.')
    return errors, v


def install(target,name,mode="greenfield"):
    target=target.resolve()
    if target==ROOT or ROOT in target.parents: raise ValueError('Target must be outside the toolkit directory.')
    files=[Path('AGENTS.md'), Path('BOOTSTRAP.md')]
    # Preflight source before any writes (also supports installs from a nested kit).
    for rel in files:
        if not (ROOT/rel).is_file(): raise ValueError(f'Missing source file: {rel}')
    for folder in ('docs','tools'):
        files.extend(p.relative_to(ROOT) for p in (ROOT/folder).rglob('*') if p.is_file() and '__pycache__' not in p.parts and p.suffix!='.pyc')
    # No overwrites; refuse symlinks or file-as-parent before writing.
    conflicts=[]
    for rel in files:
        dst=target/rel
        if dst.exists() or dst.is_symlink(): conflicts.append(str(rel)); continue
        for parent in dst.parents:
            if parent==target.parent: break
            if parent.is_symlink() or (parent.exists() and not parent.is_dir()): conflicts.append(str(parent)); break
    if conflicts: raise ValueError('Installation refused; existing paths (nothing copied): '+', '.join(sorted(set(conflicts))))
    for rel in files:
        dst=target/rel; dst.parent.mkdir(parents=True,exist_ok=True)
        if rel==PROJECT/'profile.json':
            p=json.loads((ROOT/rel).read_text(encoding='utf-8')); p['name']=name; p['development_mode']=mode
            with dst.open('x',encoding='utf-8') as out: json.dump(p,out,ensure_ascii=False,indent=2); out.write('\n')
        else:
            with (ROOT/rel).open('rb') as inp,dst.open('xb') as out: shutil.copyfileobj(inp,out)
    print(f'Installed {len(files)} files to {target}. Mode: {mode}. Profile is draft; no business code created.')
    return 0


def run_step(root: Path, row: dict) -> int:
    """Use Echo-8's native package scripts without installing or repairing dependencies."""
    argv = row['argv']
    if argv[0] != 'pnpm':
        return subprocess.run(argv, cwd=root, check=False).returncode
    # Windows needs a resolved .cmd shim. Only pass declared script names to it.
    if argv != ['pnpm', 'run', row['id']] or not ID.fullmatch(row['id']):
        raise ValueError(f"Unexpected pnpm command for {row['id']}")
    executable = shutil.which('pnpm.cmd' if os.name == 'nt' else 'pnpm')
    if not executable:
        raise FileNotFoundError('pnpm is required to run project checks')
    env = {k: v for k, v in os.environ.items() if k.lower() != 'pnpm_config_verify_deps_before_run'}
    env['COREPACK_ENABLE_NETWORK'] = '0'
    env['pnpm_config_verify_deps_before_run'] = 'error'
    # pnpm 11 may choose a different store layout outside the original install environment.
    state = root / 'node_modules' / '.pnpm-workspace-state-v1.json'
    key = 'pnpm_config_enable_global_virtual_store'
    if state.is_file() and not any(k.lower() == key for k in env):
        info = json.loads(state.read_text(encoding='utf-8'))
        settings = info.get('settings') if isinstance(info, dict) else None
        layout = settings.get('enableGlobalVirtualStore') if isinstance(settings, dict) else None
        if isinstance(layout, bool):
            env[key] = str(layout).lower()
    return subprocess.run([executable, *argv[1:]], cwd=root, env=env, check=False).returncode


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    sub=parser.add_subparsers(dest='action',required=True)
    s=sub.add_parser('install'); s.add_argument('target',type=Path); s.add_argument('--name',required=True); s.add_argument('--mode',choices=('greenfield','brownfield'),default='greenfield')
    s=sub.add_parser('check'); s.add_argument('--ready',action='store_true')
    sub.add_parser('verify')
    args=parser.parse_args()
    try:
        if args.action=='install':
            if not nonempty(args.name): raise ValueError('Name cannot be empty')
            return install(args.target,args.name,args.mode)
        errors,cfg=check(ROOT,ready=(args.action=='verify' or getattr(args,'ready',False)))
        if errors: return 1
        if args.action=='check': return 0
        if not cfg['commands']:
            print('FAIL: no project commands configured; verification not performed.',file=sys.stderr); return 1
        commands = cfg['commands']
        for index, row in enumerate(commands):
            print('RUN:',row['id'],json.dumps(row['argv'],ensure_ascii=False),flush=True)
            try:
                code = run_step(ROOT, row)
                print(f"{row['id']}: exit {code}", flush=True)
            except (OSError, ValueError) as e:
                print(f"{row['id']}: not executed: {e}", file=sys.stderr)
                code = 1
            if code:
                print(f"Configured verification commands: FAILED at {row['id']}", file=sys.stderr)
                remaining = [item['id'] for item in commands[index + 1:]]
                if remaining:
                    print('SKIPPED:', ', '.join(remaining), file=sys.stderr)
                return 1
        print('Configured verification commands: PASSED (configured checks only)')
        return 0
    except (OSError,ValueError) as e:
        print('FAIL:',e,file=sys.stderr); return 1

if __name__=='__main__': sys.exit(main())
