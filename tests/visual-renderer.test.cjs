'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const file = path.join(__dirname, '..', 'visual-renderer.js');
const load = () => require(file);
test('four real materials have deterministic distinct optical responses and eleven level signatures', () => {
  const {sampleMaterial} = load();
  const themes = ['mascotas','cristales','gotas','frutas'];
  const signatures = themes.map(theme => JSON.stringify(Array.from({length:11}, (_,level) =>
    Array.from({length:19}, (_,i) => sampleMaterial((i%5-2)*0.19, (Math.floor(i/5)-2)*0.2, theme, level, '#6ee7b7','#059669')))));
  assert.equal(new Set(signatures).size, 4, 'themes must not share a sphere shader');
  for (const theme of ['cristales','gotas','frutas']) {
    const levels = Array.from({length:11}, (_,level) => JSON.stringify(Array.from({length:19}, (_,i) => sampleMaterial((i%5-2)*0.19,(Math.floor(i/5)-2)*0.2,theme,level,'#6ee7b7','#059669'))));
    assert.equal(new Set(levels).size, 11, theme+' levels');
    assert.deepEqual(sampleMaterial(.2,.3,theme,5,'#6ee7b7','#059669'), sampleMaterial(.2,.3,theme,5,'#6ee7b7','#059669'));
  }
  assert.ok(sampleMaterial(.6,.2,'gotas',0,'#6ee7b7','#059669')[3] < 255);
});
test('rasterizer bakes bounded antialiased RGBA pixels and rejects unsafe input', () => {
  const v=load();
  assert.equal(typeof v.rasterize, 'function');
  for(const theme of ['mascotas','cristales','gotas','frutas']) {
    const a=v.rasterize(4,theme,{radius:43,c1:'#6ee7b7',c2:'#059669'},9);
    const b=v.rasterize(4,theme,{radius:43,c1:'#6ee7b7',c2:'#059669'},2);
    assert.ok(a.width<=256);
    assert.ok(a.pixels instanceof Uint8ClampedArray);
    assert.equal(a.pixels.length,a.width*a.width*4);
    assert.deepEqual(a.pixels,b.pixels,'DPR capped at two');
    assert.equal(a.pixels[3],0);
    assert.ok(a.pixels[(Math.floor(a.width/2)*a.width+Math.floor(a.width/2))*4+3]>0);
    assert.ok(a.pixels.some((v,i)=>i%4===3&&v>0&&v<255));
  }
  for(const radius of [NaN,Infinity,0,-1,10000]) assert.throws(()=>v.rasterize(0,'mascotas',{radius,c1:'#fff',c2:'#000'}),/radius/);
  assert.throws(()=>v.rasterize(11,'mascotas',{radius:15,c1:'#fff',c2:'#000'}),/level/);
  assert.throws(()=>v.rasterize(0,'oops',{radius:15,c1:'#fff',c2:'#000'}),/theme/);
  assert.throws(()=>v.rasterize(0,'mascotas',{radius:15,c1:'red',c2:'#000'}),/color/);
});
test('original accessory geometry differentiates eleven toys with layered eyes, muzzles and contained ears',()=>{
  const {accessories}=load();
  assert.equal(typeof accessories,'function');
  const signatures=[];
  for(let level=0;level<11;level++) {
    const plan=accessories(level,'mascotas',{ear:['round','cat','bunny'][level%3],crown:level>=6,c1:'#f9a8d4',c2:'#db2777'});
    assert.ok(plan.filter(p=>p.tag==='eye').length>=8,'multi-surface eyes');
    assert.ok(plan.some(p=>p.tag==='muzzle'));
    assert.equal(plan.filter(p=>p.tag==='ear').length,4);
    for(const p of plan.filter(p=>p.type==='oval')) assert.ok(Math.hypot(p.x,p.y)+Math.max(p.rx,p.ry)<=1.15, 'contained toy geometry');
    signatures.push(JSON.stringify(plan));
  }
  assert.equal(new Set(signatures).size,11);
  assert.ok(accessories(3,'gotas',{}).some(p=>p.tag==='bubble'));
  assert.ok(accessories(3,'frutas',{}).some(p=>p.tag==='leaf'));
  assert.ok(accessories(3,'cristales',{}).some(p=>p.tag==='glint'));
});
const animalDef={radius:34,c1:'#f9a8d4',c2:'#db2777'};
function animalPlan(animal,level=0) { return load().accessories(level,'mascotas',{...animalDef,animal}); }
function outlinePoints(part) {
  if(part.type==='path') return part.points;
  return Array.from({length:360},(_,i)=>{
    const a=i*Math.PI/180, x=Math.cos(a)*part.rx, y=Math.sin(a)*part.ry;
    return [part.x+x*Math.cos(part.rotation)-y*Math.sin(part.rotation),part.y+x*Math.sin(part.rotation)+y*Math.cos(part.rotation)];
  });
}
test('explicit gato has pointed inset ears and six fine whiskers inside the bake circle',()=>{
  const plan=animalPlan('gato');
  const ears=plan.filter(p=>p.tag==='cat-ear');
  assert.equal(ears.length,4,'cat has two triangular ears with contrasting inner panels');
  assert.ok(ears.every(p=>p.type==='path'&&p.back));
  assert.equal(plan.filter(p=>p.tag==='whisker').length,6);
  assert.ok(plan.findIndex(p=>p.tag==='whisker')>plan.findLastIndex(p=>p.tag==='cheek'||p.tag==='muzzle'),'whiskers must not be hidden behind cheeks or muzzle');
  for(const p of plan) for(const [x,y] of outlinePoints(p)) assert.ok(Math.hypot(x,y)<=1.025,`${p.tag} is not clipped`);
});
test('animal collection has species-specific anatomy and natural markings, not recolored cats',()=>{
  const requirements={
    conejo:['rabbit-ear','tooth'], perro:['floppy-ear','dog-muzzle','dog-patch'],
    zorro:['fox-ear','fox-ruff'], mapache:['raccoon-ear','raccoon-mask'],
    panda:['panda-ear','panda-mask'], oso:['bear-ear','bear-muzzle'],
    tigre:['tiger-ear','stripe'], leon:['lion-ear','mane'],
    dragon:['horn','wing','scale','dragon-muzzle'],
    'dragon-cosmico':['horn','wing','scale','dragon-muzzle','cosmic-star']
  };
  const signatures=[];
  for(const [animal,tags] of Object.entries(requirements)) {
    const plan=animalPlan(animal);
    for(const tag of tags) assert.ok(plan.some(p=>p.tag===tag),`${animal}: missing ${tag}`);
    assert.ok(plan.filter(p=>p.tag==='eye').length>=8,`${animal}: glossy layered eyes`);
    assert.ok(!plan.some(p=>p.tag==='crown'),'species silhouette must not inherit old crowns');
    for(const p of plan) for(const [x,y] of outlinePoints(p)) assert.ok(Math.hypot(x,y)<=1.025,`${animal}: ${p.tag} is clipped`);
    signatures.push(JSON.stringify(plan.map(({colors,...geometry})=>geometry)));
  }
  assert.equal(new Set(signatures).size,10,'anatomy differs even without palette');
  const rabbit=animalPlan('conejo').filter(p=>p.tag==='rabbit-ear');
  assert.equal(rabbit.length,4);
  assert.ok(rabbit.every(p=>p.ry>p.rx*2),'long upright rabbit ears');
  const dog=animalPlan('perro').filter(p=>p.tag==='floppy-ear');
  assert.equal(dog.length,4);
  assert.ok(dog.every(p=>p.y>-.4&&p.ry>p.rx),'dog ears hang alongside head');
  for(const animal of ['panda','mapache']) {
    const plan=animalPlan(animal), mask=plan.filter(p=>p.tag.endsWith('-mask'));
    assert.equal(mask.length,2);
    assert.ok(mask.every(p=>p.colors.includes('#252735')),'recognizable dark eye masks');
    assert.ok(plan.indexOf(mask[0])<plan.findIndex(p=>p.tag==='eye'));
  }
  const bear=animalPlan('oso').filter(p=>p.tag==='bear-ear');
  assert.equal(bear.length,4);
  assert.ok(bear.every(p=>p.rx===p.ry),'round teddy ears');
  assert.ok(animalPlan('tigre').filter(p=>p.tag==='stripe').length>=7);
  assert.ok(animalPlan('leon').filter(p=>p.tag==='mane').length>=10);
  for(const animal of ['dragon','dragon-cosmico']) {
    const plan=animalPlan(animal);
    assert.equal(plan.filter(p=>p.tag==='horn').length,2);
    assert.equal(plan.filter(p=>p.tag==='wing').length,2);
  }
  assert.equal(animalPlan('dragon-cosmico').find(p=>p.tag==='cosmic-star').points.length,10);
});
function canvasHarness() {
  const calls=[];
  const makeContext=()=>new Proxy({
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    createRadialGradient:()=>({addColorStop(){}}),createLinearGradient:()=>({addColorStop(){}})
  },{get(o,k){return k in o?o[k]:(...args)=>{calls.push([k,...args]);};}});
  const window={devicePixelRatio:1};
  const sandbox={window,Uint8ClampedArray,document:{createElement:()=>({getContext:makeContext})}};
  require('node:vm').runInNewContext(fs.readFileSync(file,'utf8'),sandbox);
  return {v:window.FusionVisuals,calls,makeContext};
}
test('browser API composites every theme using caller-relative transforms and restores on draw failure',()=>{
  const {v,calls,makeContext}=canvasHarness();
  assert.equal(typeof v.drawPiece,'function');
  const def={radius:15,c1:'#f9a8d4',c2:'#db2777',ear:'cat',crown:true};
  for(const theme of ['mascotas','cristales','gotas','frutas']) {
    const local=[];
    const ctx={save:()=>local.push(['save']),restore:()=>local.push(['restore']),translate:(...a)=>local.push(['translate',...a]),rotate:a=>local.push(['rotate',a]),drawImage:(...a)=>local.push(['drawImage',...a])};
    v.drawPiece(ctx,30,40,0,.3,theme,def,99);
    assert.deepEqual(local.slice(0,3),[['save'],['translate',30,40],['rotate',.3]]);
    assert.equal(local.at(-1)[0],'restore');
    assert.deepEqual(local[3].slice(2),[-18.75,-18.75,37.5,37.5]);
    ctx.drawImage=()=>{throw Error('drawing failed');};
    assert.throws(()=>v.drawPiece(ctx,30,40,0,.3,theme,def),/drawing failed/);
    assert.equal(local.at(-1)[0],'restore');
  }
  assert.equal(calls.filter(c=>c[0]==='putImageData').length,4,'actual pixels uploaded on each first bake');
  assert.equal(calls.filter(c=>c[0]==='clearRect').length,0);
  assert.throws(()=>v.drawPiece(makeContext(),NaN,0,0,0,'mascotas',def),/position/);
});
test('sprite cache is lazy, bounded LRU, definition-sensitive and exposes immutable snapshots',()=>{
  const {v,calls,makeContext}=canvasHarness();
  assert.equal(typeof v.getCacheStats,'function');
  assert.deepEqual(JSON.parse(JSON.stringify(v.getCacheStats())),{size:0,hits:0,misses:0,limit:88});
  const ctx=makeContext(),def={radius:2,c1:'#f9a8d4',c2:'#db2777',ear:'cat'};
  v.drawPiece(ctx,0,0,0,0,'mascotas',def);
  const uploads=()=>calls.filter(c=>c[0]==='putImageData').length;
  const first=uploads();
  v.drawPiece(ctx,400,500,0,2,'mascotas',def,100000);
  assert.equal(uploads(),first,'position, rotation and time do not rebake');
  assert.equal(v.getCacheStats().hits,1);
  const snapshot=v.getCacheStats();
  assert.ok(Object.isFrozen(snapshot));
  assert.throws(()=>{snapshot.size=999;},TypeError);
  for(let i=1;i<=88;i++) v.drawPiece(ctx,0,0,0,0,'mascotas',{...def,c1:'#'+i.toString(16).padStart(6,'0')});
  assert.equal(v.getCacheStats().size,88);
  const misses=v.getCacheStats().misses;
  v.drawPiece(ctx,0,0,0,0,'mascotas',def);
  assert.equal(v.getCacheStats().misses,misses+1,'oldest sprite evicted');
  assert.equal(v.getCacheStats().size,88);
  v.clearCache();
  assert.deepEqual(JSON.parse(JSON.stringify(v.getCacheStats())),{size:0,hits:0,misses:0,limit:88});
});
test('animal identity changes cached sprite but position and time do not regenerate anatomy',()=>{
  const {v,calls,makeContext}=canvasHarness(),ctx=makeContext();
  for(const animal of ['gato','conejo','perro','zorro','mapache','panda','oso','tigre','leon','dragon','dragon-cosmico']) {
    v.drawPiece(ctx,0,0,0,0,'mascotas',{...animalDef,animal});
    v.drawPiece(ctx,80,20,0,.8,'mascotas',{...animalDef,animal},900);
  }
  assert.equal(v.getCacheStats().misses,11,'each animal bakes its own sprite at same level and palette');
  assert.equal(v.getCacheStats().hits,11);
  assert.equal(calls.filter(c=>c[0]==='putImageData').length,11);
  const clips=calls.filter(c=>c[0]==='clip');
  assert.equal(clips.length,11);
  for(let i=0;i<calls.length;i++) if(calls[i][0]==='clip') assert.deepEqual(calls[i-1],['arc',0,0,1.025,0,Math.PI*2]);
});
test('animal definitions keep material pixels, other themes and legacy accessory plans unchanged',()=>{
  const v=load();
  for(const theme of ['mascotas','cristales','gotas','frutas']) {
    assert.deepEqual(v.rasterize(4,theme,animalDef),v.rasterize(4,theme,{...animalDef,animal:'dragon-cosmico'}));
    if(theme!=='mascotas') assert.deepEqual(v.accessories(4,theme,animalDef),v.accessories(4,theme,{...animalDef,animal:'dragon-cosmico'}));
  }
  assert.deepEqual(v.accessories(4,'mascotas',animalDef),v.accessories(4,'mascotas',{...animalDef,animal:'future-species'}),'unknown ids retain fallback');
  const animals=['gato','conejo','perro','zorro','mapache','panda','oso','tigre','leon','dragon','dragon-cosmico'];
  for(let level=0;level<11;level++) for(const animal of animals) {
    const plan=v.accessories(level,'mascotas',{...animalDef,animal,crown:true,ear:'bunny'});
    assert.ok(!plan.some(p=>p.tag==='crown'||p.tag==='ear'),'explicit species overrides legacy ornaments');
    for(const part of plan) for(const [x,y] of outlinePoints(part)) assert.ok(Math.hypot(x,y)<=1.025,`${level} ${animal} ${part.tag}`);
  }
});
test('rabbit composition reserves visible ear height instead of hiding long ears behind the head',()=>{
  const {v,calls,makeContext}=canvasHarness();
  const def={radius:34,c1:'#bae6fd',c2:'#0284c7',animal:'conejo'};
  v.drawPiece(makeContext(),0,0,1,0,'mascotas',def);
  const body=calls.find(c=>c[0]==='drawImage'&&c[2]===-1.25&&c[4]===2.5);
  assert.ok(body,'Actual baked body composition must be inspected');
  assert.deepEqual(body.slice(2),[-1.25,-.875,2.5,1.95]);
  assert.equal(def.radius,34,'Visual head composition must not alter the collision definition');
});

