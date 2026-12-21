import { isRecord } from '../core/contracts.ts';

/** Native line property; the AI owner mirrors it into the executable task graph. */
export interface ConnectionLoopControl {
  version:1;
  kind:'loop';
  maxRounds:number;
  roundSource?:{version:1;nodeId:string};
  route?:{version:1;bottomY:number;laneY?:never}|{version:2;laneY:number;bottomY?:never};
}
export function connectionExecutionControl(control:ConnectionLoopControl|undefined){
  return control?{version:control.version,kind:control.kind,maxRounds:control.maxRounds,...control.roundSource?{roundSource:control.roundSource}:{}}:undefined;
}
export function isConnectionLoopControl(value:unknown):value is ConnectionLoopControl {
  return isRecord(value)&&value.version===1&&value.kind==='loop'&&Number.isInteger(value.maxRounds)&&Number(value.maxRounds)>=1&&Number(value.maxRounds)<=10&&
    (value.roundSource===undefined||isRecord(value.roundSource)&&value.roundSource.version===1&&typeof value.roundSource.nodeId==='string'&&value.roundSource.nodeId.length>0&&value.roundSource.nodeId.length<=200)&&
    (value.route===undefined||isRecord(value.route)&&(
      value.route.version===1&&typeof value.route.bottomY==='number'&&Number.isFinite(value.route.bottomY)&&Math.abs(value.route.bottomY)<=1e7||
      value.route.version===2&&typeof value.route.laneY==='number'&&Number.isFinite(value.route.laneY)&&Math.abs(value.route.laneY)<=1e7));
}
