// The same sprite grids back the homepage shelf and the static social cards.
export const questionArtSheets=Object.freeze({
 subjects:{file:'open-questions.webp',columns:3,rows:6},
 themes:{file:'question-themes.webp',columns:3,rows:6},
 claims:{file:'question-claims.webp',columns:2,rows:4},
 headlines:{file:'question-headlines.webp',columns:2,rows:3},
 investigations:{file:'question-investigations.webp',columns:1,rows:3},
});
export const questionShareSize=Object.freeze({width:1200,height:630});
/** @param {keyof typeof questionArtSheets} sheet @param {number} index */
export function questionShareFile(sheet,index){
 return 'task-share/'+sheet+'-'+index+'.jpg';
}
