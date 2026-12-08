import type { CanvasControlPurpose } from '../protocols/canvas-control.ts';
import { connectionLabelOperation, extendedCanvasOperation, naturalColor, naturalTargetFilter, NATURAL_QUOTED_NAME, type ExtendedCanvasOperation } from './natural-canvas-rules.ts';
import { palettePresetIntent } from './palette-preset-intent.ts';
import { connectionColorIntent } from './connection-color-intent.ts';
import type { PalettePresetId } from '../protocols/appearance.ts';

/** Deterministic, conservative hints. Ambiguous requests retain the full path. */
export function canvasControlPurpose(prompt: string): CanvasControlPurpose {
  if (canvasContentTarget(prompt)) return 'content';
  if (relativePlacement(canvasIntentText(prompt)) || placementGap(canvasIntentText(prompt))) return 'move';
  prompt = canvasCommandText(prompt);
  const fields = [
    /颜色|改色|配色|#[0-9a-f]{6}/iu.test(prompt) ? 'appearance' : '',
    /移动|坐标|位置|对齐|横排|横着排|排(?:成|列)|[向往][上下左右]/u.test(prompt) ? 'move' : '',
    /分组|群组|连线|连接|连到|连起|连上|实线|虚线|线型|插入/u.test(prompt) ? 'structure' : '',
    /正文|续写|改写|设定|人物设计/u.test(prompt) ? 'content' : '',
    /新建|创建|生成/u.test(prompt) ? 'creation' : '',
  ].filter(Boolean);
  return fields.length === 1 ? fields[0] as CanvasControlPurpose : 'general';
}

export function isGeometryOnlyCanvasTask(prompt: string): boolean {
  return canvasControlPurpose(prompt) === 'move' &&
    !/正文|内容|历史|记忆|参考|根据|结合|依据|写着|提到|描述/u.test(canvasCommandText(prompt));
}

export function isFocusedCanvasContentTask(prompt: string): boolean {
  const text = canvasCommandText(prompt);
  const target = canvasContentTarget(prompt)?.names[0];
  return Boolean(target && !requestsCanvasHistory(prompt) && !/^(?:它|这个|这张|刚才|选中|当前|选区)/u.test(target) &&
    !/历史|记忆|参考|根据|结合|依据|同时|顺便|并且|然后|再把|分组|连线|群组|改色|主题|移动|删掉|新建/u.test(text));
}

export function requestsCanvasHistory(prompt: string): boolean {
  return /历史|记忆|回顾|最早|从头|完整对话|之前(?:定|说|确认|决定|的设定)|上次(?:定|说|确认|决定|的设定)|以前(?:定|说|确认|决定|的设定)|(?:根据|参考|结合|按照)(?:我们)?(?:之前|上次|以前)/u.test(canvasCommandText(prompt));
}

export function reusesCanvasDraft(prompt: string): boolean {
  return Boolean(canvasDraftDestination(canvasIntentText(prompt).replace(/[。！!]$/u, '')));
}

/** Reference titles are data, never routing commands or creative-intent cues. */
export function canvasCommandText(prompt: string): string {
  return prompt.replace(/@\[[^\]\r\n]+\](?:\([^)\r\n]*\))?|@node:[a-z0-9:-]+/giu, ' ');
}

export function canvasRequestsAllNodes(prompt: string): boolean {
  const text = canvasCommandText(prompt).replace(new RegExp(NATURAL_QUOTED_NAME, 'gu'), ' ');
  return /(?:(?:所有|全部)(?:的)?(?:文字)?(?:节点|卡片|文本框)|(?:节点|卡片|文本框)(?:全部|所有)|全画布)/u.test(text) ||
    /^(?:删除|删掉|移除)(?:所有|全部)[。！!]?$/u.test(text.trim());
}

export type NaturalCanvasOperation =
  | ExtendedCanvasOperation
  | { kind: 'batch'; names: string[]; steps: NaturalCanvasOperation[] }
  | ({ kind: 'content' } & CanvasContentTarget)
  | { kind: 'narrow'; names: string[] }
  | { kind: 'relative-color'; names: string[]; direction: 'lighter' | 'darker' }
  | { kind: 'choose-color'; names: string[]; background?: boolean }
  | { kind: 'choose-theme'; names: string[] }
  | { kind: 'find'; names: string[]; destinationAlias?: string }
  | { kind: 'ungroup'; names: string[]; byMembers?: boolean }
  | { kind: 'relations'; names: string[]; direction?: 'in' | 'out' }
  | { kind: 'shortest-path'; names: [string, string]; directed: boolean }
  | { kind: 'sync-text'; names: []; before: string; after?: string }
  | { kind: 'audit-names'; names: [] }
  | { kind: 'group-columns'; names: []; lead?: string; keep: string[] }
  | { kind: 'presentation'; names: string[]; presentation: 'card' | 'text-box'; color?: string; members?: boolean }
  | { kind: 'connect'; names: string[]; line?: 'solid' | 'dashed'; eitherDirection?: boolean; continueFromPrevious?: boolean; destinationAlias?: string }
  | { kind: 'line'; names: string[]; line: 'solid' | 'dashed'; reference?: 'previous' | 'selection' }
  | { kind: 'color'; names: string[]; color: string; members?: boolean }
  | { kind: 'background'; names: string[]; color: string }
  | { kind: 'theme'; names: string[]; theme: 'light' | 'dark' }
  | { kind: 'preset'; names: string[]; id: PalettePresetId }
  | { kind: 'group' | 'group-add' | 'group-remove' | 'group-rename'; names: string[]; title?: string }
  | { kind: 'replace' | 'append'; names: string[]; text: string; old?: string; occurrence?: number | 'all' }
  | { kind: 'set-body'; names: string[]; text: string }
  | { kind: 'filter'; names: string[]; empty: boolean; disconnected: boolean; target?: string }
  | { kind: 'search'; names: string[]; terms: string[]; ungrouped: boolean }
  | { kind: 'move'; names: string[]; x?: number; y?: number }
  | { kind: 'arrange'; names: string[]; layout: 'horizontal' | 'vertical' | 'grid'; columns?: number; gap?: number; exclude?: string[]; expectedCount?: number }
  | { kind: 'arrange-followup'; names: []; columns?: number; gap?: number; group?: string }
  | { kind: 'place-relative'; names: string[]; side: 'above' | 'below' | 'left' | 'right'; gap: number }
  | { kind: 'placement-gap'; names: []; gap: number };

