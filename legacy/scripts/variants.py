from PIL import Image,ImageDraw
import json
from pathlib import Path
cat=json.loads(Path('dist/data/catalog.json').read_text(encoding='utf8'))
ids=[1007,1011,1077,1026,1067,1018,1037,1010]
cards=[c for c in cat['cards'] if c['characterId'] in ids]
out=Image.new('RGB',(1000,((len(cards)+7)//8)*250),'white')
d=ImageDraw.Draw(out)
for i,c in enumerate(cards):
 im=Image.open(f'dist/assets/cards/{c["id"]}.png').convert('RGBA')
 # head area of full standing art
 box=im.getbbox();im=im.crop(box);im=im.crop((0,0,im.width,min(im.height,im.width*1.3)));im.thumbnail((120,210))
 x=(i%8)*125;y=(i//8)*250;out.paste(im,(x,y),im);d.text((x,y+215),str(c['id']),fill='black')
out.save('data/private/variants.jpg')
