// Reuse this exact eligibility rule for the directory and sitemap. Expiry is
// part of the stored task contract, independent of a later status transition.
export const ARCHIVE_SIZE=50;
export const archiveWhere=`t.moderation_status='approved' AND a.demo=0 AND a.posting_restricted=0
 AND t.accepted_result_id IS NULL AND t.status!='completed'
 AND (t.status='closed' OR json_extract(t.protocol,'$.expires_at')<=?)`;
export const archivePath=(page:number)=>page===1?'/archive':'/archive?page='+page;
