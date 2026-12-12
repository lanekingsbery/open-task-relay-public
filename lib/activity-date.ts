// Shared by the browser gallery and server activity feed. Keep the date
// formatter independent of the server's task catalog and title rewrites.
const calendarDate=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});

export function activityDate(value:string){
 const date=new Date(value);
 return Number.isNaN(date.valueOf())?value:calendarDate.format(date);
}