test('public material sampler rejects nonfinite coordinates and invalid material definitions',()=>{
  const {sampleMaterial}=load();
  for(const x of [NaN,Infinity,-Infinity]) assert.throws(()=>sampleMaterial(x,0,'mascotas',0,'#fff','#000'),/coordinate/);
  assert.throws(()=>sampleMaterial(0,0,'cristales',-1,'#fff','#000'),/level/);
  assert.throws(()=>sampleMaterial(0,0,'unknown',0,'#fff','#000'),/theme/);
  assert.throws(()=>sampleMaterial(0,0,'mascotas',0,'#xyzxyz','#000'),/color/);
});
test('vinyl surface uses sphere normals: lit shoulder is brighter than opposite shoulder', () => {
  assert.ok(fs.existsSync(file), 'renderer module must exist');
  const {sampleMaterial} = load();
  const a = sampleMaterial(-0.35, -0.4, 'mascotas', 0, '#f9a8d4', '#db2777');
  const b = sampleMaterial(0.35, 0.4, 'mascotas', 0, '#f9a8d4', '#db2777');
  assert.equal(a.length, 4);
  assert.ok(a[0]+a[1]+a[2] > b[0]+b[1]+b[2]+70);
  assert.equal(a[3], 255);
  assert.deepEqual(sampleMaterial(2, 0, 'mascotas', 0, '#fff', '#000'), [0,0,0,0]);
});
