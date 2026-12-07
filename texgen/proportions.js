/** Original coastal silhouettes, informed by the Wind Waker cast study.
 * Fractions describe OUR meshes, not measurements of Nintendo models. See CAST.md.
 * Keep families coherent; vary within one family before mixing body parts.
 */
const BASE = {coastal:true,h:1.5,neck:.66,shoulderY:.59,shoulderX:.115,hipY:.30,kneeY:.18,
 chest:[.25,.19],waist:[.20,.17],hips:[.25,.20],headW:.34,headD:.27,chin:.72,
 arm:[.065,.055],armLen:[.13,.12],hand:[.075,.09],thigh:.085,knee:.06,shin:.055,legX:.065,foot:[.17,.075],
 waistAt:.25,section:.72,eye:8,hair:'short',nose:'wedge',ears:'point',sleeves:true,arms:{lean:.22,bend:.45,fwd:.05}};
export const CAST = {
 wayfarer:{label:'Wayfarer',shape:'Large head · compact trunk · short, light limbs',reference:'Link / Aryll',body:{h:1.42,neck:.63,shoulderY:.56,hipY:.29,headW:.37,headD:.34,headShape:'child',earLength:.17,hand:[.075,.078],chest:[.225,.18],waist:[.22,.18],hips:[.235,.18],waistAt:.30,section:.68,tunic:.235,hair:'short'},colors:[[.16,.48,.58],[.90,.81,.57],[.84,.37,.18]],skin:[.96,.75,.53],hair:[.37,.22,.12]},
 harbor_gran:{label:'Harbor grandmother',shape:'Broad rounded head · upright compact dress · tiny feet',reference:'Grandma',body:{h:1.3,neck:.57,shoulderY:.52,shoulderX:.14,hipY:.32,kneeY:.18,headW:.58,headD:.48,headShape:'round',headTilt:.14,headOffset:-.02,chest:[.35,.26],waist:[.36,.27],hips:[.35,.27],waistAt:.20,section:.78,hem:[.30,.27],skirt:.10,slouch:.18,arm:[.065,.05],armLen:[.12,.115],hand:[.065,.08],legX:.065,foot:[.085,.045],hair:'bun',ears:'round',chin:.9},colors:[[.62,.30,.24],[.62,.30,.24],[.31,.40,.55]],skin:[.94,.73,.50],hair:[.85,.86,.79]},
 shipwright:{label:'Shipwright',shape:'Broad shoulders · deep chest · narrow pelvis · heavy forearms',reference:'Gonzo / large pirate family',body:{h:2.05,neck:.79,shoulderY:.68,shoulderX:.205,hipY:.28,kneeY:.17,headW:.22,headD:.23,chin:1,chest:[.43,.28],chestForward:.025,waistForward:.025,shoulderBack:.025,shoulderSlope:.028,forearmShape:true,waist:[.265,.215],hips:[.28,.22],waistAt:.23,section:.68,arm:[.12,.15],armLen:[.17,.16],hand:[.13,.13],thigh:.12,knee:.075,shin:.065,legX:.08,foot:[.19,.10],hair:'cap',ears:'round',sleeves:false,arms:{lean:.30,bend:.4,fwd:.02}},colors:[[.25,.44,.38],[.30,.24,.32],[.83,.61,.32]],skin:[.72,.46,.30],hair:[.19,.13,.10]},
 dockhand:{label:'Dockhand',shape:'Round barrel · low waist · short legs · broad hands',reference:'Abe / round townsfolk',body:{h:1.65,neck:.69,shoulderY:.59,shoulderX:.16,hipY:.28,kneeY:.16,headW:.32,headD:.28,chest:[.36,.27],waist:[.375,.28],hips:[.35,.26],waistAt:.26,section:.80,belly:.12,arm:[.09,.10],armLen:[.135,.13],hand:[.11,.11],thigh:.12,legX:.10,foot:[.19,.09],hair:'short',ears:'round'},colors:[[.78,.52,.20],[.25,.35,.43],[.90,.80,.57]],skin:[.83,.59,.39],hair:[.24,.18,.12]},
 reed:{label:'Reed keeper',shape:'Tall verticals · long neck · narrow torso · long thin limbs',reference:'Sue-Belle / lanky adults',body:{h:2.15,neck:.82,shoulderY:.72,shoulderX:.075,hipY:.48,kneeY:.29,headW:.16,headD:.19,chest:[.16,.14],waist:[.135,.12],hips:[.16,.14],arm:[.045,.042],armLen:[.20,.18],hand:[.06,.10],thigh:.06,knee:.045,shin:.04,legX:.045,foot:[.20,.06],hair:'tuft',chin:.65,slouch:.3},colors:[[.35,.49,.31],[.47,.30,.21],[.83,.70,.43]],skin:[.75,.52,.35],hair:[.23,.15,.10]},
 matron:{label:'Market keeper',shape:'Small head · broad trunk · low waist · gently tapered skirt',reference:'Rose / broad lower-body townsfolk',body:{h:1.85,neck:.78,shoulderY:.69,shoulderX:.17,hipY:.40,kneeY:.25,headW:.23,headD:.22,chest:[.36,.27],waist:[.39,.31],hips:[.40,.31],waistAt:.23,section:.75,skirt:.15,hem:[.375,.29],arm:[.07,.06],armLen:[.17,.15],hand:[.08,.10],legX:.09,thigh:.11,foot:[.17,.075],hair:'bun',ears:'round',puff:true},colors:[[.35,.40,.60],[.35,.40,.60],[.90,.68,.31]],skin:[.63,.40,.27],hair:[.15,.12,.12]},
 skipper:{label:'Young skipper',shape:'Angular head · squared shoulders · tucked waist · generous hands',reference:'Tetra / small pirate family',body:{h:1.48,neck:.67,shoulderY:.59,shoulderX:.13,hipY:.31,kneeY:.19,headW:.33,headD:.25,chin:.60,chest:[.28,.20],waist:[.18,.16],hips:[.25,.20],armLen:[.14,.13],hand:[.09,.105],hair:'spikes',sleeves:false},colors:[[.64,.35,.27],[.81,.77,.59],[.20,.41,.51]],skin:[.91,.66,.43],hair:[.72,.55,.24]},
 sage:{label:'Harbor sage',shape:'Long head · bent back · hanging arms · narrow robe',reference:'Orca / long elderly silhouettes',body:{h:1.85,neck:.76,shoulderY:.66,shoulderX:.10,hipY:.42,kneeY:.25,headW:.18,headD:.23,chest:[.21,.23],waist:[.20,.22],hips:[.23,.23],skirt:.12,hem:[.25,.25],slouch:1.3,arm:[.05,.045],armLen:[.19,.16],hand:[.06,.105],hair:'',facial:'goatee',ears:'round',nose:'long'},colors:[[.45,.35,.51],[.45,.35,.51],[.80,.70,.43]],skin:[.87,.65,.45],hair:[.80,.81,.74]},
};
export const castRecipe = name => ({...BASE,...CAST[name].body});
export const PROPORTION_TWEAKS = [
 ['headWidth','Head width',.65,1.4,.02,1],['headDepth','Head depth',.7,1.35,.02,1],
 ['chest','Chest width',.7,1.5,.02,1],['waist','Waist width',.6,1.5,.02,1],['hips','Hip width',.65,1.6,.02,1],['depth','Torso depth',.65,1.5,.02,1],
 ['waistAt','Waist height',.16,.48,.01,.25],['section','Torso roundness',.55,1,.01,.72],
 ['torso','Torso length',.7,1.3,.02,1],['neckLength','Neck length',.5,1.5,.02,1],
 ['upperArms','Upper arm thickness',.6,1.6,.02,1],['forearms','Forearm thickness',.6,1.8,.02,1],
 ['thighs','Thigh thickness',.6,1.6,.02,1],['calves','Calf thickness',.6,1.6,.02,1],
 ['armSplit','Upper arm share',.38,.62,.01,.5],['legSplit','Thigh share',.40,.62,.01,.5],
];
/** Deterministic relatives, not unrelated random slider combinations. */
export function varyCast(name,seed){
 if(!CAST[name])throw new Error(`Unknown cast family: ${name}`);
 let s=(Number(seed)|0)^0x49a6d73b;const r=()=>{s=Math.imul(s^(s>>>16),0x45d9f3b);s=Math.imul(s^(s>>>16),0x45d9f3b);s^=s>>>16;return(s>>>0)/4294967296},delta=a=>(r()+r()-1)*a,round=n=>Math.round(n*100)/100;
 const girth=delta(.15),length=delta(.1),t={castSeed:Number(seed)|0};
 for(const [k,v] of Object.entries({height:1+length,head:1+delta(.10),headWidth:1+delta(.10),headDepth:1+delta(.06),build:1+girth,shoulders:1+delta(.08),chest:1+delta(.08),waist:1+delta(.10),hips:1+delta(.10),depth:1+delta(.08),legs:1+delta(.10),arms:1+delta(.08),limbs:1+girth*.35,hands:1+delta(.10),feet:1+delta(.08),forearms:1+delta(.12),calves:1+delta(.08),slouch:delta(.15)}))t[k]=round(v);
 const p=CAST[name],shift=delta(.08);t.mainColor=p.colors[0].map(x=>Math.max(.04,Math.min(.96,x+shift)));t.hairColor=p.hair.map(x=>Math.max(.04,Math.min(.94,x+delta(.035))));
 return t;
}
