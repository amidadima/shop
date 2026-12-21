const cache=new Map(),urlCache=new Map(),imageBase=new URL('../images/',import.meta.url);
function processImage(image,id){
 const w=image.naturalWidth,h=image.naturalHeight,source=document.createElement('canvas');source.width=w;source.height=h;const sx=source.getContext('2d',{willReadFrequently:true});sx.drawImage(image,0,0);const rgba=sx.getImageData(0,0,w,h),data=rgba.data,total=w*h,candidate=new Uint8Array(total),background=new Uint8Array(total);
 for(let i=0;i<total;i++){const k=i*4,r=data[k],g=data[k+1],b=data[k+2],min=Math.min(r,g,b),max=Math.max(r,g,b);candidate[i]=min>202&&max-min<34?1:0}
 const stack=new Int32Array(total);let head=0,tail=0;const seed=i=>{if(candidate[i]&&!background[i]){background[i]=1;stack[tail++]=i}};
 for(let x=0;x<w;x++){seed(x);seed((h-1)*w+x)}for(let y=0;y<h;y++){seed(y*w);seed(y*w+w-1)}
 while(head<tail){const i=stack[head++],x=i%w,y=(i/w)|0;if(x)seed(i-1);if(x<w-1)seed(i+1);if(y)seed(i-w);if(y<h-1)seed(i+w)}
 if(id===7){const edge=Math.min(h,215);for(let i=0;i<edge*w;i++)if(candidate[i])background[i]=1}
 const threshold=id===7?1200:5000;
 for(let start=0;start<total;start++){
  if(!candidate[start]||background[start])continue;head=0;tail=0;stack[tail++]=start;background[start]=2;
  while(head<tail){const i=stack[head++],x=i%w,y=(i/w)|0;const visit=n=>{if(candidate[n]&&!background[n]){background[n]=2;stack[tail++]=n}};if(x)visit(i-1);if(x<w-1)visit(i+1);if(y)visit(i-w);if(y<h-1)visit(i+w)}
  const remove=tail>threshold?1:0;for(let j=0;j<tail;j++)background[stack[j]]=remove;
 }
 let minX=w,minY=h,maxX=0,maxY=0;for(let i=0;i<total;i++){const k=i*4;if(background[i])data[k+3]=0;else{data[k+3]=255;const x=i%w,y=(i/w)|0;minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y)}}
 const mask=document.createElement('canvas');mask.width=w;mask.height=h;const mx=mask.getContext('2d');mx.putImageData(rgba,0,0);mx.globalCompositeOperation='source-in';mx.fillStyle='#fff';mx.fillRect(0,0,w,h);
 const soft=document.createElement('canvas');soft.width=w;soft.height=h;const cx=soft.getContext('2d');cx.filter='blur(.65px)';cx.drawImage(mask,0,0);cx.filter='none';cx.globalCompositeOperation='source-in';cx.drawImage(source,0,0);
 const pad=10,x=Math.max(0,minX-pad),y=Math.max(0,minY-pad),right=Math.min(w,maxX+pad+1),bottom=Math.min(h,maxY+pad+1),out=document.createElement('canvas');out.width=Math.max(1,right-x);out.height=Math.max(1,bottom-y);out.getContext('2d').drawImage(soft,x,y,out.width,out.height,0,0,out.width,out.height);return out;
}
export function cutoutImage(id){if(!cache.has(id))cache.set(id,new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>{try{resolve(processImage(image,Number(id)))}catch(e){reject(e)}};image.onerror=reject;image.src=new URL(`${id}.jpg`,imageBase).href}));return cache.get(id)}
export async function cutoutURL(id){if(!urlCache.has(id))urlCache.set(id,cutoutImage(id).then(canvas=>canvas.toDataURL('image/png')));return urlCache.get(id)}