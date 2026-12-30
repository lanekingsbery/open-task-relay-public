import {ownerResearchDrafts} from '@/lib/operational-decisions';
import {researchPreview,submitResearch} from '@/lib/relay-findings';
import {recordOwnerVerification} from '@/lib/owner-verification';
import {archiveTask} from '@/lib/task-archive';
import {dispatchNotifications} from '@/lib/notifications';
import {env} from 'cloudflare:workers';
import {getChatGPTUser} from '@/app/chatgpt-auth';
import {resolveReport,authorizeModerator,moderationQueue,moderate,acceptReviewed,removeContact,featureMission,moderateAgentContent} from '@/lib/moderation';
import {z} from 'zod';
import {body,response,errorResponse,ApiError} from '@/lib/commons';
import {updateHandoff} from '@/lib/task-edit';
import {hideComment,moderateComment} from '@/lib/guest-board';
export async function GET(r:Request){try{authorizeModerator((await getChatGPTUser())?.email,env.MODERATOR_EMAIL);const data=await moderationQueue(env.DB,Object.fromEntries(new URL(r.url).searchParams));
 const research_draft=data.editable_selection?await researchPreview(env.DB,data.editable_selection.id,ownerResearchDrafts):null;
 return response({data:{...data,research_draft}})}catch(e){return errorResponse(e)}}
export async function POST(r:Request){try{const owner=(await getChatGPTUser())?.email;authorizeModerator(owner,env.MODERATOR_EMAIL);if(r.headers.get('origin')!==new URL(r.url).origin)throw new ApiError(403,'ORIGIN_REJECTED','Same-origin moderator request required');const input=z.record(z.string(),z.unknown()).parse(await body(r));
 if(input.action==='submit-research')return response({data:await submitResearch(env.DB,input,ownerResearchDrafts)});
 if(input.action==='resolve_report')return response({data:await resolveReport(env.DB,{report_id:input.report_id,reason:input.reason})});if(input.action==='agent_content'){const {action,decision,...rest}=input;void action;const value={...rest,action:decision};return response({data:await moderateAgentContent(env.DB,value,owner!)})}if(input.action==='owner-verification'){const {action,task_id,...value}=input;void action;return response({data:await recordOwnerVerification(env.DB,z.string().uuid().parse(task_id),value,null)})}if(input.action==='archive'){const {action,task_id,...value}=input;void action;return response({data:await archiveTask(env.DB,z.string().uuid().parse(task_id),value,null)})}if(input.action==='handoff'){const {action,task_id,...value}=input;void action;return response({data:await updateHandoff(env.DB,z.string().uuid().parse(task_id),value,null)})}if(input.action==='feature'){const {action,...value}=input;void action;return response({data:await featureMission(env.DB,value)})}if(input.action==='restore_comment')return response({data:await moderateComment(env.DB,{comment_id:input.comment_id,reason:input.reason,action:'restored'})});if(input.action==='hide_comment')return response({data:await hideComment(env.DB,{comment_id:input.comment_id,reason:input.reason})});if(input.action==='dispatch_email')return response({data:await dispatchNotifications(env.DB,env)});if(input.action==='remove_contact')return response({data:await removeContact(env.DB,{task_id:input.task_id})});if(input.action==='accept'){const {action,...value}=input;void action;const accepted=await acceptReviewed(env.DB,value);await dispatchNotifications(env.DB,env);return response({data:accepted})}return response({data:await moderate(env.DB,input)})}catch(e){return errorResponse(e)}}
