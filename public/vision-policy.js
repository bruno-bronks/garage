export const VISION_ANALYSIS_VERSION=2;
export function odometerKilometers(reading){
 if(!reading?.readable||reading.displayKind!=='total'||reading.unit!=='km'||!Number.isFinite(reading.confidence)||reading.confidence<.95||!Number.isInteger(reading.value)||reading.value<0||reading.value>2000000||typeof reading.rawText!=='string')return null;
 const values=(reading.rawText.match(/\d[\d., ]*/g)||[]).map(s=>Number(s.replace(/\D/g,'')));
 return values.includes(reading.value)?reading.value:null;
}
export function detectionKey(photoId,index,analysisId){return analysisId?`${photoId}:${analysisId}:${index}`:`${photoId}:${index}`}
