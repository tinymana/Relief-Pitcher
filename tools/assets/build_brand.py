"""Web-sized copies of the approved art. The originals in art/original are never modified."""
from PIL import Image
S='../../art/original/'; D='../../public/assets/brand/'
Image.open(S+'relief-logo.png').resize((1200,400),Image.LANCZOS).save(D+'logo.webp',quality=88)
for a,b in(('title-screen','title'),('key-art-pitcher-47','pitcher'),('key-art-swing-47','swing'),('key-art-runner','runner')): Image.open(S+a+'.png').convert('RGB').save(D+b+'.webp',quality=82)
im=Image.open(S+'title-screen.png').convert('RGB'); c=im.crop((310,430,790,910)) # the baseball, for the app icon
for n in(192,512): c.resize((n,n),Image.LANCZOS).save(D+f'icon-{n}.png')
im.resize((1200,675),Image.LANCZOS).save(D+'share.jpg',quality=84)
