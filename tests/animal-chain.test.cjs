'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const match=html.match(/const LEVELS = (\[[\s\S]*?\n    \]);/);
assert.ok(match,'Read the actual production level definitions');
const levels=vm.runInNewContext(match[1]);
const ids=['gato','conejo','perro','zorro','mapache','panda','oso','tigre','leon','dragon','dragon-cosmico'];
const names=['Gato','Conejo','Perro','Zorro','Mapache','Panda','Oso','Tigre','León','Dragón','Dragón cósmico'];
test('eleven distinct animal species begin cat to rabbit to dog and end at the existing giant',()=>{
  assert.deepEqual(Array.from(levels,l=>l.animal),ids);
  assert.deepEqual(Array.from(levels,l=>l.animalName),names);
  assert.equal(new Set(levels.map(l=>l.animal)).size,11);
});
test('new animal identities preserve every collision radius and score value',()=>{
  assert.deepEqual(Array.from(levels,l=>l.radius),[15,21,28,35,43,52,62,73,85,98,116]);
  assert.deepEqual(Array.from(levels,l=>l.points),[2,4,8,16,32,64,128,256,512,1024,2048]);
});
test('production theme-aware names explain the species without relabeling other materials',()=>{
  const fn=html.match(/function levelName\(index, theme = currentTheme\) \{[^}]+\}/);
  assert.ok(fn,'A real shared label helper must serve the guide and next preview');
  const sandbox=vm.createContext({});
  vm.runInContext('const LEVELS='+match[1]+';'+fn[0],sandbox);
  for(let i=0;i<11;i++){
    assert.equal(vm.runInContext(`levelName(${i},'mascotas')`,sandbox),names[i]);
    for(const theme of ['cristales','gotas','frutas']) assert.equal(vm.runInContext(`levelName(${i},'${theme}')`,sandbox),'Nivel '+(i+1));
  }
  assert.match(html,/id="evoDescription"/);
});
