const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const {Miniflare}=require('miniflare');
test('shared bank persists across users, accepts public writes and rejects stale edits, retains history and photos',async()=>{
 const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("ok")}}',compatibilityDate:'2026-01-01',d1Databases:['DB'],r2Buckets:['BUCKET']});
 try{
 const env={DB:await mf.getD1Database('DB'),BUCKET:await mf.getR2Bucket('BUCKET')};
 for(const sql of fs.readFileSync('drizzle/0000_brown_sentinels.sql','utf8').split('--> statement-breakpoint'))await env.DB.prepare(sql).run();
 function api(file){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports,require:()=>({env}),Response,Request,URL,crypto:require('node:crypto').webcrypto});return exports;}
 const a=api('app/api/shared-routes/route.ts'),photos=api('app/api/passage-photo/route.ts');
 const route={photoReview:{version:3,rows:[{name:'A',original:{lat:'0 N'},changes:['normalisasi']}]},id:'gpx-test',title:'Test',from:'A',to:'B',vessel:'PML',distance:'2',points:[{name:'A',lat:0,lon:110},{name:'B',lat:-1,lon:111}]};
 const post=(revision=0,r=route,origin='https://pml.test')=>a.POST(new Request('https://pml.test/api/shared-routes',{method:'POST',headers:{origin},body:JSON.stringify({route:r,revision})}));
 assert.equal((await post()).status,200);
 let data=await(await a.GET()).json();assert.equal(data.routes[0].points[0].lat,0);assert.equal(data.routes[0].revision,1);assert.equal(data.routes[0].photoReview.rows[0].original.lat,'0 N');
 assert.equal((await post(1,{...route,title:'Updated'})).status,200);
 assert.equal((await post(1)).status,409);assert.equal((await post(0)).status,409);
 assert.equal((await post(2,{...route,points:[{name:'bad',lat:100,lon:0}]})).status,400);
 assert.equal((await post(2,route,'https://other.test')).status,403);
 const count=await env.DB.prepare('SELECT count(*) AS n FROM route_versions').first();assert.equal(count.n,2);
 const image=await photos.POST(new Request('https://pml.test/api/passage-photo',{method:'POST',headers:{origin:'https://pml.test','content-type':'image/png'},body:new Uint8Array([137,80,78,71])}));assert.equal(image.status,200);const {key}=await image.json();assert.equal((await photos.GET(new Request('https://pml.test/api/passage-photo?key='+key))).status,200);
 assert.equal((await post(2,{...route,title:'Public edit'})).status,200);assert.equal((await a.GET()).status,200);
 data=await(await a.GET()).json();assert.equal(data.routes[0].title,'Public edit');
 const del=(r,revision,origin='https://pml.test')=>a.DELETE(new Request('https://pml.test/api/shared-routes',{method:'DELETE',headers:{origin},body:JSON.stringify({route:r,revision})}));
 assert.equal((await del(route,1)).status,409);
 assert.equal((await del(route,3,'https://evil.test')).status,403);
 assert.equal((await del(route,3)).status,200);
 assert.equal((await del(route,3)).status,200);
 data=await(await a.GET()).json();assert.equal(data.routes[0].archived,true);assert.equal(data.routes[0].revision,4);
 const sheet={...route,id:12345};assert.equal((await del(sheet,0)).status,200);
 data=await(await a.GET()).json();assert.equal(data.routes.find(r=>r.id===12345).archived,true);
 assert.equal((await env.DB.prepare('SELECT count(*) AS n FROM route_versions').first()).n,5);
 assert.equal((await post(4)).status,409);
 const restore=revision=>a.PATCH(new Request('https://pml.test/api/shared-routes',{method:'PATCH',headers:{origin:'https://pml.test'},body:JSON.stringify({id:route.id,revision})}));
 assert.equal((await restore(2)).status,409);assert.equal((await restore(4)).status,200);
 data=await(await a.GET()).json();assert.equal(data.routes.find(r=>r.id===route.id).archived,undefined);assert.equal(data.routes.find(r=>r.id===route.id).revision,5);
 assert.equal((await restore(4)).status,409);
 const rename=(revision,names)=>a.PATCH(new Request('https://pml.test/api/shared-routes',{method:'PATCH',headers:{origin:'https://pml.test'},body:JSON.stringify({id:route.id,revision,names})}));
 const names={routeName:' Rute baru → tujuan ',vessel:' TB PML 31 '};
 assert.equal((await rename(5,{...names,vessel:' '})).status,400);
 assert.equal((await rename(4,names)).status,409);
 const renamed=await (await rename(5,names)).json();
 assert.equal(renamed.route.routeName,'Rute baru → tujuan');
 assert.equal(renamed.route.vessel,'TB PML 31');
 assert.equal(renamed.route.title,'Public edit');
 assert.deepEqual(renamed.route.points,route.points);
 assert.deepEqual(renamed.route.photoReview,route.photoReview);
 assert.equal((await rename(5,names)).status,409);
 assert.equal((await post(6,renamed.route)).status,200);
 data=await(await a.GET()).json();
 assert.equal(data.routes.find(r=>r.id===route.id).routeName,'Rute baru → tujuan');



 }finally{await mf.dispose();}
});
