// Encounters are authored in world coordinates. Mobile arrivals use camera triggers.
import { W } from './world.js?v=17';
function district(number, sub, panorama, light, sound, end, props, script, final = 'wave') {
  return {
    name: 'MISSION ' + number, sub, panorama, light, sound, end, final, props,
    dark: light === 'metro', mid: [], midPar: 0,
    spawns(S) {
      const cast = (x, type = 'soldier', opt = {}) => S(Math.max(0,x-470),type,x,opt);
      const rescue = (x, drop, route = false) => cast(x,'hostage',{ drop, route });
      const pair = x => {
        cast(x, 'soldier', { gag:'argue', partner:1 });
        cast(x+54, 'soldier', { gag:'argue', partner:-1 });
      };
      const guard = (x,extra) => cast(x,'soldier',extra);
      const arrival = (at,type,opt) => S(at,type,0,opt);
      script({cast,rescue,pair,guard,arrival});
      if(number===4){
        for(const [i,dx] of [350,204,420,272,150,390].entries())
          S(end-W,'soldier',end-W+dx,{lock:i===0,delay:i*39,parachute:true,drift:i*2});
      } else if (final === 'wave') {
        S(end-W,'officer',end-164,{lock:true,onTop:true});
        for(const [i,dx] of [342,276,420,300,376,204].entries())
          S(end-W,'soldier',end-W+dx,{enter:true,delay:i*46,nade:i===4});
      } else S(end-W, final, end+120);
    },
  };
}
export const districts = [
  district(4,'LES TOITS - BELLEVILLE','roofs','day',0,3330,[
    ['crates',350],['walk',490],['scaffold',660],['drum',794],['awning',1040],
    ['cart',1390],['scaffold',1620],['walk',1745],['walk',1883],['crates',2040],
    ['drum',2180],['barricade',2460],['scaffold',2670],['crates',2890],['walk',3122],
  ],({cast,rescue,pair,guard})=>{
    pair(430); guard(510,{onTop:true}); rescue(660,'heavy'); guard(770,{enter:true}); guard(890,{gag:'smoke'});
    rescue(1040,'medal',true); guard(1270,{nade:true}); cast(1410,'officer');
    guard(1510); guard(1620,{onTop:true}); rescue(1745,'bombs');
    guard(1883,{onTop:true}); guard(2100,{enter:true}); pair(2210);
    rescue(2460,'rocket'); guard(2670,{onTop:true}); guard(2730,{nade:true}); rescue(2850,'heavy');
  }),
  district(5,'LA GARE DE TRIAGE','yard','day',1,3690,[
    ['crates',380],['cratesOld',740],['drum',900],['walk',1180],['cart',1570],
    ['drum',1760],['crates',2070],['sand',2300],['walk',2480],['crates',2680],
    ['drum',2860],['barricade',3070],['crates',3260],
  ],({cast,rescue,guard,arrival,pair})=>{
    guard(430,{gag:'smoke'}); guard(505,{gag:'eat'}); rescue(635,'shotgun');
    arrival(380,'sidecar'); guard(740,{onTop:true}); rescue(1180,'heavy',true);
    guard(1390,{enter:true}); cast(1470,'officer'); pair(1590); rescue(1840,'medal');
    cast(1890,'traction'); arrival(1630,'truck',{troops:3}); guard(2070,{onTop:true});
    cast(2300,'mg'); rescue(2480,'rocket'); guard(2680,{onTop:true,nade:true});
    arrival(2310,'sidecar'); guard(2930); rescue(3070,'bombs'); guard(3240,{enter:true});
  },'draisine'),
  district(6,'SOUS PARIS - LES VOUTES','vault','metro',1,3210,[
    ['lamp',180],['pier',410],['drum',610],['lamp',800],['pier',960],['lamp',1260],
    ['crates',1380],['pier',1490],['drum',1720],['lamp',1850],['sand',2040],
    ['pier',2190],['pier',2298],['lamp',2440],['barricade',2580],['crates',2760],['walk',3046],
  ],({cast,rescue,guard,pair,arrival})=>{
    guard(410,{onTop:true}); guard(565,{enter:true}); rescue(710,'heavy'); pair(820);
    rescue(960,'medal',true); guard(1230,{nade:true}); guard(1380,{onTop:true});
    rescue(1490,'shotgun'); cast(1590,'officer'); guard(1740); guard(1800,{enter:true});
    cast(2040,'mg'); guard(2190,{onTop:true}); rescue(2298,'bombs');
    guard(2440,{enter:true,nade:true}); guard(2580,{onTop:true}); rescue(2690,'rocket');
  }),
  district(7,'CHAMP DE MARS - 25 AOUT 1944','tour','dusk',2,3540,[
    ['lamp',110],['cart',420],['car',680],['drum',780],['lamp',940],['awning',1120],
    ['lamp',1520],['barricade',1610],['car',1840],['drum',1920],['lamp',2120],
    ['scaffold',2270],['walk',2400],['crates',2630],['drum',2770],['lamp',2930],
  ],({cast,rescue,guard,pair,arrival})=>{
    pair(485); rescue(620,'heavy'); guard(725,{enter:true}); arrival(490,'sidecar');
    rescue(1120,'rocket',true); guard(1380,{nade:true}); cast(1480,'officer');
    guard(1610,{onTop:true}); rescue(1750,'bombs'); arrival(1540,'truck',{troops:3});
    guard(2100,{enter:true}); guard(2270,{onTop:true}); rescue(2400,'medal');
    guard(2630,{onTop:true}); guard(2710); cast(2810,'officer'); rescue(2950,'heavy');
  },'walker'),
];
