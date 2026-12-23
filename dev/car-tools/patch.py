import sys
from PIL import Image
im=Image.open(sys.argv[1]).convert('RGB')
for spec in sys.argv[2:]:
    name,x0,y0,x1,y1=spec.split(',')
    c=im.crop((int(x0),int(y0),int(x1),int(y1)))
    px=list(c.getdata()); n=len(px)
    print(name, '%d/%d/%d'%tuple(round(sum(p[i] for p in px)/n) for i in range(3)))
