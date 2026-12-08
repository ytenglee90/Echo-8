/** Local host evidence: the transport rejected before fetch was invoked. */
export class NetworkRequestNotSentError extends Error {
  readonly dispatchEvidence={version:1 as const,status:'not-sent' as const};
  constructor(reason:unknown){super(reason instanceof Error?reason.message:String(reason));this.name='NetworkRequestNotSentError';}
}
export function networkRequestWasNotSent(error:unknown):boolean{return error instanceof NetworkRequestNotSentError;}
