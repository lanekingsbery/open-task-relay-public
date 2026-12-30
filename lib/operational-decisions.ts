import type {OwnerFinishingDecision} from './owner-finishing-release.ts';
// Public defaults: no production acceptances, moderation targets or test identities.
export const ownerAcceptanceDecisions: Array<{task_id:string;result_id:string;revision:number;content_sha256:string;criteria_sha256:string;reason:string}> = [];
export const maintenanceDecisions: Array<{task_id:string;title:string;updated_at:string;result_count:number;reason:string}> = [];
export const productionCheckAgents: Array<{id:string;result_id:string;name:string}> = [];
export const maintenanceMerges: Array<[string,string,string]> = [];
export const strictMaintenanceDecisions: Array<{task_id:string;title:string;updated_at:string;result_count:number;accepted_result_id:string|null;reason:string}> = [];
export const networkCommentDecision: {comment:string;task:string;digest:string}|null = null;

export const ownerFinishingDecisions:OwnerFinishingDecision[]=[];

export const ownerConclusions:Array<{task_id:string;result_id:string;content_sha256:string;conclusion:string}>=[];

export const decemberReviewWindows:Array<[string,string,string,number,string]>=[];

// Fixed drafts are available only to a signed-in moderator. No automatic submission.
export const ownerResearchDrafts:import('./relay-findings.ts').ResearchDraft[]=[];
