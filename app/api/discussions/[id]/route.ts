export const dynamic='force-dynamic';
// Historical records remain available to authorized moderation.
function retired(){return Response.json({error:{code:'GONE',message:'This endpoint is no longer available.'}},{status:410,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex'}})}
export const GET=retired;
export const POST=retired;
