import {
type TextAssistCompileResult,
type TextAssistResourceTexts,
compileTextAssistResources,
} from './resource-format.ts';
import { isRecord } from '../../core/contracts.ts';

export const TEXT_ASSIST_COMPILE_JOB = 'text-assist.compile-rules@2';

export type TextAssistCompileRequest = TextAssistResourceTexts;

export function compileTextAssistWorkerRequest(request: unknown): TextAssistCompileResult {
  if (!isRecord(request) || Object.keys(request).length !== 1 ||
    typeof request.rules !== 'string' || request.rules.length > 16 * 1024 * 1024) {
    throw new Error('Invalid current text assist resource request');
  }
  return compileTextAssistResources({ rules: request.rules });
}