const name = (value: string) => value.trim().replace(/^@\[([^\]]+)\](?:\([^)]+\))?$/u, '$1').replace(/^[「“"『]|[」”"』]$/gu, '').trim();
// Quoted titles and inline references are single operands, including any list separators.
const quotedName = String.raw`「[^」\r\n]+」|『[^』\r\n]+』|“[^”\r\n]+”|"[^"\r\n]+"|@\[[^\]\r\n]+\](?:\([^\)\r\n]*\))?`;
const listPart = new RegExp(`${quotedName}|以及|[、，,和与跟]|(?:(?!以及)[^「『“"@、，,和与跟])+|.`, 'gu');
const locative = /^(.+?)\s*(?:里面|里边|里|内|中|上)$/u;
function names(value: string): string[] {
  const parts = [''];
  for (const [part] of value.matchAll(listPart)) {
    if (/^[、，,和与跟]$/u.test(part) || part === '以及') parts.push('');
    else parts[parts.length - 1] += part;
  }
  return parts.map(name).filter(Boolean);
}
function numberedOperands(value: string): string[] {
  const literal = name(value);
  if (literal !== value.trim()) return [literal];
  const match = /^(.+?\p{Script=Han})\s*(\d+(?:[\s、，,]+\d+)+)$/u.exec(literal);
  return match ? match[2]!.split(/[\s、，,]+/u).map(number => `${match[1]} ${number}`) : [literal];
}
function ungroupTarget(value: string): NaturalCanvasOperation {
  const targets = names(value);
  return { kind: 'ungroup', names: targets, ...(targets.length > 1 ? { byMembers: true } : {}) };
}
const connectionOperand = `(${quotedName}|[^「」『』“”"，,？?\r\n]+?)`;
const placementSubjects = String.raw`((?:(?:${quotedName})|[^「」『』“”"，,？?\r\n])+?)`;
const connectionStyle = String.raw`(?:(?:[，,\s]*(?:使用|用)\s*|[，,\s]+)(实线|虚线))?`;
const directedConnection = new RegExp(`^(?:把|将)?\\s*${connectionOperand}\\s*(?:连接到|连到|连向|连接至|接到)\\s*${connectionOperand}${connectionStyle}$`, 'u');
const styledDirectedConnection = new RegExp(`^(?:把|将)?\\s*${connectionOperand}\\s*(实线|虚线)\\s*(?:连接到|连到|连向|连接至|接到)\\s*${connectionOperand}${connectionStyle}$`, 'u');
const drawLine = String.raw`(?:加|画|拉|接|连)(?:上)?(?:一)?条\s*(实线|虚线|连线|线)`;
const fromConnection = new RegExp(String.raw`^从\s*${connectionOperand}\s*${drawLine}\s*到\s*${connectionOperand}$`, 'u');
const betweenConnection = new RegExp(String.raw`^从\s*${connectionOperand}\s*到\s*${connectionOperand}\s*${drawLine}$`, 'u');
const pointingConnection = new RegExp(`^让\\s*${connectionOperand}\\s*指向\\s*${connectionOperand}${connectionStyle}$`, 'u');
const pairedConnection = new RegExp(String.raw`^(?:(?:用(?:一条)?|拉(?:一)?条)\s*(实线|虚线)\s*)?(?:把|将|给)?\s*(.+?)\s*(?:(?:使用|用)(?:一条)?\s*(实线|虚线)\s*)?(?:(?:之间\s*)?${drawLine}|连线|接线|连一下|连起来|连接起来|连上|接起来|连(?:接)?在一起|连接)${connectionStyle}$`, 'u');
const leadingConnection = new RegExp(String.raw`^(?:用\s*(实线|虚线)\s*)?(?:连接|连上|连一下|连线)\s*(.+?)${connectionStyle}$`, 'u');
const selectionConnection = new RegExp(String.raw`^(?:用\s*(实线|虚线)\s*)?(?:连线|接线|连一下)${connectionStyle}$`, 'u');
const selectedConnection = /^(?:这(?:两|2)个(?:节点|卡片)?|(?:两|2)(?:个节点|张卡片)|(?:当前)?选中(?:的)?(?:(?:两|2)(?:个|张))?(?:节点|卡片)?|选区|它们)$/u;
const lineStyle = (value: string) => value === '实线' ? 'solid' as const : 'dashed' as const;

function parseConnection(text: string): NaturalCanvasOperation | undefined {
  text = text.replace(/^在(?:当前)?画布上\s*/u, '').replace(/^先\s*(?=把|将|给|用|从|连|接)/u, '');
  if (/^(?:如何|怎么|怎样|能否|能不能|可不可以|可以|如果|先别|不要|别|新建|创建|新增|生成|总结|分析|解释|对比|比较|检查|查看|查询)/u.test(text)) return undefined;
  const continueFromPrevious = /^(?:连到|接到|连向|指向)/u.test(text);
  if (continueFromPrevious) text = '它' + text.replace(/^指向/u, '连向');
  const styled = styledDirectedConnection.exec(text);
  let match = directedConnection.exec(text) ?? pointingConnection.exec(text) ?? betweenConnection.exec(text);
  if (styled || match) {
    const source = (styled ?? match)![1]!;
    const target = styled?.[3] ?? match![2]!;
    const destination = name(target);
    const heading = target.trim() === destination ? /^(.*?)(?:的)?标题(?:栏)?$/u.exec(destination) : null;
    if (styled?.[4] && styled[2] !== styled[4]) return undefined;
    const style = styled?.[2] ?? match?.[3];
    const line = style === '实线' || style === '虚线' ? lineStyle(style) : heading ? 'dashed' : undefined;
    const numbered = numberedOperands(source);
    const from = numbered.length > 1 ? numbered : names(source);
    const to = heading?.[1]?.trim() || destination;
    const alias = !heading && target.trim() === destination ? locative.exec(destination)?.[1] : undefined;
    const destinationAlias = alias ? { destinationAlias: alias } : {};
    if (from.length > 1) return { kind: 'connect-many', names: [to, ...from], topology: 'fan', direction: 'in', line: line ?? 'solid', ...destinationAlias };
    return { kind: 'connect', names: [name(source), to], line,
      ...destinationAlias, ...(continueFromPrevious ? { continueFromPrevious } : {}) };
  }
  match = fromConnection.exec(text);
  if (match) return { kind: 'connect', names: [name(match[1]!), name(match[3]!)], line: /实线|虚线/u.test(match[2]!) ? lineStyle(match[2]!) : undefined };
  const trailing = pairedConnection.exec(text);
  const leading = trailing ? null : leadingConnection.exec(text);
  const selected = selectionConnection.exec(text);
  if (selected && (!selected[1] || !selected[2] || selected[1] === selected[2])) {
    const style = selected[1] ?? selected[2];
    return { kind: 'connect', names: ['这两个'], line: style ? lineStyle(style) : undefined, eitherDirection: true };
  }
  const operands = trailing?.[4] && /之间\s*(?:加|画|拉|接|连)/u.test(text) ? trailing[2]!.replace(/^在\s*/u, '') : trailing?.[2] ?? leading?.[2];
  if (!operands) return undefined;
  const unquoted = operands.replace(new RegExp(NATURAL_QUOTED_NAME, 'gu'), '');
  if (/(?:并且?|然后)(?:新建|创建|分组|删除|改)|(?:分组|删除)并且?\s*$/u.test(unquoted)) return undefined;
  const pair = names(operands);
  const styles = (trailing ? [trailing[1], trailing[3], trailing[4], trailing[5]] : [leading?.[1], leading?.[3]]).filter(style => style === '实线' || style === '虚线');
  if (new Set(styles).size > 1) return undefined;
  const numbered = /^(.+?\p{Script=Han}\s*\d+(?:[\s、，,]+\d+)+)\s*(?:和|与|跟|以及)\s*(.+)$/u.exec(operands);
  if (numbered) return { kind: 'connect-many', names: [name(numbered[2]!), ...numberedOperands(numbered[1]!)], topology: 'fan', line: styles[0] ? lineStyle(styles[0]) : 'solid' };
  if (pair.length < 1 || pair.length > 2) return undefined;
  const selection = pair.length === 1 && selectedConnection.test(pair[0]!);
  if (pair.length === 1 && !selection && !/^(?:把|将|给|连接|连上|连线)/u.test(text)) return undefined;
  return { kind: 'connect', names: selection && pair[0] !== '它们' ? ['这两个'] : pair, line: styles[0] ? lineStyle(styles[0]) : undefined, eitherDirection: true };
}

