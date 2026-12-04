/* Original offline toy atelier. No game state, clocks, assets or storage. */
(function (root) {
  'use strict';
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  function rgb(hex) {
    let s = String(hex).replace('#', '');
    if (s.length === 3) s = s.split('').map(c => c + c).join('');
    const n = parseInt(s, 16);
    return [n >> 16 & 255, n >> 8 & 255, n & 255];
  }
  const noise = (x,y,s) => { const n = Math.sin(x*127.1+y*311.7+s*74.7)*43758.5453; return n-Math.floor(n); };
  // Two triangulated rings with a deliberately displaced table, like cut tourmaline.
  const cuts = Array.from({length:11}, (_,level) => {
    const count = 6 + level%5, inner = [], outer = [];
    for (let i=0;i<count;i++) {
      const a = i*Math.PI*2/count-Math.PI/2;
      inner.push([Math.cos(a)*.49-.09, Math.sin(a)*.49-.11, .84]);
      outer.push([Math.cos(a)*.98, Math.sin(a)*.98, .08]);
    }
    const triangles=[];
    const add=(a,b,c) => {
      const u=b.map((v,i)=>v-a[i]), v=c.map((w,i)=>w-a[i]);
      let n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
      const len=Math.hypot(...n); n=n.map(v=>v/len*(n[2]<0?-1:1));
      triangles.push({a,b,c,n});
    };
    for(let i=0;i<count;i++) { const j=(i+1)%count; add([-.09,-.11,1.03],inner[i],inner[j]); add(inner[i],outer[i],outer[j]); add(inner[i],outer[j],inner[j]); }
    return triangles;
  });
  function crystalFace(x,y,level) {
    for(const t of cuts[level]) {
      const {a,b,c}=t;
      const d=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);
      const u=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(y-c[1]))/d;
      const v=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(y-c[1]))/d;
      if(u>=0&&v>=0&&u+v<=1) return {n:t.n, edge:Math.min(u,v,1-u-v)};
    }
    return null;
  }
  function sampleMaterial(x,y,theme,level,c1,c2) {
    if(!Number.isFinite(x)||!Number.isFinite(y)) throw new TypeError('invalid coordinate');
    validate(level,theme,{radius:1,c1,c2});
    return shadeMaterial(x,y,theme,level,c1,c2);
  }
  function shadeMaterial(x, y, theme, level, c1, c2) {
    const rr = x*x + y*y;
    if (rr >= 1) return [0, 0, 0, 0];
    const z = Math.sqrt(1-rr);
    let nx=x,ny=y,nz=z, edge=0;
    if(theme==='cristales') {
      const face=crystalFace(x,y,level);
      if(!face) return [0,0,0,0];
      [nx,ny,nz]=face.n; edge=face.edge;
    }
    const diffuse = Math.max(0, -0.43*nx - 0.56*ny + 0.708*nz);
    const spec = Math.pow(Math.max(0, -0.26*nx - 0.34*ny + 0.904*nz), theme==='frutas'?20:46);
    const a = Array.isArray(c1)?c1:rgb(c1), b = Array.isArray(c2)?c2:rgb(c2);
    let mix = clamp(0.28 + y*0.26 + (1-z)*0.28, 0, 1), extra=0, alpha=255, shade=0.28+0.72*diffuse;
    if(theme==='cristales') {
      mix=clamp(.44+ny*.4+level*.006,0,1);
      extra=edge<.014?45:0;
      shade=.24+.92*diffuse;
    } else if(theme==='gotas') {
      const wave=Math.sin(19*Math.sqrt((x+.12)**2+(y-.40)**2)+level*.63);
      extra= Math.pow(1-z,3)*100 + Math.pow(Math.max(0,wave),18)*24*z;
      mix=clamp(.65-z*.5+level*.009,0,1);
      shade=.45+.52*diffuse;
      alpha=Math.round(180+z*45+Math.pow(1-z,3)*30);
    } else if(theme==='frutas') {
      const grain=noise(Math.floor(x*220),Math.floor(y*220),level);
      const stripes=Math.sin(Math.atan2(x,z)*(9+level)*2+Math.sin(y*7));
      extra=(grain-.5)*17;
      shade+=stripes*(level%3===0?.085:.022);
      if(grain>.979) extra+=28;
      mix=clamp(mix+level*.004,0,1);
    }
    return a.map((v,i) => Math.round(clamp((v*(1-mix)+b[i]*mix)*shade+spec*(theme==='frutas'?28:100)+extra+Math.pow(1-z,4)*[15,29,32][i],0,255))).concat(alpha);
  }
  function validate(level,theme,def) {
    if(!Number.isInteger(level)||level<0||level>10) throw new RangeError('level must be 0..10');
    if(!['mascotas','cristales','gotas','frutas'].includes(theme)) throw new RangeError('unknown theme');
    if(!def||!Number.isFinite(def.radius)||def.radius<1||def.radius>256) throw new RangeError('invalid radius');
    if(![def.c1,def.c2].every(c=>typeof c==='string'&&/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(c))) throw new TypeError('invalid hex color');
  }
  function rasterize(level,theme,def,dpr=1) {
    validate(level,theme,def);
    dpr=Number.isFinite(dpr)?clamp(dpr,1,2):1;
    const width=Math.min(256,Math.max(48,Math.ceil(def.radius*2.5*dpr)));
    const pixels=new Uint8ClampedArray(width*width*4), scale=width/2.5;
    const a=rgb(def.c1), b=rgb(def.c2);
    for(let py=0;py<width;py++) for(let px=0;px<width;px++) {
      let x=(px+.5-width/2)/scale, y=(py+.5-width/2)/scale;
      if(theme==='mascotas') { x/=.96; y=(y-.10)/.85; }
      const color=shadeMaterial(x,y,theme,level,a,b);
      let coverage=clamp((1-Math.hypot(x,y))*scale,0,1);
      if(theme==='cristales'&&color[3]) {
        const n=6+level%5;
        let distance=1;
        for(let i=0;i<n;i++) { const t=(i+.5)*Math.PI*2/n-Math.PI/2; distance=Math.min(distance,.98*Math.cos(Math.PI/n)-x*Math.cos(t)-y*Math.sin(t)); }
        coverage=clamp(distance*scale,0,1);
      }
      color[3]*=coverage;
      pixels.set(color,(py*width+px)*4);
    }
    return {width,pixels,logicalSize:def.radius*2.5};
  }
  function accessories(level,theme,def) {
    const out=[];
    const oval=(tag,x,y,rx,ry,colors,rotation=0,back=false)=>out.push({type:'oval',tag,x,y,rx,ry,colors,rotation,back});
    const path=(tag,points,colors,back=false)=>out.push({type:'path',tag,points,colors,back});
    if(theme==='mascotas') {
      const cream=['#fff7de','#f6dfc3','#bc927f'], ink=['#344963','#0b1428','#050b18'];
      // Species anatomy is baked once, never generated in the frame loop.
      const animal=['gato','conejo','perro','zorro','mapache','panda','oso','tigre','leon','dragon','dragon-cosmico'].includes(def.animal)?def.animal:null;
      const fur=['#fff2e0',def.c1,def.c2], pink=['#ffe7d8','#eaa1b5','#a96088'];
      const dark=['#615b70','#252735','#141a28'], honey=['#f8d5a3','#bd8452','#704c3b'];
      const dragon=animal==='dragon'||animal==='dragon-cosmico';
      // Natural markings sit above pastel vinyl, below the raised face optics.
      if(animal==='leon') for(let i=0;i<14;i++) {
        const a=i*Math.PI*2/14;
        oval('mane',Math.cos(a)*.70,Math.sin(a)*.69+.035,.20,.23,honey,a-Math.PI/2);
      }
      if(animal==='panda') oval('panda-face',0,.06,.70,.66,cream);
      if(animal==='perro') oval('dog-patch',-.30,-.025,.28,.35,honey,-.25);
      for(const s of [-1,1]) {
        if(animal==='conejo') {
          oval('rabbit-ear',s*.29,-.63,.115,.34,fur,s*.08,true);
          oval('rabbit-ear',s*.29,-.66,.052,.245,pink,s*.08,true);
        } else if(animal==='perro') {
          oval('floppy-ear',s*.72,-.20,.18,.38,honey,-s*.16);
          oval('floppy-ear',s*.74,-.18,.075,.25,pink,-s*.16);
        } else if(animal==='zorro') {
          path('fox-ear',[[s*.26,-.55],[s*.55,-.83],[s*.77,-.30]],honey,true);
          path('fox-ear',[[s*.39,-.55],[s*.55,-.73],[s*.67,-.39]],dark,true);
          path('fox-ruff',[[s*.18,.20],[s*.66,.12],[s*.81,.30],[s*.68,.35],[s*.69,.50],[s*.52,.46],[s*.39,.66],[s*.12,.52]],cream);
        } else if(['mapache','panda','oso','tigre','leon'].includes(animal)) {
          const tag={mapache:'raccoon',panda:'panda',oso:'bear',tigre:'tiger',leon:'lion'}[animal];
          const r=animal==='oso'?.22:.19;
          oval(tag+'-ear',s*.52,-.59,r,r,animal==='panda'?dark:animal==='leon'?honey:fur,0,true);
          oval(tag+'-ear',s*.52,-.59,r*.55,r*.55,animal==='panda'?honey:pink,0,true);
        }
        if(animal==='mapache') path('raccoon-mask',[[s*.07,-.10],[s*.27,-.25],[s*.61,-.19],[s*.76,.05],[s*.52,.23],[s*.18,.21]],dark);
        if(animal==='panda') oval('panda-mask',s*.32,.015,.235,.30,dark,s*.30);
        if(animal==='tigre') {
          for(let i=0;i<3;i++) {
            const y=-.22+i*.22;
            path('stripe',[[s*(.72-i*.025),y-.055],[s*(.43+i*.025),y+.035],[s*(.76-i*.025),y+.055]],dark);
          }
          oval('tiger-ruff',s*.47,.48,.21,.15,cream,s*.2);
        }
        if(dragon) {
          path('horn',[[s*.30,-.56],[s*.41,-.91],[s*.54,-.82],[s*.55,-.48]],['#fff7d2','#e6c18a','#9d7957']);
          // Folded fan wings remain fully inside the original collision envelope.
          path('wing',[[s*.58,-.28],[s*.89,-.36],[s*.94,-.04],[s*.82,.02],[s*.93,.17],[s*.77,.14],[s*.84,.35],[s*.58,.28]],['#cffbf0',def.c2,'#3c486c']);
          path('wing-rib',[[s*.62,-.20],[s*.87,-.28],[s*.65,-.13],[s*.83,.16]],['#e9ffe8','#88bfb9','#45657d']);
        }
      }
      if(animal==='tigre') path('stripe',[[-.075,-.63],[.075,-.63],[0,-.30]],dark);
      if(dragon) for(let i=0;i<3;i++) {
        const y=-.62+i*.16;
        path('scale',[[0,y-.07],[.095,y],[0,y+.08],[-.095,y]],['#e6ffec','#7bc5bf','#3c6e86']);
      }
      if(animal==='gato') for(const s of [-1,1]) {
        path('cat-ear',[[s*.23,-.54],[s*.59,-.79],[s*.76,-.30]],['#fff1ec',def.c1,def.c2],true);
        path('cat-ear',[[s*.37,-.54],[s*.58,-.69],[s*.67,-.39]],['#ffe3da','#db8d9f','#a95881'],true);
      }
      const ear=animal?'species':def.ear||'round';
      for(const sign of [-1,1]) {
        const x=sign*.51;
        if(ear==='cat') {
          path('ear',[[sign*.24,-.55],[sign*.74,-.90],[sign*.80,-.26]],['#fff1ec',def.c1,def.c2],true);
          path('ear',[[sign*.40,-.56],[sign*.69,-.76],[sign*.70,-.40]],['#ffe3da','#db8d9f','#a95881'],true);
        } else if(!animal) {
          oval('ear',x,-.55,ear==='bunny'?.18:.25,ear==='bunny'?.36:.25,['#fff2ed',def.c1,def.c2],sign*.23,true);
          oval('ear',x,-.63,ear==='bunny'?.085:.14,ear==='bunny'?.25:.14,['#ffe7d8','#f4a8bd','#bb6a99'],sign*.23,true);
        }
        oval('cheek',sign*.59,.34,.19,.105,['#ffeadb','#f0a6ad','rgba(216,112,143,.2)']);
      }
      // Small raised forehead patches identify the collection even at matching colors.
      if(!animal) for(let i=0;i<1+level%4;i++) oval('mark',(i-(level%4)/2)*.11,-.36-Math.abs(i-(level%4)/2)*.025,.035,.07,['#fff5dd',def.c1,def.c2],-.25);
      const eyeX=.30+(level%3)*.015, eyeY=.02+(level%2)*.035;
      for(const sign of [-1,1]) {
        oval('eye',sign*eyeX,eyeY+.018,.19,.218,['#664b65','#433347','#17213a']);
        oval('eye',sign*eyeX,eyeY,.153,.185,ink);
        oval('eye',sign*eyeX+.028,eyeY+.085,.10,.055,['#8be5df','#3c8d9a','#193a52']);
        oval('eye',sign*eyeX-.045,eyeY-.065,.052,.068,['#ffffff','#fff8df','#d8ecee'],-.35);
        oval('eye',sign*eyeX+.053,eyeY+.031,.023,.025,['#ffffff','#c8ffff','#7accdd']);
        oval('brow',sign*eyeX,-.235,.12,.032,[def.c2,'#5d4963','#36415b'],sign*(level%2?.16:-.13));
      }
      if(animal==='perro'||animal==='oso'||dragon) {
        const tag=dragon?'dragon-muzzle':animal==='perro'?'dog-muzzle':'bear-muzzle';
        oval(tag,0,dragon?.38:.40,dragon?.40:.33,dragon?.23:.245,dragon?fur:cream);
        for(const s of [-1,1]) oval(dragon?'nostril':'muzzle-dot',s*(dragon?.20:.12),dragon?.30:.38,dragon?.035:.016,dragon?.042:.016,ink);
      } else {
        oval('muzzle',0,.40,.34,.22,['#9c7a86','#86667c','#503e5e']);
        oval('muzzle',-.125,.347,.205,.175,cream,-.15);
        oval('muzzle',.125,.347,.205,.175,cream,.15);
      }
      oval('nose',0,.259,.088,.061,['#7e5e77','#3b304a','#1a2037']);
      oval('nose',-.022,.241,.026,.014,['#ffddd7','#cfa4ba','#987286']);
      path('mouth',[[-.055,.405],[0,.435],[.06,.401],[0,.47]],['#6f4c62','#51374e','#332d47']);
      if(level%3===2) oval('tongue',.025,.48,.05,.048,['#ffddcd','#f592a6','#d6638d']);
      if(animal==='gato') for(const s of [-1,1]) for(let i=0;i<3;i++) {
        const y=.29+i*.075;
        path('whisker',[[s*.43,y],[s*.73,y+(i-1)*.065],[s*.44,y+.014]],['#fff7de','#b9969c','#705b75']);
      }
      if(animal==='conejo') for(const s of [-1,1]) path('tooth',[[s*.01,.445],[s*.085,.445],[s*.075,.565],[s*.012,.565]],['#ffffff','#fff7de','#c6b6ab']);
      if(animal==='dragon-cosmico') {
        const star=Array.from({length:10},(_,i)=>{
          const a=i*Math.PI/5-Math.PI/2,r=i%2?.063:.14;
          return [Math.cos(a)*r,Math.sin(a)*r-.48];
        });
        path('cosmic-star',star,['#fffde5','#ffe59f','#c69365']);
        for(const s of [-1,1]) for(let i=0;i<3;i++) oval('stardust',s*(.47+i*.09),.53-i*.10,.018,.018,['#ffffff','#d5fff4','#80bbd7']);
      }
      if(def.crown&&!animal) {
        path('crown',[[-.25,-.65],[-.29,-.89],[-.13,-.80],[0,-1.00],[.13,-.80],[.29,-.89],[.25,-.65]],['#fff8cf','#efc76c','#976a36']);
        oval('jewel',0,-.76,.044,.059,['#d8ffed','#55d7cf','#168a9d']);
      }
    } else if(theme==='gotas') {
      oval('refraction',.14,.57,.45,.12,['rgba(228,255,245,.65)','rgba(92,251,229,.22)','rgba(30,131,181,0)'],-.22);
      for(let i=0;i<3+level%4;i++) {
        const x=(noise(i,2,level)-.5)*1.2, y=(noise(i,4,level)-.5)*1.15, r=.025+noise(i,9,level)*.065;
        oval('bubble',x,y,r,r,['rgba(255,255,255,.8)','rgba(164,255,246,.05)','rgba(124,234,255,.5)']);
        oval('bubble',x-r*.30,y-r*.38,r*.24,r*.18,['#f0fff7','#e3fffb','rgba(210,255,255,.1)']);
      }
      oval('glint',-.40,-.48,.075,.20,['#ffffff','rgba(246,255,251,.85)','rgba(210,255,255,.05)'],.65);
      oval('glint',-.23,-.66,.055,.026,['#ffffff','#edfff6','rgba(210,255,255,0)'],.3);
    } else if(theme==='frutas') {
      oval('dimple',0,-.74,.20,.095,['#1d493b','#2b493d','#172c31']);
      path('stem',[[-.035,-.71],[-.08,-.96],[.01,-1.01],[.065,-.73]],['#d7bf8d','#82633f','#3e3e2f']);
      oval('leaf',.20,-.77,.25,.115,['#def3a2','#71b978','#235b52'],-.45);
      path('vein',[[.02,-.69],[.39,-.86],[.18,-.75]],['#f0efb4','#a9d08b','#42846b']);
      oval('glint',-.43,-.40,.045,.11,['rgba(255,248,217,.6)','rgba(255,249,224,.2)','rgba(255,255,255,0)'],.5);
      if(level%3===1) for(let i=0;i<9;i++) {
        const a=i*2.399, r=.20+Math.sqrt(i/9)*.53;
        oval('seed',Math.cos(a)*r,Math.sin(a)*r+.09,.022,.044,['#fff4c2','#ecd080','#9b703c'],a*.3);
      }
    } else if(theme==='cristales') {
      const x=-.30+(level%3)*.09,y=-.42;
      path('glint',[[x-.12,y],[x-.025,y-.025],[x,y-.15],[x+.025,y-.025],[x+.12,y],[x+.025,y+.025],[x,y+.14],[x-.025,y+.025]],['#ffffff','#efffe9','#a8eee4']);
    }
    return out;
  }
  // 88 × 256² × RGBA = 22 MiB maximum retained pixel payload (normally much less).
  const cache=new Map(), LIMIT=88;
  let hits=0,misses=0;
  const getCacheStats=()=>Object.freeze({size:cache.size,hits,misses,limit:LIMIT});
  function clearCache() { cache.clear(); hits=misses=0; }
  function canvas(width) {
    let c;
    if(typeof OffscreenCanvas!=='undefined') c=new OffscreenCanvas(width,width);
    else if(typeof document!=='undefined') { c=document.createElement('canvas'); c.width=c.height=width; }
    else throw new Error('Canvas2D environment required for drawPiece');
    return c;
  }
  function paintAccessory(ctx,p,width) {
    ctx.save();
    try {
      let gradient;
      if(p.type==='oval') {
        ctx.translate(p.x,p.y); ctx.rotate(p.rotation); ctx.scale(p.rx,p.ry);
        gradient=ctx.createRadialGradient(-.33,-.44,.05,-.06,-.06,1.12);
        gradient.addColorStop(0,p.colors[0]); gradient.addColorStop(.48,p.colors[1]); gradient.addColorStop(1,p.colors[2]);
        ctx.beginPath(); ctx.arc(0,0,1,0,Math.PI*2);
      } else {
        const ys=p.points.map(a=>a[1]);
        gradient=ctx.createLinearGradient(-.2,Math.min(...ys),.25,Math.max(...ys));
        gradient.addColorStop(0,p.colors[0]); gradient.addColorStop(.36,p.colors[1]); gradient.addColorStop(1,p.colors[2]);
        ctx.beginPath(); p.points.forEach((a,i)=>i?ctx.lineTo(...a):ctx.moveTo(...a)); ctx.closePath();
        ctx.lineJoin='round';
      }
      if(['muzzle','leaf','crown'].includes(p.tag)||(p.tag==='eye'&&p.colors[0]==='#664b65')) {
        ctx.shadowColor='rgba(8,13,35,.32)'; ctx.shadowBlur=width*.012; ctx.shadowOffsetY=width*.006;
      }
      ctx.fillStyle=gradient; ctx.fill();
    } finally { ctx.restore(); }
  }
  function bake(level,theme,def,dpr) {
    const raster=rasterize(level,theme,def,dpr), width=raster.width;
    const body=canvas(width), bctx=body.getContext('2d');
    const image=bctx.createImageData(width,width); image.data.set(raster.pixels); bctx.putImageData(image,0,0);
    const sprite=canvas(width), ctx=sprite.getContext('2d');
    ctx.translate(width/2,width/2); ctx.scale(width/2.5,width/2.5);
    ctx.save(); ctx.translate(.035,.91); ctx.scale(.97,.24);
    const shadow=ctx.createRadialGradient(0,0,.12,0,0,1);
    shadow.addColorStop(0,'rgba(3,9,27,.48)'); shadow.addColorStop(.42,'rgba(5,14,34,.23)'); shadow.addColorStop(1,'rgba(5,14,34,0)');
    ctx.fillStyle=shadow; ctx.beginPath(); ctx.arc(0,0,1,0,Math.PI*2); ctx.fill(); ctx.restore();
    const plan=accessories(level,theme,def);
    ctx.save(); ctx.beginPath(); ctx.arc(0,0,1.025,0,Math.PI*2); ctx.clip();
    for(const p of plan) if(p.back) paintAccessory(ctx,p,width);
    // Lower the rabbit's head visually so its long ears are actually visible.
    // Physics stays circular with the unchanged shared collision definition.
    const rabbit = theme === 'mascotas' && def.animal === 'conejo';
    ctx.drawImage(body,-1.25,rabbit ? -.875 : -1.25,2.5,rabbit ? 1.95 : 2.5);
    for(const p of plan) if(!p.back) paintAccessory(ctx,p,width);
    ctx.restore();
    return sprite;
  }
  /** Composites one cached sprite; caller transform, clip, opacity and styles survive. */
  function drawPiece(ctx,x,y,level,angle,theme,def,nowOptional) {
    validate(level,theme,def);
    if(![x,y,angle].every(Number.isFinite)) throw new TypeError('invalid position or angle');
    if(!ctx||typeof ctx.drawImage!=='function') throw new TypeError('Canvas2D context required');
    const dpr=root&&Number.isFinite(root.devicePixelRatio)?clamp(root.devicePixelRatio,1,2):1;
    const key=JSON.stringify([level,theme,def.radius,def.c1,def.c2,def.animal,def.ear,!!def.crown,!!def.leaf,def.sides,def.points,dpr]);
    let sprite=cache.get(key);
    if(sprite) { hits++; cache.delete(key); cache.set(key,sprite); }
    else {
      sprite=bake(level,theme,def,dpr); misses++;
      if(cache.size>=LIMIT) cache.delete(cache.keys().next().value);
      cache.set(key,sprite);
    }
    const size=def.radius*2.5;
    ctx.save();
    try { ctx.translate(x,y); ctx.rotate(angle); ctx.drawImage(sprite,-size/2,-size/2,size,size); }
    finally { ctx.restore(); }
  }
  const api = Object.freeze({sampleMaterial,rasterize,accessories,drawPiece,getCacheStats,clearCache});
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.FusionVisuals = api;
})(typeof window !== 'undefined' ? window : null);
