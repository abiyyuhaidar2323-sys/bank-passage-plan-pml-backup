const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');const c={};vm.createContext(c);vm.runInContext(fs.readFileSync('public/weather-field.js','utf8'),c);const {lattice,field}=c.PMLWeatherField;
const sample=p=>({...p,magnitude:1+(p.lon+120)/100,dx:Math.sin((p.lat+p.lon)*.1),dy:-Math.cos((p.lat+p.lon)*.1)});
test('same geographic location has the same direction after panning and expanding coverage',()=>{const a=lattice({north:2,south:-10,west:106,east:120},2).points.map(sample),b=lattice({north:4,south:-8,west:110,east:124},2).points.map(sample),f=field(a),g=field(b);for(let lat=-6.5;lat<1;lat+=.4)for(let lon=111;lon<120;lon+=.7){assert.ok(Math.abs(f(lat,lon).heading-g(lat,lon).heading)<1e-10);assert.ok(Math.abs(f(lat,lon).magnitude-g(lat,lon).magnitude)<1e-10);}});
test('directions crossing 360 interpolate through north, not south; distant areas without model samples stay unavailable',()=>{const ps=[{lat:0,lon:0},{lat:0,lon:1},{lat:1,lon:0},{lat:1,lon:1}].map((p,i)=>{const rad=(i%2?1:359)*Math.PI/180;return {...p,step:1,magnitude:1,dx:Math.sin(rad),dy:-Math.cos(rad)}});const s=field(ps)(.5,.5);assert.ok(s.heading<.001||s.heading>359.999);assert.equal(field(ps)(20,20),null);});

test('a missing coastal model node does not erase the surrounding ocean cell',()=>{const ps=[];for(let lat=-3;lat<=3;lat++)for(let lon=-3;lon<=3;lon++)if(!(lat===0&&lon===0))ps.push({lat,lon,step:1,magnitude:2,dx:1,dy:0});const f=field(ps);for(let lat=-.9;lat<=.9;lat+=.1)for(let lon=-.9;lon<=.9;lon+=.1){const v=f(lat,lon);assert.ok(v);assert.ok(Math.abs(v.magnitude-2)<1e-9);assert.ok(Math.abs(v.heading-90)<1e-9);}assert.equal(f(30,30),null);});

test('coastal interpolation stays fixed when viewport coverage changes',()=>{const make=b=>lattice(b,1).points.filter(p=>!(p.lat===0&&p.lon===0)).map(sample);const a=field(make({south:-3,north:1,west:-3,east:1})),b=field(make({south:-1,north:3,west:-1,east:3}));for(let lat=-.8;lat<.9;lat+=.2)for(let lon=-.8;lon<.9;lon+=.2)assert.ok(Math.abs(a(lat,lon).heading-b(lat,lon).heading)<1e-10);});
test('adaptive zoom samples remain earth anchored and finer levels include coarse locations',()=>{const source=fs.readFileSync('public/weather-overlay.js','utf8'),body=source.slice(source.indexOf('  function grid('),source.indexOf('  function apiConfig('));let zoom=5;c.map={getZoom:()=>zoom,getBounds:()=>({getNorth:()=>2,getSouth:()=>-10,getWest:()=>108,getEast:()=>124})};vm.runInContext(body,c);const coarse=c.grid().points;zoom=12;const fine=c.grid().points,keys=new Set(fine.map(p=>p.lat+','+p.lon));for(const p of coarse.filter(p=>p.lat>=-10&&p.lat<=2&&p.lon>=108&&p.lon<=124))assert.ok(keys.has(p.lat+','+p.lon));assert.ok(coarse.length<=480);assert.ok(fine.length<=480);zoom=3;assert.equal(JSON.stringify(c.grid().points),JSON.stringify(coarse));});

test('one nearby Open-Meteo cell can colour a water gap without crossing land',()=>{
 const a={x:3,y:4,magnitude:1.3},b={x:12,y:4,magnitude:2.1};
 const sample=c.PMLWeatherField.localMarineColor([a,b],8,(x,y,sx)=>(x<8)===(sx<8));
 assert.equal(sample(6,4),a);
 assert.equal(sample(9,4),b);
 assert.equal(sample(7,12),null);
 assert.equal(sample(19,4),b);
});
