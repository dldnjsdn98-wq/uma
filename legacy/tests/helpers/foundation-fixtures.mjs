const card=(id,changes={})=>({id,characterId:Number(id),aptitudeTurf:7,aptitudeDirt:7,aptitudeShort:7,aptitudeMile:7,aptitudeMiddle:7,aptitudeLong:7,aptitudeRunner:7,aptitudeLeader:7,aptitudeBetweener:7,aptitudeChaser:7,...changes});
export function foundationFixtures(){
 const top=Array.from({length:7},(_,i)=>card(String(100+i)));
 const many=[...top,...Array.from({length:48},(_,i)=>card(String(i+1).padStart(3,'0')))];
 const allocation=[...top,card('001',{aptitudeDirt:6}),card('002'),card('003',{aptitudeDirt:1}),card('004')];
 return [
  {name:'foundation-pair-after-40',top,cards:many,locks:{15:{cardId:'001'},16:{cardId:'002'}}},
  {name:'red-factor-other-position',top,cards:allocation,locks:{7:{cardId:'001',factor:{type:'dirt',stars:3}},8:{cardId:'002'},15:{cardId:'003'},16:{cardId:'004'}}},
 ];
}
