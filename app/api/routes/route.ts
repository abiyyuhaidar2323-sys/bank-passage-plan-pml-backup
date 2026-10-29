// Public read-only feed; all writes still require the private Google confirmation.
const feed='https://script.google.com/macros/s/AKfycbz5cCI4WHeCst0-8td0QiH3EigdO_dR0yzgJMqcazW247s45Q8UVO0G6QyWRAu4ewYY/exec';
export async function GET(){
 try{
  const response=await fetch(feed,{signal:AbortSignal.timeout(25000),redirect:'follow'});
  if(!response.ok)throw Error('FEED_HTTP');
  const text=await response.text();if(text.length>4000000)throw Error('FEED_SIZE');
  const match=text.match(/^\s*PML_receivePublicRoutes\(([\s\S]*)\);?\s*$/);if(!match)throw Error('FEED_FORMAT');
  const data=JSON.parse(match[1]);if(data.ok!==true||data.spreadsheetId!=='1eQPn2Daknkxauw-XNrh6ovVEHYLg53ksOfWDwFusrDQ'||!Array.isArray(data.routes))throw Error('FEED_REJECTED');
  return Response.json(data,{headers:{'Cache-Control':'no-store'}});
 }catch{return Response.json({ok:false,message:'Daftar aktif dari Google belum dapat dibaca. Salinan terakhir tetap tersedia; penghapusan belum dianggap berhasil.'},{status:502,headers:{'Cache-Control':'no-store'}});}
}
