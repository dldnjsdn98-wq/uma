// Original 1080×2340 detail-screen list viewport. Percentages scale with the
// original screenshot. The user can adjust all four edges before recognition.
export const originalFactorCrop=()=>({top:1080/2340*100,bottom:465/2340*100,left:195/1080*100,right:65/1080*100});
export function isOriginalDetailScreen(width,height,color){return Math.abs(height/width-2340/1080)<.03&&color[1]>color[0]*1.15&&color[1]>color[2]*1.5;}
