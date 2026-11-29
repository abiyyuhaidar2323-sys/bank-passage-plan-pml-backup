import { env } from 'cloudflare:workers';
export async function POST(req:Request){
 if(req.headers.get('origin')!==new URL(req.url).origin)return new Response(null,{status:403});
 if(!env.BUCKET)return Response.json({error:'R2 storage belum diaktifkan di akun Cloudflare.'},{status:503});
 const type=req.headers.get('content-type')||'',ext=({'image/jpeg':'jpg','image/png':'png','image/webp':'webp'} as Record<string,string>)[type];
 if(!ext||Number(req.headers.get('content-length'))>12582912)return new Response(null,{status:413});
 const bytes=await req.arrayBuffer();if(!bytes.byteLength||bytes.byteLength>12582912)return new Response(null,{status:413});
 const key=crypto.randomUUID()+'.'+ext;await env.BUCKET.put(key,bytes,{httpMetadata:{contentType:type}});return Response.json({key});
}
export async function GET(req:Request){
 if(!env.BUCKET)return new Response(null,{status:404});
 const key=new URL(req.url).searchParams.get('key')||'';if(!/^[a-f0-9-]+\.(jpg|png|webp)$/.test(key))return new Response(null,{status:400});
 const obj=await env.BUCKET.get(key);if(!obj)return new Response(null,{status:404});
 return new Response(obj.body,{headers:{'Content-Type':obj.httpMetadata?.contentType||'application/octet-stream','X-Content-Type-Options':'nosniff','Content-Disposition':'inline'}});
}
