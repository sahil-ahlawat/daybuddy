from pathlib import Path
import cairosvg
from PIL import Image, ImageDraw, ImageFont
import io, math, sys
ROOT=Path(__file__).resolve().parents[1]; A=ROOT/'assets'/'brand'; S=ROOT/'store'; A.mkdir(parents=True,exist_ok=True)
# All original artwork is built from editable vector paths. No outside artwork or font files distributed.
def svg(w,h,body): return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">{body}</svg>'
def render(s,p,w=None,h=None):
    b=cairosvg.svg2png(bytestring=s.encode(),output_width=w,output_height=h); im=Image.open(io.BytesIO(b)); im.save(p); return im
D='''<defs><linearGradient id="gold" x1="0" y1="0" x2="0.85" y2="1"><stop stop-color="#FFF0B4"/><stop offset=".45" stop-color="#E5BC64"/><stop offset="1" stop-color="#A77427"/></linearGradient><radialGradient id="bg" cx=".5" cy=".32" r=".85"><stop stop-color="#302A1B"/><stop offset="1" stop-color="#10100E"/></radialGradient><linearGradient id="leaf" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#E9C575"/><stop offset="1" stop-color="#946722"/></linearGradient></defs>'''
# Logo: sun, three lotus petals and a negative-space check motif.
M='''<circle cx="512" cy="263" r="45" fill="url(#gold)"/><path d="M512 335 C430 393 414 485 512 563 C610 485 594 393 512 335Z" fill="url(#gold)"/><path d="M480 590 C370 590 284 518 263 385 C382 392 459 469 480 590Z" fill="url(#leaf)"/><path d="M544 590 C654 590 740 518 761 385 C642 392 565 469 544 590Z" fill="url(#leaf)"/><path d="M301 571 C390 627 461 642 512 617 C563 642 634 627 723 571 C687 680 590 722 512 704 C434 722 337 680 301 571Z" fill="url(#gold)"/><path d="M446 480 l47 47 86 -91" fill="none" stroke="#292317" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>'''
logo=svg(1024,1024,D+M); icon=svg(1024,1024,D+'<rect width="1024" height="1024" fill="url(#bg)"/><circle cx="512" cy="512" r="372" fill="none" stroke="#8A6A36" stroke-opacity=".55" stroke-width="2"/><circle cx="512" cy="512" r="391" fill="none" stroke="#B58A45" stroke-opacity=".15" stroke-width="2"/>'+M)
for name,s in [('logo',logo),('icon',icon)]:
 (A/f'{name}.svg').write_text(s); render(s,A/f'{name}.png')