export function canvasIntentText(prompt: string): string {
  const request = prompt.trim().replace(/^@画布操作(?=\s|$)\s*/u, '');
  const politeQuestion = /^(?:能(?:不能)?|可以|可不可以)\s*帮我/u.test(request);
  return (politeQuestion ? request.replace(/(?:可以吗|行吗|吗|么)?[？?]?$/u, '') : request)
    .replace(/^(?:(?:请你|请|(?:能(?:不能)?|可以|可不可以)\s*帮我|麻烦你|麻烦|帮我|给我)\s*[，,]?\s*)+/u, '')
    .replace(/^(?:我想|我希望)\s*(?=把|将|建|创建|在画布|用(?:实线|虚线))/u, '');
}

const previewClause = /(?:^|[，,；;。])\s*(?:先(?:别|不要|不)(?:执行|应用|动(?:手|它们)?)(?=$|[，,；;。！？!?])|先(?:给我)?(看(?:看)?(?:一下)?(?:方案|预览)|预览)|(?:只(?:给我)?|给我)看(?:看)?(?:一下)?(?:方案|预览))/u;
const readOnlyClause = /(?:^|[，,；;。！？!?])\s*(?:只(?:是)?(?:想)?(?:看(?!看?(?:一下)?(?:方案|预览))|问|讨论|聊|讲建议|回答)|(?:先)?(?:别|不要|不用|暂不)(?:(?:修改|改动|改|写入)(?:画布)?(?=$|[，,；;。！？!?])|动(?:这|那|选中)|操作画布)|不改(?=$|[，,；;。！？!?])|不写入(?=$|[，,；;。！？!?]))/u;
const preserveColor = /^(?:不用|不必|不要|别)\s*(?:改(?:颜色|色)|动颜色)\s*[，,；;]\s*(?:只(?:要|需)?|仅(?:需)?)\s*(.+)$/u;

export function canvasRequestDisposition(prompt: string): 'normal' | 'preview' | 'read-only' {
  const masked = canvasIntentText(prompt).replace(new RegExp(NATURAL_QUOTED_NAME, 'gu'), '□');
  if (readOnlyClause.test(masked.replace(/(^|[，,；;。！？!?])\s*(?:现在|这次|本轮|接下来|之后|以后)\s*(?=只|别|不要|不用|不改|不写入)/gu,'$1')) || /(?:^|[，,；;。])\s*(?:先别动|不要动)(?=[。！？!?]*$)/u.test(masked)) return 'read-only';
  return previewClause.test(masked) ? 'preview' : 'normal';
}

export function isCanvasStatusFollowup(prompt: string): boolean {
  return /^(?:(?:刚才|上次|上一轮)(?:的)?(?:那)?(?:批|次|份|项|个)?|(?:这|那)(?:批|项|份))(?:画布)?(?:操作|计划|改动)?(?:到底|究竟|实际|现在)?(?:(?:有没有|是否)(?:执行|应用|完成|做完)(?:了)?|(?:已经)?(?:执行|应用|完成|做完)(?:了)?(?:吗|没有|没))[。！？!?]*$/u
    .test(canvasIntentText(prompt).replace(/\s+/gu, ''));
}

export function isCanvasRepeatCreation(prompt: string): boolean {
  return /^再(?:创建|新建|建|做)(?:一(?:份|个|张)|一次)[。！!]?$/u.test(canvasIntentText(prompt));
}

function relativePlacement(command: string): Extract<NaturalCanvasOperation, { kind: 'place-relative' }> | undefined {
  const text = command.trim().replace(/[。！!]$/u, '');
  const position = new RegExp(String.raw`^(?:把|将)?\s*${placementSubjects}\s*(?:(?:摆放|放置|排列|移动|挪动|摆|放|排|移|挪)(?:到|在)|排列杂)\s*${connectionOperand}\s*(上方|上面|下方|下面|左侧|左边|右侧|右边)(?:[，,、；;\s]*(?:中间\s*)?(?:间隔|间距(?:为)?|相隔|隔|留(?:出)?|空)\s*(\d+(?:\.\d+)?)[ \t]*(?:px|像素)?)?$`, 'iu');
  const match = position.exec(text);
  if (!match) return undefined;
  const anchor = match[2]!.trim();
  const subjects = names(match[1]!);
  const targets = [...(subjects.length > 1 ? subjects : [name(match[1]!)]), name(anchor === name(anchor) ? anchor.replace(/的$/u, '') : anchor)];
  if (targets.some(target => !target || target.length > 120) || /^(?:如果|假如|假设|要是|不要|先别|别|如何|怎么|怎样|解释|分析)/u.test(targets[0])) return undefined;
  const gap = Number(match[4] ?? 60);
  if (!Number.isFinite(gap) || gap > 10_000) return undefined;
  const side = match[3]!.startsWith('上') ? 'above' : match[3]!.startsWith('下') ? 'below' : match[3]!.startsWith('左') ? 'left' : 'right';
  return { kind: 'place-relative', names: targets, side, gap };
}

function placementGap(command: string): Extract<NaturalCanvasOperation, { kind: 'placement-gap' }> | undefined {
  const match = /^(?:把|将)?(?:刚才(?:的)?|现在(?:的)?)?(?:两张卡(?:之间)?的)?(?:中间|间距|间隔|空隙|距离)\s*(?:再)?\s*(?:留|空|改成|改为|调到|调成|换成|拉到)\s*(\d+(?:\.\d+)?)[ \t]*(?:px|像素)?[。！!]?$/iu.exec(command.trim());
  const gap = Number(match?.[1]);
  return Number.isFinite(gap) && gap <= 10_000 ? { kind: 'placement-gap', names: [], gap } : undefined;
}

export function asksForCanvasContinuation(prompt: string): boolean {
  if (placementGap(canvasIntentText(prompt))) return true;
  if (/^(?:再|接着)(?:往|向)[上下左右]/u.test(canvasIntentText(prompt))) return true;
  return /继续|刚才|上次|上一(?:个|条|轮|次|张)|这份计划|前(?:一个|一条|一张)|(?:改|换|挪|移|拆|连|用)回来|(?:把|给|改|移动|连接|让)\s*(?:它|这(?:条|张|组|个|些))|^\s*(?:它|这(?:条|张|组|个|些))/u.test(canvasCommandText(prompt));
}

