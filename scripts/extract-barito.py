"""Read MBTiles once, publish original JPEGs as versioned XYZ static assets.
Usage: python scripts/extract-barito.py /absolute/source.mbtiles
Never runs in a browser or a request handler.
"""
import hashlib,json,sqlite3,sys
from pathlib import Path
source=Path(sys.argv[1]);root=Path(__file__).resolve().parents[1]/'public'/'barito-v1'
c=sqlite3.connect('file:'+str(source.resolve())+'?mode=ro',uri=True)
assert c.execute('pragma quick_check').fetchone()[0]=='ok'
meta=dict(c.execute('select name,value from metadata'))
assert meta['format']=='jpg' and meta.get('scheme','tms')=='tms'
root.mkdir(parents=True,exist_ok=True)
keys={};count=0;size=0;digest=hashlib.sha256()
for z,x,tms_y,data in c.execute('select zoom_level,tile_column,tile_row,tile_data from tiles order by zoom_level,tile_column,tile_row'):
 assert 10<=z<=18 and 0<=x<2**z and 0<=tms_y<2**z and data[:3]==b'\xff\xd8\xff'
 y=2**z-1-tms_y
 target=root/str(z)/str(x)/(str(y)+'.jpg');target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(data)
 keys.setdefault(str(z),[]).append(str(x)+'/'+str(y));count+=1;size+=len(data)
 digest.update(f'{z}/{x}/{y}\n'.encode());digest.update(data)
manifest={'version':'barito-v1','format':'jpg','scheme':'xyz','sourceScheme':'tms','bounds':list(map(float,meta['bounds'].split(','))),'minzoom':10,'maxzoom':18,'tileCount':count,'tileBytes':size,'tileDigest':digest.hexdigest(),'sourceSha256':hashlib.file_digest(open(source,'rb'),'sha256').hexdigest(),'imageDate':None,'sourceAttribution':None,'tiles':keys}
(root/'manifest.json').write_text(json.dumps(manifest,separators=(',',':')))
print(json.dumps({k:v for k,v in manifest.items() if k!='tiles'}))
