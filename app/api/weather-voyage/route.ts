export async function GET(){
  return Response.json({message:'Muat ulang halaman untuk memakai PML Weather terbaru.'},{status:410,headers:{'Cache-Control':'no-store'}});
}