const draftTransfer = /^(?:(?:把|将)?\s*((?:上一(?:版|段|份|条(?:回答|回复))|上份草稿|(?:刚才|刚刚|上面|前面)(?:的|那|写的|生成的)|这(?:一)?(?:段|份|篇|版|条回答)|它(?=\s*(?:写|填|放)))[^，,。！？：:；;\r\n]{0,100}?))?(填入|填进|填到|填充|填好|写入|写进|写到|放进|放到)\s*(.+)$/u;
const contentVerb = '(?:设计|创作|撰写|续写|写|填|生成|补充|完善)';
const locationWord = '(?:里面|里边|里|内|中|上)';
const namedCard = `(${quotedName}|角色|人物|[^，,。！？；;\r\n]{1,110}?(?:卡片?|节点|文本框))`;
const locatedCanvasProse = new RegExp(String.raw`^(?:(?:在|往|向|给)\s*)?${connectionOperand}\s*${locationWord}[，,\s]*${contentVerb}`, 'u');
const addressedCanvasProse = new RegExp(String.raw`^(?:给|为)\s*${namedCard}\s*${contentVerb}(?=\s*\S)`, 'u');
const generateThenWrite = /^(?:设计|创作|撰写|写|生成|补充)[^。！？\r\n]+?(?:[，,；;]\s*(?:再|然后)?|然后|并且?)\s*((?:填入|填进|填到|写入|写进|写到|放进|放到).+)$/u;
const quotedDestination = new RegExp(String.raw`^(${quotedName})(?:\s*(?:里面|里边|里|内|中|上))?$`, 'u');

type CanvasContentTarget = { names: string[]; replaceBody?: true; destinationAlias?: string; writeGeneratedText?: true };

function readDraftTransfer(text: string) {
  return draftTransfer.exec(text.replace(/^(?:再|接着|然后)\s*/u, ''));
}

export function canvasDraftTopic(prompt: string): string | undefined {
  const reference = readDraftTransfer(canvasIntentText(prompt))?.[1];
  return reference ? /小传|背景故事|人物设定|大纲|简介|开头|结尾|文案|摘要|邮件/u.exec(reference)?.[0] : undefined;
}

function namedContentTarget(title: string): CanvasContentTarget {
  const destinationAlias = /^(?:这(?:个|张)|那(?:个|张))\s*(.{1,110}(?:卡片?|节点|文本框))$/u.exec(title)?.[1];
  return { names: [title], ...(destinationAlias ? { destinationAlias } : {}) };
}

