import cards from './evidence-art.json' with {type:'json'};

// The share image contains a finding. Never put it on a superseded, pending,
// disputed or withdrawn result, even when a task keeps its original URL.
export function evidenceArt(task:{id:string;status:string;accepted_result_id?:string|null;moderation_status?:string}) {
 if(task.status!=='completed'||task.moderation_status!=='approved'||!task.accepted_result_id)return;
 const card=cards.find(item=>item.taskId===task.id&&item.resultId===task.accepted_result_id);
 if(card)return {path:card.path,alt:card.alt,width:card.width,height:card.height};
}
