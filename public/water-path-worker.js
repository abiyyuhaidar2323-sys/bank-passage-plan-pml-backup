import {waterPath} from './water-path.js';
self.onmessage=async ({data:{from,to}})=>{
  try {
    const response=await fetch('land.json.gz');
    if(!response.ok) throw Error('Garis pantai belum tersedia.');
    const bytes=new Uint8Array(await response.arrayBuffer());
    const body=bytes[0]===31 && bytes[1]===139
      ? new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))) : new Response(bytes);
    self.postMessage({points:waterPath(await body.json(),from,to)});
  } catch(error) { self.postMessage({error:error.message}); }
};
