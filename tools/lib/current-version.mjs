import ts from 'typescript';
import { readdirSync } from 'node:fs';
import path from 'node:path';

export function currentVersionFiles() {
  return ['src', 'app', 'cloud', 'scripts'].flatMap(root => readdirSync(root, { recursive: true })
    .filter(file => /\.[cm]?[jt]sx?$/u.test(file)).map(file => path.join(root, file)));
}

// Retired application contracts have no forwarding aliases in the current app.
// Provider interoperability and user content are not application-version shims.
export const RETIRED_APPLICATION_NAMES = new Set([
  'PaletteTitleColorRecord', 'NodeTitleColorPickerOpenRequest', 'NodeTitleColorPickerState',
  'legacyTargets', 'palette.nodeTitlePicker.open', 'palette.nodeTitlePicker.close',
  'palette.nodeTitlePicker.state', 'palette.nodeTitlePicker.changed',
  'palette.titleColors@1', 'palette.node-title-picker',
  'workspaceActionNames',
  './NodeTitleColorPicker.tsx',
  'ai.skills.catalog@1', 'ai.skills.automation@1',
  'ai.skills.import@1', 'ai.skills.import@2', 'ai.skills.remove@1', 'ai.skills.update@1', 'ai.skills.create@1',
  'AISkillCatalogContribution', 'AISkillImport', 'AISkillImportV2', 'AISkillUpdate', 'parseAISkillPackage',
  'LEGACY_RESOURCE_KEYS', 'retiredLexicons',
  'CollaborationQualityGate', 'isCollaborationQualityGate', 'LEGACY_CHECK_NOTICE',
  'ai.openProviderSettings', 'ai.open-provider-settings-action', 'ai.open-provider-settings-shortcut',
  'registered:ai-assistant:ai.open-provider-settings-action',
]);

export const RETIRED_APPLICATION_FIELDS = new Set(['moveContainedItemsDirectly', 'qualityGate', 'legacyCheck', 'legacyMixedRouting']);
export const RETIRED_APPLICATION_SCRIPTS = new Set(['dev:vinext', 'start:vinext', 'deploy:vinext']);

export function inspectCurrentVersionScripts(scripts) {
  return Object.keys(scripts).filter(name => RETIRED_APPLICATION_SCRIPTS.has(name));
}

export function inspectCurrentVersionSource(file, source) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const violations = [];
  const add = (node, rule) => violations.push({ file, line: tree.getLineAndCharacterOfPosition(node.getStart()).line + 1, rule });
  function visit(node) {
    if ((ts.isIdentifier(node) || ts.isStringLiteralLike(node)) && RETIRED_APPLICATION_NAMES.has(node.text)) {
      add(node, 'retired-application-contract');
    }
    // A quoted key used to reject an untrusted old payload is allowed. Declarations,
    // producers and field access must use the current contract only.
    if ((ts.isIdentifier(node) || ts.isStringLiteralLike(node) && node.parent.name === node) &&
      RETIRED_APPLICATION_FIELDS.has(node.text)) add(node, 'retired-application-field');
    if (ts.isInterfaceDeclaration(node) && node.name.text === 'GridArrangePlanRequest' &&
      node.members.some(member => member.name?.getText(tree).replaceAll(/["']/gu, '') === 'direction')) add(node, 'retired-layout-direction');
    if (ts.isTypeAliasDeclaration(node) && node.name.text === 'AIAssistantView' &&
      ts.isUnionTypeNode(node.type) && node.type.types.some(type => ts.isLiteralTypeNode(type) &&
        ts.isStringLiteral(type.literal) && type.literal.text === 'provider')) add(node, 'retired-assistant-provider-view');
    if (ts.isInterfaceDeclaration(node) && ['AIExecutionView', 'CollaborationLedger'].includes(node.name.text) &&
      node.members.some(member => member.name?.getText(tree).replaceAll(/["']/gu, '') === 'legacy')) add(node, 'retired-execution-display');
    if (ts.canHaveJSDoc(node) && ts.getJSDocDeprecatedTag(node)) add(node, 'deprecated-application-declaration');
    if (ts.isInterfaceDeclaration(node) && node.name.text === 'WorkspaceActionDescriptor' &&
      node.members.some(member => member.name?.getText(tree).replaceAll(/["']/gu, '') === 'aliases')) add(node, 'retired-execution-alias');
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return violations;
}
