import os
import sys
from PIL import Image
ref = Image.open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'reference', 'car-photo.png')).convert('RGB')
mine = Image.open(sys.argv[1]).convert('RGB')
w = mine.size[0]
ref = ref.resize((w, int(ref.size[1] * w / ref.size[0])), Image.LANCZOS)
out = Image.new('RGB', (w, ref.size[1] + mine.size[1]))
out.paste(ref, (0, 0)); out.paste(mine, (0, ref.size[1]))
out.save(sys.argv[2])
