/** Exact measurements of the supplied range; no normalization or inferred word rules. */
export interface TextMeasurements {
  version:1;utf16Units:number;unicodeCodePoints:number;nonWhitespaceCodePoints:number;hanCodePoints:number;
}
export type TextMetric=Exclude<keyof TextMeasurements,'version'>;
export const TEXT_METRICS:readonly TextMetric[]=['utf16Units','unicodeCodePoints','nonWhitespaceCodePoints','hanCodePoints'];
const whitespace=/\s/u,han=/\p{Script=Han}/u;
export function measureText(text:string):TextMeasurements{
  let unicodeCodePoints=0,nonWhitespaceCodePoints=0,hanCodePoints=0;
  for(const point of text){unicodeCodePoints++;if(!whitespace.test(point))nonWhitespaceCodePoints++;if(han.test(point))hanCodePoints++;}
  return {version:1,utf16Units:text.length,unicodeCodePoints,nonWhitespaceCodePoints,hanCodePoints};
}
