// Rebuild platform icon containers from the supplied vector silhouette.
import fs from 'node:fs/promises';
import {createCanvas,loadImage} from '@napi-rs/canvas';
const asset=new URL('../assets/',import.meta.url);
const logo=await loadImage(await fs.readFile(new URL('brand/logo.svg',asset)));
const canvas=createCanvas(1024,1024),ctx=canvas.getContext('2d');
ctx.shadowColor='#20371c25';ctx.shadowBlur=24;ctx.shadowOffsetY=12;
ctx.fillStyle='#f1f6ec';ctx.beginPath();ctx.roundRect(64,64,896,896,200);ctx.fill();
ctx.shadowColor='transparent';ctx.drawImage(logo,136,136,752,752);
await fs.writeFile(new URL('icon.png',asset),canvas.toBuffer('image/png'));
const raster=size=>{const c=createCanvas(size,size);const g=c.getContext('2d');g.drawImage(canvas,0,0,size,size);return {png:c.toBuffer('image/png'),rgba:g.getImageData(0,0,size,size).data};};
const dib=(size,rgba)=>{const xor=size*size*4,stride=Math.ceil(size/32)*4,buf=Buffer.alloc(40+xor+stride*size);buf.writeUInt32LE(40,0);buf.writeInt32LE(size,4);buf.writeInt32LE(size*2,8);buf.writeUInt16LE(1,12);buf.writeUInt16LE(32,14);buf.writeUInt32LE(xor,20);for(let y=0;y<size;y++){const src=size-1-y;for(let x=0;x<size;x++){const s=(src*size+x)*4,d=40+(y*size+x)*4;buf[d]=rgba[s+2];buf[d+1]=rgba[s+1];buf[d+2]=rgba[s];buf[d+3]=rgba[s+3];}}return buf;};
const png=size=>raster(size).png;
const sizes=[16,24,32,48,64,128,256];
const images=sizes.map(size=>{const image=raster(size);return {size,png:image.png,dib:dib(size,image.rgba)};});
const header=Buffer.alloc(6+16*sizes.length);
header.writeUInt16LE(1,2);header.writeUInt16LE(sizes.length,4);
let offset=header.length;
for(const [i,image] of images.entries()){
 const at=6+i*16;header[at]=image.size===256?0:image.size;header[at+1]=image.size===256?0:image.size;
 header.writeUInt16LE(1,at+4);header.writeUInt16LE(32,at+6);header.writeUInt32LE(image.dib.length,at+8);header.writeUInt32LE(offset,at+12);offset+=image.dib.length;
}
await fs.writeFile(new URL('icon.ico',asset),Buffer.concat([header,...images.map(image=>image.dib)]));
const chunks=[['icp4',16],['icp5',32],['icp6',64],['ic07',128],['ic08',256],['ic09',512],['ic10',1024]].map(([kind,size])=>{
 const image=png(size),head=Buffer.alloc(8);head.write(kind);head.writeUInt32BE(image.length+8,4);return Buffer.concat([head,image]);
});
const icns=Buffer.alloc(8);icns.write('icns');icns.writeUInt32BE(8+chunks.reduce((sum,b)=>sum+b.length,0),4);
await fs.writeFile(new URL('icon.icns',asset),Buffer.concat([icns,...chunks]));
console.log('Generated PNG, Windows ICO and macOS ICNS from assets/brand/logo.svg');
