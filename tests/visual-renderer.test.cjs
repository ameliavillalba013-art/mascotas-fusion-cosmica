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
