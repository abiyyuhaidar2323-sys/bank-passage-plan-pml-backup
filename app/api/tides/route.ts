const source = 'https://www.bmkg.go.id/cuaca/maritim/pelabuhan/XX003';
const months = 'Jan Feb Mar Apr Mei Jun Jul Agu Sep Okt Nov Des'.split(' ');
const cells = (html: string, tag: string) => [...html.matchAll(new RegExp('<'+tag+'\\b([^>]*)>([\\s\\S]*?)<\\/'+tag+'>','gi'))];
const plain = (html: string) => html.replace(/<[^>]*>/g,'').replace(/&nbsp;|&#160;/g,' ').replace(/&minus;|−/g,'-').trim();

export async function GET() {
 try {
  const response = await fetch(source,{signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('BMKG HTTP '+response.status);
  const html = await response.text();
  if(!/Muara Sungai Barito Banjarmasin/i.test(html)||!/Prakiraan per Jam\s*\(WIB\)/i.test(html))throw Error('Identitas atau zona waktu BMKG belum terverifikasi');
  for(const table of cells(html,'table')){
   const rows=cells(table[2],'tr');
   const label=rows.findIndex(row=>plain(row[2])==='Pasang Surut');
   if(label<2||!rows[label+1])continue;
   const dates=cells(rows[0][2],'th').flatMap(cell=>{
    const match=plain(cell[2]).match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/);
    const count=Number(cell[1].match(/colspan=["']?(\d+)/i)?.[1]||1);
    const month=match?months.indexOf(match[2])+1:0;
    if(!match||!month||count>100)throw Error('Tanggal BMKG tidak valid');
    return Array<string>(count).fill(match[3]+'-'+String(month).padStart(2,'0')+'-'+match[1].padStart(2,'0'));
   });
   const times=cells(rows[1][2],'th'),heights=cells(rows[label+1][2],'td');
   if(dates.length!==times.length||times.length!==heights.length)throw Error('Kolom BMKG tidak sejajar');
   const samples=times.flatMap((cell,i)=>{
    const clock=plain(cell[2]).match(/^([01]\d|2[0-3])[.:]([0-5]\d)$/);
    const height=plain(heights[i][2]).match(/^([+-]?\d+(?:[.,]\d+)?)\s*m$/i);
    if(!clock||!height)return [];
    return [{time:dates[i]+'T'+clock[1]+':'+clock[2]+':00+07:00',height:Number(height[1].replace(',','.'))}];
   });
   if(samples.length<3||samples.some((p,i)=>i>0&&Date.parse(p.time)<=Date.parse(samples[i-1].time)))throw Error('Seri BMKG tidak lengkap');
   return Response.json({samples,source},{headers:{'Cache-Control':'public, max-age=300'}});
  }
  throw Error('Tabel pasut BMKG tidak ditemukan');
 }catch(error){
  console.warn('Pasut XX003',String(error));
  return Response.json({message:'Prakiraan BMKG Muara Barito belum dapat dimuat.'},{status:502,headers:{'Cache-Control':'no-store'}});
 }
}
