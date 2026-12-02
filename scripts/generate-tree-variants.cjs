// Reproduce the nine background growth histories from the supplied Rhizomorph-derived WASM model.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const root=path.join(__dirname,'..'),out=path.join(root,'public','tree-variants');
fs.mkdirSync(out,{recursive:true});
const original=fs.readFileSync(path.join(root,'public','scd-tree-background.js'),'utf8');
const baseline=JSON.parse(original.match(/const DATA=(.*);/)[1]).params;
const soil=[{water:.65,nut:.7,rootbranch:.22,rangle:48,bias:.2},{water:1,nut:1,rootbranch:.3,rangle:54,bias:.4},{water:1.5,nut:1.5,rootbranch:.38,rangle:62,bias:.55}];
const light=[{light:.75,branch:.16,angle:35,sq:1.15,rq:.9},{light:1,branch:.22,angle:43,sq:1,rq:1},{light:1.25,branch:.28,angle:55,sq:.9,rq:1.1}];
if(!process.argv[2]){
 for(let i=0;i<3;i++)for(let j=0;j<3;j++){const r=cp.spawnSync(process.execPath,[__filename,''+i+j],{stdio:'inherit'});if(r.status!==0)process.exit(r.status||1);}
 process.exit(0);
}
const key=process.argv[2];if(!/^[012]{2}$/.test(key))throw Error('Invalid variant');
const params={...baseline,...soil[+key[0]],...light[+key[1]],sunMode:0,sunEl:90,sunAz:0};
const html=fs.readFileSync(path.join(__dirname,'tree-engine.html'),'utf8');
let engine=[...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].at(-1)[1].split('function parseOBJ')[0];
engine=engine.replace('{node:z.id,flow:z.flow,axis:z.axis,role:z.role});if(z.root){for(let [a,b] of z.fine)seg(g,a,b,.002*SCALE,true);continue}', '{node:z.id,flow:z.flow,axis:z.axis,role:z.role,key:(z.root?"r":"s")+":"+z.id});if(z.root){for(let j=0;j<z.fine.length;j++){let [a,b]=z.fine[j],old=g.segments.length;seg(g,a,b,.002*SCALE,true);if(g.segments.length>old)g.segments.at(-1).key="r:"+z.id+":fine:"+j;}continue}').replace("let source=$('leafMode').value==='source'", "let polyStart=g.polys.length;let source=$('leafMode').value==='source'").replace('{petiole:true,node:z.id,flow:z.flow,axis:z.axis,role:z.role}', '{petiole:true,node:z.id,flow:z.flow,axis:z.axis,role:z.role,key:"s:"+z.id+":bud:"+b.id+":petiole"}').replace('node:z.id,bud:b.id,seedLeaf:b.seedLeaf});}}}return g}', 'node:z.id,bud:b.id,seedLeaf:b.seedLeaf});}for(let j=polyStart;j<g.polys.length;j++)g.polys[j].key="s:"+z.id+":bud:"+b.id+":poly:"+(j-polyStart);}}return g}');
if(!engine.includes('polyStart'))throw Error('Geometry export patch failed');
const run=new Function('params','require','out','key','const document={getElementById:()=>({value:"observed",checked:false})};const fs=require("node:fs");\n'+engine+'\n'+String.raw`
p=params;let keys=[],ids=new Map();const id=k=>{if(!ids.has(k)){ids.set(k,keys.length);keys.push(k)}return ids.get(k)};let packed=[],stats=[],maxY=0;
for(const {step,frames} of sourceTree()){const f=frames.at(-1),g=treeGeometry(f);if(g.segments.some(s=>!s.key)||g.polys.some(s=>!s.key))throw Error('missing IDs');const bytes=[];const u=n=>{if(n<0||n>65535)throw Error('id overflow');bytes.push(n&255,(n>>8)&255)},q=n=>{n=Math.round(n*1000);if(n<-32768||n>32767)throw Error('coordinate overflow');u(n&65535)};const nodes=[...f.shoot,...f.root];u(nodes.length);u(g.segments.length);u(g.polys.length);for(const n of nodes){const pre=n.root?'r:':'s:';u(id(pre+n.id));u(n.parentId===null?65535:id(pre+n.parentId));[...n.start,...n.end].forEach(q);if(!n.root)maxY=Math.max(maxY,n.end[1],n.start[1]);}for(const s of g.segments){u(id(s.key));[...s.a,...s.b,s.w].forEach(q)}for(const l of g.polys){u(id(l.key));bytes.push(l.pts.length);l.pts.flat().forEach(q);for(const v of l.pts)maxY=Math.max(maxY,v[1]);}packed.push(Buffer.from(bytes).toString('base64'));stats.push({shoot:f.shoot.length,root:f.root.length,leaf:f.leafN,limited:f.limited});}
if(packed.length!==51||stats.some(s=>s.limited))throw Error('incomplete');
fs.writeFileSync(out+'/'+key+'.js','window.SCDTreeData='+JSON.stringify({keys,frames:packed,stats,source:'SCD-KU / Rhizomorph derived',params:p,maxY})+';\n');console.log(key,stats.at(-1),maxY);
`);run(params,require,out,key);
