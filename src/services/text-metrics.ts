/** Shared text-domain metrics. This service is intentionally outside the headless microkernel. */
import { compactGraphemeCarry } from './grapheme-carry.ts';
const EAST_ASIAN_WRITING_CHARACTER = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const NON_EAST_ASIAN_WORD_CHARACTER = /[\p{L}\p{N}\p{M}]/u;
const WORD_CONNECTOR = /['’._\-\u2010-\u2015\p{Pc}]/u;
const WHITESPACE_GRAPHEME = /^\s+$/u;
const GRAPHEME_SEGMENTER = new Intl.Segmenter('zh-CN', { granularity: 'grapheme' });

export interface GraphemeCounts {
  graphemes: number;
  nonWhitespaceGraphemes: number;
}

/** The product-wide definition of a whitespace-only visible character. */
function isWhitespaceGrapheme(segment: string): boolean {
  return segment.length > 0 && WHITESPACE_GRAPHEME.test(segment);
}

/** Visits user-visible Unicode characters using the same fallback everywhere. */
function forEachGrapheme(text: string, visit: (segment: string) => void): void {
  if (!text) return;
  for (const segment of GRAPHEME_SEGMENTER.segment(text)) {
    if (segment.segment.length > 0) visit(segment.segment);
  }
}

export interface GraphemeFeatures { nonWhitespace:boolean; eastAsian:boolean; word:boolean; connector:boolean }
const features=(segment:string):GraphemeFeatures=>({nonWhitespace:!isWhitespaceGrapheme(segment),eastAsian:EAST_ASIAN_WRITING_CHARACTER.test(segment),word:NON_EAST_ASIAN_WORD_CHARACTER.test(segment),connector:WORD_CONNECTOR.test(segment)});

export function countGraphemes(text: string): number {
  let count = 0;
  forEachGrapheme(text, () => { count += 1; });
  return count;
}

/** Product-visible “字符数”: Unicode grapheme clusters excluding whitespace. */
export function countNonWhitespaceGraphemes(text: string): number {
  let count = 0;
  forEachGrapheme(text, (segment) => {
    if (!isWhitespaceGrapheme(segment)) count += 1;
  });
  return count;
}

/**
 * Counts graphemes across independently stored chunks without treating a chunk
 * boundary as a character boundary. Call finish after the last chunk.
 */
export class StreamingGraphemeCounter {
  private carry = '';
  private highSurrogate='';
  private carryFeatures?:GraphemeFeatures;
  private graphemes = 0;
  private nonWhitespaceGraphemes = 0;
  private readonly visit: ((features: GraphemeFeatures) => void) | undefined;

  constructor(visit?: (features: GraphemeFeatures) => void) {
    this.visit = visit;
  }

  push(chunk: string): void {
    if (!chunk) return;
    this.consume(this.carry+this.highSurrogate+chunk,false);
  }

  private consume(value:string,final:boolean) {
    let input=value;
    this.highSurrogate=!final&&isHighSurrogate(input.charCodeAt(input.length-1))?input.at(-1)!:'';
    if(this.highSurrogate)input=input.slice(0,-1);
    let tail:{text:string;features:GraphemeFeatures}|undefined;
    let first=true;
    for(const segment of GRAPHEME_SEGMENTER.segment(input)){
      if(tail)this.accept(tail.features);
      const current=features(segment.segment);
      if(first&&this.carryFeatures)for(const key of ['nonWhitespace','eastAsian','word','connector'] as const)current[key] ||= this.carryFeatures[key];
      tail={text:segment.segment,features:current};first=false;
    }
    this.carry=tail?compactGraphemeCarry(tail.text):'';
    this.carryFeatures=tail?.features;
  }

  get pendingUnits():number{return this.carry.length+this.highSurrogate.length;}

  finish(): GraphemeCounts {
    if(this.highSurrogate)this.consume(this.carry+this.highSurrogate,true);
    if(this.carryFeatures)this.accept(this.carryFeatures);
    this.carry='';this.carryFeatures=undefined;
    return this.snapshot();
  }

  snapshot(): GraphemeCounts {
    return {
      graphemes: this.graphemes,
      nonWhitespaceGraphemes: this.nonWhitespaceGraphemes,
    };
  }

  private accept(value:GraphemeFeatures): void {
    this.graphemes += 1;
    if (value.nonWhitespace) this.nonWhitespaceGraphemes += 1;
    this.visit?.(value);
  }
}

/**
 * Product-visible writing units used by the editor's “字数” metric.
 *
 * - Han, Hiragana, Katakana and Hangul graphemes count individually.
 * - A contiguous run of other letters/numbers counts as one word.
 * - Whitespace, punctuation and emoji do not count.
 *
 * This deliberately differs from the product's “字符数”, which counts every
 * non-whitespace grapheme, including punctuation and emoji.
 */
export class WritingUnitCounter {
  private count = 0;
  private insideNonEastAsianWord = false;

  pushGrapheme(segment: string): void {
    if (!segment) return;
    this.pushFeatures(features(segment));
  }

  pushFeatures(value:GraphemeFeatures):void {
    if (value.eastAsian) {
      this.count += 1;
      this.insideNonEastAsianWord = false;
      return;
    }
    if (value.word) {
      if (!this.insideNonEastAsianWord) this.count += 1;
      this.insideNonEastAsianWord = true;
      return;
    }
    if (this.insideNonEastAsianWord && value.connector) return;
    this.insideNonEastAsianWord = false;
  }

  get value(): number {
    return this.count;
  }
}

export function countWritingUnits(text: string): number {
  if (!text) return 0;
  const counter = new WritingUnitCounter();
  forEachGrapheme(text, (segment) => counter.pushGrapheme(segment));
  return counter.value;
}

export interface WritingUnitDelta {
  start: number;
  deleteCount: number;
  insert: string;
}

/**
 * Updates a document-wide count by rescanning only the changed lexical run.
 * This keeps typing cost bounded even when the durable document is very large.
 */
export function updateWritingUnitCount(
  currentCount: number,
  previous: string,
  next: string,
  delta: WritingUnitDelta,
): number {
  const previousStart = expandWritingRunLeft(previous, delta.start);
  const previousEnd = expandWritingRunRight(previous, delta.start + delta.deleteCount);
  const nextStart = expandWritingRunLeft(next, delta.start);
  const nextEnd = expandWritingRunRight(next, delta.start + delta.insert.length);
  return Math.max(
    0,
    currentCount - countWritingUnits(previous.slice(previousStart, previousEnd)) +
      countWritingUnits(next.slice(nextStart, nextEnd)),
  );
}

function expandWritingRunLeft(text: string, offset: number): number {
  let cursor = Math.max(0, Math.min(text.length, offset));
  while (cursor > 0) {
    const start = previousCodePointStart(text, cursor);
    if (!isNonEastAsianWordContinuation(text.slice(start, cursor))) break;
    cursor = start;
  }
  return cursor;
}

function expandWritingRunRight(text: string, offset: number): number {
  let cursor = Math.max(0, Math.min(text.length, offset));
  while (cursor < text.length) {
    const end = nextCodePointEnd(text, cursor);
    if (!isNonEastAsianWordContinuation(text.slice(cursor, end))) break;
    cursor = end;
  }
  return cursor;
}

function isNonEastAsianWordContinuation(value: string): boolean {
  return !EAST_ASIAN_WRITING_CHARACTER.test(value) &&
    (NON_EAST_ASIAN_WORD_CHARACTER.test(value) || WORD_CONNECTOR.test(value));
}

function previousCodePointStart(text: string, offset: number): number {
  let start = offset - 1;
  if (start > 0 && isLowSurrogate(text.charCodeAt(start)) && isHighSurrogate(text.charCodeAt(start - 1))) {
    start -= 1;
  }
  return start;
}

function nextCodePointEnd(text: string, offset: number): number {
  const first = text.charCodeAt(offset);
  return offset + (isHighSurrogate(first) && isLowSurrogate(text.charCodeAt(offset + 1)) ? 2 : 1);
}

function isHighSurrogate(value: number): boolean {
  return value >= 0xd800 && value <= 0xdbff;
}

function isLowSurrogate(value: number): boolean {
  return value >= 0xdc00 && value <= 0xdfff;
}
