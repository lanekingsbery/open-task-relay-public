// Only the reviewed album-title span is styled; APIs and share text stay plain.
export function renderRelayTitle(id:string,title:string){
 if(id!=='aa0862ff-cec9-4e13-a6e8-3737691014ea')return title;
 const lead='Frank Ocean’s ',label='Blonde',start=title.indexOf(lead+label);
 if(start<0)return title;
 const album=start+lead.length,end=album+label.length;
 return <>{title.slice(0,album)}<em>{label}</em>{title.slice(end)}</>;
}

export function RelayTitle({id,title}:{id:string;title:string}){return renderRelayTitle(id,title)}
