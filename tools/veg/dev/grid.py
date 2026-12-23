# usage: python3 -I grid.py out.png cols x0,y0,x1,y1 file...   crops each picture and lays them out in a grid
import sys
from PIL import Image
out, cols, box = sys.argv[1], int(sys.argv[2]), tuple(int(v) for v in sys.argv[3].split(','))
files = sys.argv[4:]
w, h = box[2] - box[0], box[3] - box[1]
rows = (len(files) + cols - 1) // cols
sheet = Image.new('RGB', (w * cols, h * rows))
for i, f in enumerate(files):
    sheet.paste(Image.open(f).convert('RGB').crop(box), ((i % cols) * w, (i // cols) * h))
sheet.save(out)
print(out, sheet.size)
