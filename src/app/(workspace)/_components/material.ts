// The original PageLM material renderer: ordered texture over moving edge blooms.
const bayer = [0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
const colors: Record<string, number[]> = {blue:[87,131,255],silver:[185,187,199],amber:[235,157,72],violet:[158,113,240]};
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export function paintMaterial(canvas: HTMLCanvasElement, kind: string, time: number, strength: number, color: string, preview = false, lite = false) {
 const w=canvas.width,h=canvas.height,context=canvas.getContext('2d');if(!context||!w||!h)return;
 const ctx=context;
 ctx.fillStyle='#000';ctx.fillRect(0,0,w,h);
 if(strength<=0)return;
 const col=colors[color]||colors.blue;
 const t=time*.001, drift=.043*Math.sin(t*.22),shift=.052*Math.cos(t*.18);
 const x1=.98+drift,y1=.10+shift,x2=.90-drift*.65,y2=.98-shift*.7;
 const pxScale=preview?.92:1,pxOffset=preview?.13:0;
 // A low-light bloom at the edges, never a filled nav panel or page-wide wash.
 function bloom(x: number,y: number,rx: number,ry: number,amount: number){
  ctx.save();ctx.translate((x-pxOffset)/pxScale*w,y*h);ctx.scale(rx*w/pxScale,ry*h);
  const g=ctx.createRadialGradient(0,0,0,0,0,1);
  const tint=col,k=amount*strength;
  g.addColorStop(0,`rgba(${tint.join(',')},${k})`);
  g.addColorStop(.38,`rgba(${tint.join(',')},${k*.61})`);
  g.addColorStop(.74,`rgba(${tint.join(',')},${k*.15})`);
  g.addColorStop(1,`rgba(${tint.join(',')},0)`);
  ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
 }
 bloom(x1,y1,.48,.61,.13);
 bloom(x2,y2,.34,.43,.065);
 const step=preview?2:(lite?8:4), buckets=Array.from({length:13},(): number[]=>[]);
 for(let y=0,yi=0;y<h;y+=step,yi++){
  const ny=y/h, dy=(ny-y1)/.34,dy2=(ny-y2)/.28;
  const vertical=dy*dy,vertical2=dy2*dy2;
  for(let x=0,xi=0;x<w;x+=step,xi++){
   const px=x/w*pxScale+pxOffset;
   const dx=(px-x1)/.34,dx2=(px-x2)/.20;
   const d1=Math.exp(-(dx*dx+vertical)),d2=Math.exp(-(dx2*dx2+vertical2));
   // Slightly curved spreading illumination with multiple dimensions, not a
   // flat circular blob. The central reading column stays pitch black.
   const curve=ny-(.13+.58*(1-px)*(1-px)+shift*.65);
   const ridge=Math.exp(-curve*curve/.025);
   const density=clamp(d1*(.68+.24*ridge)+d2*.36);
   const threshold=(bayer[(yi%4)*4+(xi%4)]+.5)/16;
   let value=0;
   if(kind==='dither'){
    if(threshold<density*.72)value=density*(.31+.08*ridge);
   }else if(kind==='glass'){
    const stripe=Math.pow(.5+.5*Math.cos((px+ny*.37+drift)*96),7);
    value=(ridge*(.07+.38*stripe)*d1+d2*.065);
   }else if(kind==='grain'){
    const hash=((xi*73+yi*137+xi*yi*13)%101)/101;
    value=density*(.035+.19*hash);
   }else{
    const stripe=Math.pow(.5+.5*Math.cos((px+ny*.33+drift)*82),7);
    value=density*(.045+ridge*stripe*.24);
    if(threshold<density*.55)value+=density*.075;
   }
   const bucket=Math.min(12,Math.round(value*strength*30));if(bucket>0)buckets[bucket].push(x,y);
  }
 }
 for(let i=1;i<13;i++)if(buckets[i].length){
  // Color is added in the texture pass rather than overwriting the bloom.
  ctx.fillStyle=`rgba(${col.join(',')},${i/30})`;
  ctx.beginPath();
  const side=kind==='dither'?step*.62:kind==='grain'?step*.76:step;
  const inset=(step-side)*.5;
  for(let k=0;k<buckets[i].length;k+=2)ctx.rect(buckets[i][k]+inset,buckets[i][k+1]+inset,side,side);
  ctx.fill();
 }
}