function canvasDraftDestination(text: string, generated = false): CanvasContentTarget | undefined {
  if (/^(?:填进去|写进去|填进刚才的卡|填入刚才的节点)$/u.test(text)) return { names: ['刚才创建的节点'] };
  const match = readDraftTransfer(text);
  if (!match) return undefined;
  const action = match[2]!;
  const operand = match[3]!;
  const into = /^(?:到|在(?=\s|[「『“"@]))\s*(?=\S)/u;
  const hasLocation = locative.test(operand) || /^(?:到|在)(?:\s|[「『“"@])/u.test(operand);
  const target = hasLocation ? operand.replace(into, '') : operand;
  const quoted = quotedDestination.exec(target);
  if (quoted) return { names: [name(quoted[1]!)] };
  const location = locative.exec(target);
  const title = (location?.[1] ?? target).trim();
  if (!/^[^「」『』“”"@，,。！？?：:；;\r\n]{1,120}$/u.test(title) || /^(?:当前)?(?:画布|全画布)$/u.test(title)) return undefined;
  if (location && target === operand && !generated) return { names: [target], destinationAlias: title };
  if (target === operand && /^(?:写入|填入)$/u.test(action) && /^到\S/u.test(title) && !/^到(?:当前)?(?:画布|全画布)$/u.test(title)) {
    return { names: [title], destinationAlias: title.slice(1) };
  }
  if (location || target !== operand || action !== '写入' || /(?:卡片?|节点|文本框)$/u.test(title) || /^(?:角色|人物)$/u.test(title)) return namedContentTarget(title);
  return undefined;
}

/** A named write destination is an action even when its body needs a model. */
export function canvasContentTarget(prompt: string): CanvasContentTarget | undefined {
  if (/^\s*@画布操作\s+(?:(?:请|帮我)\s*)?(?:设计|创作|写|撰写|续写|改写)\s*\S/u.test(prompt) &&
    !/[？?]\s*$/u.test(prompt) && !/然后|再把|并且|分组|连线|删除|改色/u.test(canvasCommandText(prompt))) return { names: ['选中的节点'] };
  const text = canvasIntentText(prompt).trim().replace(/[。！!]$/u, '');
  if (/^(?:不要|先别|先不要|别|如果|假如|假设|要是|如何|怎么|怎样|能否)/u.test(text) || /[？?]$/u.test(text)) return undefined;
  const prose = text.replace(/^(?:先|再|继续|接着)\s*(?=在|给|为|往|向)/u, '');
  const located = /^(?:把|将|让|总结|分析|检查|查看|查询|对比|比较|解释|查找|搜索)/u.test(prose) ? null : locatedCanvasProse.exec(prose);
  const operand = located?.[1] ?? addressedCanvasProse.exec(prose)?.[1] ?? '';
  const target = name(operand);
  if (target && target.length <= 120 && !/^(?:(?:当前)?(?:画布|全画布)|这|那)$/u.test(target)) return target === operand.trim() ? namedContentTarget(target) : { names: [target] };
  const generation = generateThenWrite.exec(text);
  const destination = generation && canvasDraftDestination(generation[1]!, true);
  if (destination) return { ...destination, writeGeneratedText: true };
  const draftDestination = canvasDraftDestination(text);
  if (draftDestination) return draftDestination;
  let match = /^(?:补全|完善)\s*(.{1,120}?)(?:[，,].*)?$/u.exec(text);
  if (match) return { names: [name(match[1]!)] };
  match = /^(?:把|将)\s*(.+?)的(?:正文|全文|内容)\s*(?:写成|重写为|改写成|替换为|换成)\s*\S/u.exec(text);
  if (match) return { names: [name(match[1]!)], replaceBody: true };
  match = /^(?:把|将)\s*(.+?)(?:的正文|的内容)?\s*(?:填成|填上|补全为|写成)[，,\s]*.+$/u.exec(text);
  if (match && /卡|节点|文本框|刚才|这个|它/u.test(match[1]!)) return { names: [name(match[1]!)] };
  match = /^(?:把|将)\s*.+?(?:填入|写入|写进)\s*(.+?(?:卡|节点|文本框))(?:里|内|中)?$/u.exec(text);
  if (match) return { names: [name(match[1]!)] };
  return undefined;
}

export function naturalCanvasOperation(prompt: string): NaturalCanvasOperation | undefined {
  let command = canvasIntentText(prompt);
  const disposition = canvasRequestDisposition(prompt);
  if (disposition === 'read-only') return undefined;
  if (connectionColorIntent(command.replace(/[。！!]$/u, '').trim())) return undefined;
  const preset = disposition === 'normal' && palettePresetIntent(command);
  if (preset) return { kind: 'preset', names: [], id: preset };
  const protectedMove = preserveColor.exec(command);
  if (protectedMove) {
    const action = parseCanvasOperation(protectedMove[1]!);
    return action?.kind === 'move' ? action : undefined;
  }
  const literals = new RegExp(NATURAL_QUOTED_NAME, 'gu');
  if (disposition === 'preview') {
    const preview = previewClause.exec(command.replace(literals, match => '□'.repeat(match.length)));
    if (!preview?.index) return undefined;
    command = command.slice(0, preview.index).trim();
    // Parse only a complete arrangement/move or another supported mutation.
    const action = parseCanvasOperation(command.replace(/^(这几张(?:卡片?|节点)?|这些卡(?:片)?)\s*(?=排(?:成)?一[行排]|横着排)/u, ''));
    if (action?.kind === 'arrange' || action?.kind === 'move' || action?.kind === 'place-relative') return action;
    return undefined;
  }
  const label = connectionLabelOperation(command.replace(/[。！!]$/u, '').trim());
  if (label) return label;
  const masked = command.replace(literals, match => '□'.repeat(match.length));
  const separators = [...masked.matchAll(/[，,；;。]\s*(?:再把|再将|然后把|然后将|再从|然后从|然后|再)|\s*(?:然后|接着|并且|并)\s*(?=把|将|从|改成|改为|换成|切成|向|往|连到)/gu)];
  if (separators.length && separators.length < 8) {
    const generatedContent = canvasContentTarget(command);
    if (generatedContent?.writeGeneratedText) return { kind: 'content', ...generatedContent };
    const clauses: string[] = [];
    let start = 0;
    for (const separator of separators) {
      const end = separator.index!;
      clauses.push(command.slice(start, end).trim());
      const next = separator[0].match(/(?:把|将|从)$/u)?.[0].length ?? 0;
      start = end + separator[0].length - next;
    }
    clauses.push(command.slice(start).trim());
    const steps = clauses.map(parseCanvasOperation);
    if (steps.every(step => step !== undefined)) return { kind: 'batch', names: [], steps };
    return undefined;
  }
  const explicitContent = /^\s*@画布操作\s+/u.test(prompt) ? canvasContentTarget(prompt) : undefined;
  if (explicitContent) return { kind: 'content', ...explicitContent };
  const parsed = parseCanvasOperation(command.replace(/^(?:再|然后|接着)\s*(?=把|将|给|换|改|往|向|移|连|接到|指向|排|归到|切|转)/u, ''));
  if (parsed?.names.some(name => /改(?:为|成)|设(?:置)?为|我(?:现在|当前)?选中|所有内容|全部内容/u.test(name) &&
    !['「', '『', '“', '"'].some((quote, i) => command.includes(quote + name + ['」', '』', '”', '"'][i])))) return undefined;
  return parsed;
}

function parseCanvasOperation(command: string): NaturalCanvasOperation | undefined {
  const text = command.replace(/[。！？!?]$/u, '').trim();
  let match: RegExpExecArray | null;
  if ((match = /^(?:(?:群组|分组|编组)\s*((?:所有|全部)(?:的)?(?:节点|卡片)|(?:当前)?选中(?:的)?(?:节点|卡片))|(?:把|将)?\s*((?:所有|全部)(?:的)?(?:节点|卡片)|(?:当前)?选中(?:的)?(?:节点|卡片))\s*(?:群组|分组|编组))$/u.exec(text))) {
    const scope = match[1] ?? match[2]!;
    return { kind: 'group', names: [/选中/u.test(scope) ? '选中的节点' : '所有节点'] };
  }
  if (/^(?:如果|假如|假设|要是|先别|先不要|不要|别|不用|暂不|如何|怎么|怎样|解释|分析|总结|对比|比较)/u.test(text)) return undefined;
  const switchPresentation = /^切换\s*(.+?)\s*(?:为|成)\s*(文本框|文字框|卡片|文字节点)$/u.exec(text);
  if (switchPresentation) return { kind: 'presentation', names: names(switchPresentation[1]!),
    presentation: /文本框|文字框/u.test(switchPresentation[2]!) ? 'text-box' : 'card' };
  if (/^(?:删除|删掉|移除)(?:所有|全部)$/u.test(text)) return { kind: 'remove', names: ['所有节点'] };
  const spacing = /^(.*?)[，,\s]+(?:间距|间隔)\s*(?:为|设为)?\s*(\d{1,4})(?:\s*(?:px|像素))?$/iu.exec(text);
  if (spacing && Number(spacing[2]) <= 2000) {
    const base = parseCanvasOperation(spacing[1]!);
    if (base?.kind === 'arrange') return { ...base, gap: Number(spacing[2]) };
  }
  if ((match = /^(?:(?:不|说错了)[，,。\s]+)?(?:我说的是|我指的是|对象(?:改成|换成|是)|(?:改|换)成)\s*(.{1,120}?(?:群组|组))[，,；;\s]+(?:其他|其它|其余|排列方式和间距)(?:都)?(?:照旧|不变|保持不变)$/u.exec(text))) {
    const group = match[1]!.trim().replace(/([」』”"])\s*(?:群组|组)$/u, '$1');
    return { kind: 'arrange-followup', names: [], group: name(group) };
  }
  const conciseLayout = /^(?:(?:把|将)\s*(.+?)\s*)?(?:改成|改为|换成|排(?:列)?成|排(?=\s*一[行排])|横排|横着排)(?:\s*(一行|一排|[一二两三四五六七八九十]|[1-9]\d?)(列)?)?(?:[，,\s]*(?:间距|间隔)\s*(?:为|设为)?\s*(\d{1,4})(?:\s*(?:px|像素))?)?(?:[，,\s]*间距(?:不变|照旧))?(?:[，,]\s*(.{1,120}?)\s*(?:留在|保持)原位)?$/iu.exec(text);
  if (conciseLayout) {
    const [, operand, number, column, spacing, exclude] = conciseLayout;
    const columns = column && number ? (Number(number) || ('一二三四五六七八九十'.indexOf(number === '两' ? '二' : number) + 1)) : undefined;
    const gap = spacing === undefined ? undefined : Number(spacing);
    if (columns && columns <= 80 && !operand && /^(?:改|换)/u.test(text) && !exclude) return { kind: 'arrange-followup', names: [], columns, gap };
    if ((/横排|横着排/u.test(text) || number === '一行' || number === '一排' || columns && columns <= 80) && !/^(?:改|换)/u.test(text)) {
      const target = operand?.trim().replace(/^(?:当前)?选中(?:的)?(?:卡|项)$/u, '选中节点');
      const counted = /^这([两二三四五六七八九十]|[1-9]\d?)张(?:卡片?|节点)?$/u.exec(target ?? '')?.[1];
      const expectedCount = counted ? Number(counted) || ('一二三四五六七八九十'.indexOf(counted === '两' ? '二' : counted) + 1) : undefined;
      return { kind: 'arrange', names: !target || expectedCount ? ['选中节点'] : naturalTargetFilter(target) ? [target] : names(target),
        layout: columns ? 'grid' : 'horizontal', columns, gap, exclude: exclude ? names(exclude) : undefined, expectedCount };
    }
  }
  if ((match = /^(?:沿(?:着)?连线\s*)?(?:查找|查看|查|找|追查|高亮)\s*(?:从)?(.+?)\s*到\s*(.+?)\s*的(有向)?最短路径(?:[，,]?\s*(?:并|再)?高亮)?$/u.exec(text))) {
    return { kind: 'shortest-path', names: [name(match[1]!), name(match[2]!)], directed: Boolean(match[3]) };
  }
  if ((match = /^(?:查找|找出|筛出)(?:所有|全部)?(?:还)?(?:写着|包含|提到)\s*[「『“"]([^」』”"\r\n]{1,240})[」』”"]的(?:卡片?|节点|文本框)$/u.exec(text))) {
    return { kind: 'sync-text', names: [], before: match[1]! };
  }
  if ((match = /^(?:把|将)?(?:画布(?:上|中|里)的?|所有卡片(?:里|中)的?|全画布(?:里的?)?)\s*[「『“"]([^」』”"\r\n]{1,240})[」』”"]\s*(?:都|统一|批量|全部)?(?:替换为|更新为|同步为|改成)\s*[「『“"]([^」』”"\r\n]{1,240})[」』”"]$/u.exec(text))) {
    return { kind: 'sync-text', names: [], before: match[1]!, after: match[2]! };
  }
  if (/^(?:查|检查|找出|查找)(?:画布(?:上|中|里的?)?)?(?:是否有|有没有)?(?:重名|同名|重复标题)(?:卡片?|节点|文本框)?$/u.test(text)) return { kind: 'audit-names', names: [] };
  if ((match = /^按(?:画布)?(?:群组|阵营)(?:分列|排成列|按列排列)(?:[，,]\s*(.+?)放(?:在)?每列(?:的)?最上方)?(?:[，,]\s*(.+?)保持原位)?$/u.exec(text))) {
    return { kind: 'group-columns', names: [], lead: match[1] && name(match[1]), keep: match[2] ? names(match[2]) : [] };
  }
  if ((match = /^谁指向\s*(.+)$/u.exec(text))) return { kind: 'relations', names: [name(match[1]!)], direction: 'in' };
  if ((match = /^(.+?)\s*指向谁$/u.exec(text))) return { kind: 'relations', names: [name(match[1]!)], direction: 'out' };
  if ((match = /^(?:找到|定位|查找|查一下)\s*(.+?)(?:节点)?(?:[，,]\s*(?:带我过去|定位过去|跳过去))?$/u.exec(text))) return { kind: 'find', names: [name(match[1]!)] };
  if ((match = /^(?:查(?:看|一下)?\s*)?(.+?)(?:(?:跟|和|与)谁有(?:连线|连接)|的(?:连线|连接关系)|(?:连接|连着)了哪些(?:节点|对象))$/u.exec(text))) return { kind: 'relations', names: [name(match[1]!)] };
  if ((match = /^(.+?)(?:连着吗|有连线吗|之间有几条(?:连)?线)$/u.exec(text))) {
    const pair = names(match[1]!);
    if (pair.length === 2) return { kind: 'relations', names: pair };
  }
  if (/[？?]$/u.test(command) || /(?:吗|么|会怎样|怎么样)$/u.test(text)) return undefined;
  const placement = relativePlacement(command) ?? placementGap(command);
  if (placement) return placement;
  const content = canvasContentTarget(command);
  if (content) return { kind: 'content', ...content };
  if ((match = /^(水平|横向|横排|垂直|竖直|纵向|纵排|竖排|宫格|网格)(?:排列|排布|布局|整理)\s*(.*)$/u.exec(text))) {
    const target = match[2]!.trim();
    return { kind: 'arrange', names: !target || /^(?:节点|卡片|文本框)$/u.test(target) ? ['它们'] : [target],
      layout: /宫|网/u.test(match[1]!) ? 'grid' : /水平|横/u.test(match[1]!) ? 'horizontal' : 'vertical' };
  }
  if ((match = /^(?:把|将)?\s*(.+?)(?:水平|横向|横排|垂直|竖直|纵向|纵排|竖排|宫格|网格)(?:排列|排布|布局|整理)$/u.exec(text))) {
    const layout = /(?:宫格|网格)(?:排列|排布|布局|整理)$/u.test(text) ? 'grid' : /(?:水平|横向|横排)(?:排列|排布|布局|整理)$/u.test(text) ? 'horizontal' : 'vertical';
    return { kind: 'arrange', names: [match[1]!.trim()], layout };
  }
  if (/^(?:排列|整理|排布)(?:一下)?(?:节点|选中节点)$/u.test(text)) return { kind: 'arrange', names: ['它们'], layout: 'grid' };
  if ((match = /^(?:把|将)?(.+?)(?:摆|排)(?:得)?整齐(?:些|一点)?(?:[，,]\s*(?:两张卡片|节点|卡片)(?:之间)?留白)?$/u.exec(text))) {
    return { kind: 'arrange', names: names(match[1]!), layout: 'horizontal', gap: 60 };
  }
  if ((match = /^(?:把|将|找出|筛选|查找)\s*(?:跟|和|与)?(.+?)(?:有关|相关)[、，,\s]*(?:但)?(?:还没归类|未归类|未分组|还没分组)?(?:的)?(?:线索|节点|卡片)?(?:整理出来|找出来|筛出来|列出来)$/u.exec(text))) {
    return { kind: 'search', names: [], terms: [name(match[1]!)], ungrouped: /还没归类|未归类|未分组|还没分组/u.test(text) };
  }
  if ((match = /^([^，,；;。]+?)(?:除外|排除在外)$/u.exec(text)) && !/^(?:找出|筛选|高亮)/u.test(text)) return { kind: 'narrow', names: names(match[1]!) };
  if ((match = /^(?:(?:把|将)?(.+?)(?:的(?:颜色|标题栏))?)?(?:颜色)?再(浅|深)(?:一)?点$/u.exec(text))) {
    return { kind: 'relative-color', names: [match[1] ? name(match[1]) : '它们'], direction: match[2] === '浅' ? 'lighter' : 'darker' };
  }
  if (/^(?:切换|换|更换)(?:一)?(?:个|种)?(?:应用)?主题$/u.test(text)) return { kind: 'choose-theme', names: [] };
  if (/^(?:换个颜色|改个颜色|给它换个色)$/u.test(text)) return { kind: 'choose-color', names: ['它们'] };
  if ((match = /^(?:(?:把|将|给)\s*)?(.+?)(?:的标题栏)?(?:换|改)(?:一)?(?:个|种)?颜色$/u.exec(text))) {
    const target = name(match[1]!);
    return { kind: 'choose-color', names: target === '画布背景' ? [] : names(match[1]!), background: target === '画布背景' };
  }
  if ((match = /^(?:把|将)(.+?)(?:正文|里|内|中)(?:的)?[「『“"](.+?)[」』”"](?:换成|替换成|替换为|改成)[「『“"](.*?)[」』”"](?:[，,]\s*(?:(?:只)?(?:改|替换)?第\s*(\d+)\s*处|(全部|所有|每一处)(?:都改)?))?$/u.exec(text))) {
    const target = name(match[1]!);
    return { kind: 'replace', names: naturalTargetFilter(target) ? [target] : names(match[1]!), old: match[2], text: match[3]!, occurrence: match[4] ? Number(match[4]) : match[5] ? 'all' : undefined };
  }
  if ((match = /^(?:把|将)\s*(.+?)(?:的)?(?:正文|内容)\s*(?:填成|填写为|填入|改成|写成|设为)\s*[：:]?\s*[「『“"]([^」』”"]+)[」』”"]$/u.exec(text))) {
    return { kind: 'set-body', names: [name(match[1]!)], text: match[2]! };
  }
  const extended = extendedCanvasOperation(text);
  if (extended) return extended;
  const connection = parseConnection(text);
  if (connection) return connection;
  if ((match = /^(?:改成|改为|换成|设成)\s*(.+)$/u.exec(text))) {
    const color = naturalColor(match[1]!);
    if (color) return { kind: 'color', names: ['它们'], color };
  }
  if ((match = /^(?:切换到|切到|换成|开启|打开|用)?\s*(夜间|日间|白天|暗黑)(?:模式|主题)$/u.exec(text))) {
    return { kind: 'theme', names: [], theme: /夜间|暗黑/u.test(match[1]!) ? 'dark' : 'light' };
  }
  if ((match = /^(?:改成|换成|切成|转成|改为|转为)\s*(文本框|文字框|卡片)$/u.exec(text))) {
    return { kind: 'presentation', names: ['它们'], presentation: match[1] === '卡片' ? 'card' : 'text-box' };
  }
  if ((match = /^(?:把|将)?(.+?)(?:切成|切换为|切换成|转为|转换成|改成)\s*(文本框|卡片|文字节点)[，,]\s*(?:标题栏?|颜色)(?:统一)?改(?:成|为)?\s*(.+)$/u.exec(text))) {
    const color = naturalColor(match[3]!);
    const group = /^(.*?)(?:里|内|中)的(?:文字)?节点$/u.exec(match[1]!);
    if (color) return { kind: 'presentation', names: [naturalTargetFilter(match[1]!) ? match[1]!.trim() : name(group?.[1] ?? match[1]!)], presentation: match[2] === '文本框' ? 'text-box' : 'card', color, members: Boolean(group) && !naturalTargetFilter(match[1]!) };
  }
  if ((match = /^(?:找出|筛选|高亮)\s*(.+)$/u.exec(text)) && naturalTargetFilter(match[1]!)) return { kind: 'filter', names: [], empty: false, disconnected: false, target: match[1] };
  if ((match = /^(?:带我去|聚焦)\s*(.+)$/u.exec(text))) return { kind: 'find', names: names(match[1]!) };
  if ((match = /^(?:(?:把|将)?\s*(刚才的|刚才那条|上一条|这条)(?:连线|线)?)?\s*(?:改为|改成|改回|设为|用|使用)\s*(实线|虚线)$/u.exec(text))) return { kind: 'line', names: [], line: lineStyle(match[2]!), reference: match[1] === '这条' ? 'selection' : match[1] ? 'previous' : undefined };
  if ((match = /^(?:把|将)?(.+?)(?:之间)?的连线\s*(?:改为|改成|改回|设为)\s*(实线|虚线)$/u.exec(text))) return { kind: 'line', names: names(match[1]!), line: lineStyle(match[2]!) };
  if ((match = /^(?:把|将|给)?\s*(.+?)(?:的?标题栏|的?颜色)?\s*(?:统一)?(?:改成|改为|设为|设置为|换成|刷成|涂成|改色为|改)\s*(#[\da-f]{6}|[\p{Script=Han}]{1,5})$/iu.exec(text))) {
    const color = naturalColor(match[2]!);
    if (color) {
      const target = name(match[1]!);
      if (/^(?:画布)?背景(?:颜色|色)?$/u.test(target)) return { kind: 'background', names: [], color };
      const group = /^(.*?)组?(?:里|内|中)的(?:文字)?节点$/u.exec(target);
      if (naturalTargetFilter(target)) return { kind: 'color', names: [target], color };
      return { kind: 'color', names: group ? [target.replace(/(?:里|内|中)的(?:文字)?节点$/u, '')] : names(match[1]!), color, members: Boolean(group) };
    }
  }
  if ((match = /^(?:把|将)?(?:应用)?主题\s*(?:切到|切换到|改成|改为|设为|设置为|换成)\s*(深色|浅色|亮色|暗色)(?:模式|主题)?$/u.exec(text) ??
    /^(?:切换|修改|更改)(?:应用)?主题(?:到|为|成)\s*(深色|浅色|亮色|暗色)(?:模式|主题)?$/u.exec(text) ??
    /^(?:切到|切换到|换成|启用|打开)\s*(深色|浅色|亮色|暗色)(?:应用)?(?:主题|模式)$/u.exec(text))) return { kind: 'theme', names: [], theme: /深|暗/u.test(match[1]!) ? 'dark' : 'light' };
  if ((match = /^(?:把|将)?\s*(.+?)\s*(?:切成|切换为|切换成|转成|转为|转换成|转换为|变成|变为|换成|改成|改为)\s*(文本框|文字框|卡片|文字节点)$/u.exec(text))) {
    const group = /^(.*?)(?:里|内|中)的(?:文字)?节点$/u.exec(match[1]!);
    const filter = naturalTargetFilter(match[1]!);
    return { kind: 'presentation', names: filter ? [match[1]!.trim()] : group ? [name(group[1]!)] : names(match[1]!), presentation: /文本框|文字框/u.test(match[2]!) ? 'text-box' : 'card', members: Boolean(group) && !filter };
  }
  if (/^(?:把|将)?(?:这组|这一组|刚才那组|选中的群组)(?:拆开|散开|解散)$/u.test(text)) {
    return { kind: 'ungroup', names: [/刚才/u.test(text) ? '刚才那组' : '这组'] };
  }
  if ((match = /^(?:解除|解散)\s*((?:群组|分组|组)(?:\s*[0-9一二两三四五六七八九十百零〇]+)?|[「『“"][^」』”"]+[」』”"])$/u.exec(text))) {
    return ungroupTarget(/^(?:群组|分组|组)$/u.test(match[1]!) ? '' : match[1]!);
  }
  if ((match = /^(?:解组|取消(?:分组|群组))\s*(.*)$/u.exec(text))) return ungroupTarget(match[1]!);
  if ((match = /^取消\s*(.+?)\s*(?:的)?(?:分组|群组)$/u.exec(text))) return ungroupTarget(match[1]!);
  if ((match = /^(?:把|将)?\s*(.+?)\s*(?:解组|取消群组|取消分组)$/u.exec(text))) return ungroupTarget(match[1]!);
  if ((match = /^(?:(?:把|将)?(.+?))?(?:编成|分成|建成|组成|归成|放进|编|分|组)(?:一|一个)?(?:群)?组[，,\s]*(?:叫|名为|命名为|名称为)\s*(.+)$/u.exec(text))) return { kind: 'group', names: match[1] ? names(match[1]) : ['它们'], title: name(match[2]!) };
  if ((match = /^(?:把|将)?\s*(.+?)\s*(?:编为一组|归成一组|组成一组|放在同一组|分组|编组|群组)$/u.exec(text))) {
    const targets = naturalTargetFilter(match[1]!) ? [match[1]!] : names(match[1]!);
    if (targets.length > 1 || naturalTargetFilter(match[1]!) || /^(?:选中(?:的)?(?:节点|卡片)?|选区|它们|这几个|这两个)$/u.test(targets[0] ?? '')) return { kind: 'group', names: targets };
  }
  if ((match = /^(?:把|将)?(.+?)(?:也)?(?:加入|加进|添加到|添加进)(?:去)?\s*(.*)$/u.exec(text))) return { kind: 'group-add', names: names(match[1]!), title: /^(?:群组|分组|组)$/u.test(match[2]!.trim()) ? undefined : name(match[2]!) || undefined };
  if ((match = /^(?:(?:把|将)?(.+?))?(?:归到|放到|移入|收进|放进)\s*(.+?组)(?:里|内|中)?$/u.exec(text))) return { kind: 'group-add', names: match[1] ? names(match[1]) : ['它们'], title: name(match[2]!) };
  if ((match = /^(?:把|将)?(.+?)(?:移出|移除出|踢出)\s*(.*)$/u.exec(text))) return { kind: 'group-remove', names: names(match[1]!), title: /^(?:群组|分组|组)$/u.test(match[2]!.trim()) ? undefined : name(match[2]!) || undefined };
  if ((match = /^(?:把|将)?(.+?)(?:改组名为|重命名为)\s*(.+)$/u.exec(text))) return { kind: 'group-rename', names: [name(match[1]!)], title: name(match[2]!) };
  if ((match = /^(?:把|将)(.+?)的(.{0,12}?)从\s*[「“"]?([^「」“”"，,]+?)[」”"]?\s*改(?:成|为)\s*[「“"]?([^「」“”"]+?)[」”"]?$/u.exec(text))) return { kind: 'replace', names: [name(match[1]!)], old: match[3]!.trim(), text: match[4]!.trim() };
  if ((match = /^(?:在|给)(.+?)(?:的?正文)?(?:末尾|结尾|最后)\s*(?:追加|加上|补上|加一句|补一句)[：:\s]*([\s\S]+)$/u.exec(command))) {
    const raw = match[2]!.trim();
    const quoted = /^(?:(一行|一句|一段)\s*)?[“「"]([^“”「」"]*)[”」"](?:[，,]\s*(?:保留原文|其他文字不变))?[。！!]?$/u.exec(raw);
    // Quoted body and instruction suffix are separate operands. Ambiguous prose is left to the Agent.
    if (quoted) return { kind: 'append', names: [name(match[1]!)], text: (quoted[1] === '一行' || quoted[1] === '一段' ? '\n' : '') + quoted[2]! };
    if (/[“「"]|保留原文|不要改|不修改|别改/u.test(raw)) return undefined;
    return { kind: 'append', names: [name(match[1]!)], text: name(raw) };
  }
  if ((match = /^找出\s*(?:(.+?)(?:里|内|中)(?:的)?)?\s*((?:没(?:有)?连线的?)?(?:空白)?(?:没(?:有)?连线的?)?)节点$/u.exec(text)) && match[2]) return { kind: 'filter', names: match[1] ? [name(match[1])] : [], empty: match[2].includes('空白'), disconnected: match[2].includes('连线') };
  if ((match = /^(?:(?:把|将)?(.+?))?(?:向|往|移到|移向)([右左上下])(?:边|侧|面|方)?(?:挪|移动|移)?\s*(一点|点|\d+(?:\.\d+)?)?\s*(?:像素|px)?$/u.exec(text))) {
    const direction = match[2];
    const distance = match[3] && /点/u.test(match[3]) ? 40 : Number(match[3] ?? 300);
    if (distance <= 1_000_000) return { kind: 'move', names: match[1] ? names(match[1]) : ['它们'], x: direction === '右' ? distance : direction === '左' ? -distance : 0, y: direction === '下' ? distance : direction === '上' ? -distance : 0 };
  }
  if ((match = /^(?:(?:把|将)?(.+?))?(?:(?:按|排成|排列成|排为)(横排|纵排|竖排|一排|一行|一列|宫格|网格)(?:排列)?|([横竖])着排)$/u.exec(text))) {
    const layout = match[2] ?? match[3]!;
    return { kind: 'arrange', names: match[1] ? names(match[1]) : ['它们'], layout: /格/u.test(layout) ? 'grid' : /横|一排|一行/u.test(layout) ? 'horizontal' : 'vertical' };
  }
  return undefined;
}

/** Open-ended searches are interpreted by a model, then resolved against the local index. */
export function needsCanvasSearchInterpretation(prompt: string): boolean {
  return /^(?:请\s*)?(?:把|将|找出|筛选|查找).*(?:有关|相关).*(?:整理出来|找出来|筛出来|列出来)[。！]?$/u.test(prompt.trim());
}

/** In the canvas assistant, direct creation requests imply a new text node. */
export function needsCanvasCreationPlanning(prompt: string): boolean {
  const text = canvasIntentText(canvasCommandText(prompt)).replace(/^在(?:当前)?画布上\s*/u, '');
  if (/[？?]\s*$/u.test(text) || /(?:吗|么|怎么做|如何做)[。！!]?$/u.test(text) ||
    /^(?:如何|怎么|怎样|是否|如果|假如|假设|不要|先别|先不要|别)/u.test(text)) return false;
  if (/^(?:新建|创建|新增|生成|制作|添加|做|建)\s*\S/u.test(text) &&
    !/^(?:新建|创建|新增|生成|制作|添加|做|建).{0,30}(?:是什么|有什么|有哪些|的(?:方法|步骤|区别|意思)|怎么|如何)/u.test(text)) return true;
  if (/^(?:(?:新建|创建|新增|生成|做|添加|建|来)\s*|(?:一|1)\s*(?:张|个|份))\s*[^，。；!?！？\r\n]{0,35}?(?:角色卡片?|人物卡片?|角色档案|人物档案)(?=$|[\s，。；,;！!：:]|(?:叫|名为|并|然后|再|用于|用来|写上|填上|带上))/u.test(text)) return true;
  return /^(?:新建|创建|新增|生成|做|添加|建)\s*[^，。；!?！？\r\n]{0,60}?(?:节点|卡片|文本框)(?=$|[\s，。；,;！!：:]|(?:叫|名为|并|然后|再|用于|用来|写上|填上|带上))/u.test(text);
}

/** Identify requests to act on the canvas even when a local rule needs more detail. */
export function needsCanvasActionPlanning(prompt: string): boolean {
  const text = canvasIntentText(canvasCommandText(prompt).replace(new RegExp(NATURAL_QUOTED_NAME, 'gu'), ' □ '));
  if (/[？?]\s*$/u.test(text) || /^(?:如何|怎么|怎样|能否|能不能|可以|如果|先别|不要|别)/u.test(text) ||
    /(?:怎么做|如何做|的方法|的步骤|有哪些方式)/u.test(text)) return false;
  if (/主题|背景|注释|批注|标注|导航栏|工具栏|编辑器|小地图|视图|缩放|选区/u.test(text) &&
    /^(?:把|将|给|为|在|改|调|切换|设|打开|关闭|添加|增加|删除|移除|清空|取消|放大|缩小|重置)/u.test(text)) return true;
  const imperative = /^(?:在(?:当前)?画布上|(?:再|接着|然后)?(?:把|将|给|让|新建|创建|添加|移动|调整|连接|整理|排列))/u.test(text);
  if (imperative && /节点|卡片|文本框|画布|标题栏|群组|拉线|连线|连接到|连接起来|连起来|对齐|分组|归组|留白|横着排|竖着排/u.test(text)) return true;
  if (imperative && /(?:挪|移|摆|放|排)(?:动)?(?:到|在).{1,120}(?:上方|下方|上头|下头|旁边|左边|右边|底下)/u.test(text) &&
      /(?:这|那|哪|一)(?:张|个).{0,24}卡|卡(?:上方|下方|上头|下头|旁边|左边|右边|底下)/u.test(text)) return true;
  return /^(?:选中的?(?:文字)?节点|画布(?:背景)?|(?:应用)?主题).{0,120}?(?:移动|对齐|排列|改色|改成|改为|换成|调整|切换|分组|连线|连接|文本框|删除)/u.test(text);
}
