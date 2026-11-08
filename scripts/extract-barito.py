"""Pack unchanged JPEG payloads for HTTP Range reads; MBTiles is build-time only."""
import hashlib,json,sqlite3,sys,shutil
from pathlib import Path
source=Path(sys.argv[1]);root=Path(__file__).resolve().parents[1]/'public'/'barito-v2'
c=sqlite3.connect('file:'+str(source.resolve())+'?mode=ro',uri=True)
assert c.execute('pragma quick_check').fetchone()[0]=='ok'
meta=dict(c.execute('select name,value from metadata'));assert meta['format']=='jpg' and meta.get('scheme','tms')=='tms'
if root.exists():shutil.rmtree(root)
root.mkdir(parents=True)
keys={};entries={};count=0;size=0;digest=hashlib.sha256();pack=None;part=-1;offset=0
for z,x,tms_y,data in c.execute('select zoom_level,tile_column,tile_row,tile_data from tiles order by zoom_level,tile_column,tile_row'):
 assert 10<=z<=18 and 0<=x<2**z and 0<=tms_y<2**z and data[:3]==b'\xff\xd8\xff'
 if pack is None or offset+len(data)>8*1024*1024:
  if pack:pack.close()
  part+=1;offset=0;pack=open(root/f'pack-{part:02}.bin','wb')
 y=2**z-1-tms_y;key=f'{z}/{x}/{y}';pack.write(data);entries[key]=[part,offset,len(data)];offset+=len(data)
 keys.setdefault(str(z),[]).append(f'{x}/{y}');count+=1;size+=len(data);digest.update((key+'\n').encode());digest.update(data)
if pack:pack.close()
manifest={'version':'barito-v2','format':'jpg','scheme':'xyz','sourceScheme':'tms','bounds':list(map(float,meta['bounds'].split(','))),'minzoom':10,'maxzoom':18,'tileCount':count,'tileBytes':size,'tileDigest':digest.hexdigest(),'sourceSha256':hashlib.file_digest(open(source,'rb'),'sha256').hexdigest(),'imageDate':None,'sourceAttribution':None,'tiles':keys,'entries':entries,'packMaxBytes':8*1024*1024,'packs':part+1}
(root/'manifest.json').write_text(json.dumps(manifest,separators=(',',':')))
print(json.dumps({k:v for k,v in manifest.items() if k not in ['tiles','entries']}))