Image.open(A/'icon.png').convert('RGB').save(A/'icon.png'); Image.open(A/'icon.png').resize((512,512),Image.Resampling.LANCZOS).save(S/'google-play'/'app-icon-512.png')
Image.open(A/'icon.png').save(S/'apple'/'app-icon-1024.png')
# Adaptive foreground logo occupies ~49% of the canvas, safe for common Android masks.
fg=svg(1024,1024,D+'<g transform="translate(102.4 102.4) scale(.8)">'+M+'</g>'); render(fg,A/'adaptive-foreground.png'); (A/'adaptive-foreground.svg').write_text(fg)
render(svg(1024,1024,'<rect width="1024" height="1024" fill="#14130F"/>'),A/'adaptive-background.png')
mono=svg(1024,1024,'<g transform="translate(102.4 102.4) scale(.8)">'+M.replace('url(#gold)','#FFFFFF').replace('url(#leaf)','#FFFFFF').replace('stroke="#292317"','stroke="#FFFFFF"')+'</g>'); render(mono,A/'adaptive-monochrome.png')
# Centered splash symbol, transparent, tightly cropped around artwork; native splash background set in config.
for mode in ['dark','light']:
 s=svg(1024,1024,D+M) if mode=='dark' else svg(1024,1024,D+M.replace('url(#gold)','#91651F').replace('url(#leaf)','#B18436').replace('stroke="#292317"','stroke="#FFF9EF"'))
 im=render(s,A/f'splash-{mode}.png'); im=im.crop(im.getbbox()); pad=Image.new('RGBA',(640,640)); im.thumbnail((540,540),Image.Resampling.LANCZOS); pad.alpha_composite(im,((640-im.width)//2,(640-im.height)//2)); pad.save(A/f'splash-{mode}.png')
# Notification small icon: white silhouette with transparent background; no gradients.
noti=svg(96,96,'<g transform="translate(-3 -2) scale(.1)">'+M.replace('url(#gold)','#FFFFFF').replace('url(#leaf)','#FFFFFF').replace('stroke="#292317"','stroke="#FFFFFF"')+'</g>'); render(noti,A/'notification-icon.png')
# Subtle right-aligned lotus artwork for quote cards, no text.
for mode,c in [('dark','#D9AD57'),('light','#9B732B')]:
 p=''.join(f'<path d="M 600 395 C {x} 330 {x} 160 600 80 C {1200-x} 160 {1200-x} 330 600 395Z" transform="rotate({ang} 600 395)" fill="{c}" fill-opacity=".075" stroke="{c}" stroke-opacity=".23" stroke-width="2"/>' for x,ang in [(440,-64),(450,-39),(460,-18),(465,0),(460,18),(450,39),(440,64)])
 q=svg(800,500,p+f'<path d="M 260 480 Q 490 352 700 480" fill="none" stroke="{c}" stroke-opacity=".2" stroke-width="2"/>'); (A/f'quote-lotus-{mode}.svg').write_text(q); render(q,A/f'quote-lotus-{mode}.png')
# Store feature graphic and optional marketing screenshot frames (draft only until real captures).
F='/usr/share/fonts/truetype/lato/';
def font(n,b=False): return ImageFont.truetype(F+('Lato-Bold.ttf' if b else 'Lato-Regular.ttf'),n)
def bg(w,h):
 im=Image.new('RGB',(w,h)); d=ImageDraw.Draw(im)
 for y in range(h):
  t=y/max(1,h-1); d.line((0,y,w,y),fill=tuple(round(a+(b-a)*t) for a,b in zip((36,31,19),(15,15,13))))
 return im
im=bg(1024,500); d=ImageDraw.Draw(im); mark=Image.open(A/'logo.png').crop(Image.open(A/'logo.png').getbbox()); mark.thumbnail((230,230)); im.paste(mark,(110,130),mark); d.text((390,139),'DailyBuddy',font=font(67,True),fill='#F6E9CA'); d.text((394,231),'A little plan. A better day.',font=font(30),fill='#E5BC64'); d.text((394,289),'Plan  •  Focus  •  Grow',font=font(23),fill='#C2BAA9'); im.save(S/'google-play'/'feature-graphic-1024x500.png')
def frame(src, out, title, subtitle, w,h):
 im=bg(w,h); d=ImageDraw.Draw(im); d.text((w//2,int(h*.044)),'DAILYBUDDY',font=font(int(w*.027),True),anchor='mt',fill='#E5BC64'); d.text((w//2,int(h*.085)),title,font=font(int(w*.058),True),anchor='mt',fill='#F7F2E6'); d.text((w//2,int(h*.137)),subtitle,font=font(int(w*.032)),anchor='mt',fill='#C7C1B4'); shot=Image.open(src).convert('RGB'); shot.thumbnail((int(w*.86),int(h*.77)),Image.Resampling.LANCZOS); x=(w-shot.width)//2;y=int(h*.193); d.rounded_rectangle((x-7,y-7,x+shot.width+7,y+shot.height+7),radius=int(w*.04),fill='#A78342'); im.paste(shot,(x,y)); im.save(out)
# Run with real screenshot paths later, not concept images. See instructions in store/README.md.
if len(sys.argv)>1:
 srcdir=Path(sys.argv[1]); outdir=Path(sys.argv[2]); outdir.mkdir(parents=True,exist_ok=True)
 specs=[('home','Make today count','A clean space for your daily plan.'),('task','Plan in seconds','Add tasks and choose when to repeat.'),('completed','See your progress','Check off what you have finished.'),('settings','Start your day right','Set your own morning reminder.'),('light','Your day, your style','Light, dark or follow your device.')]
 for key,t,sub in specs:
  src=srcdir/(key+'.png')
  if src.exists():
   for platform,w,h in [('ios',1320,2868),('android',1080,1920)]: frame(src,outdir/f'{platform}-{key}.png',t,sub,w,h)
