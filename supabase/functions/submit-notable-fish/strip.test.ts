import { assertEquals, assertThrows } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { stripPhoto, validPhotoPath, PhotoTypeError } from "./strip.ts";
const join=(...parts:Uint8Array[])=>{const a=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let i=0;for(const p of parts){a.set(p,i);i+=p.length;}return a;};
const enc=(s:string)=>new TextEncoder().encode(s);
Deno.test("JPEG strips Exif GPS and comments but preserves the image segment",()=>{
 const image=new Uint8Array([255,218,0,2,1,2,3,255,0,4,255,217]);
 const a=join(new Uint8Array([255,216,255,225,0,10]),enc("Exif GPS"),new Uint8Array([255,254,0,4,1,2]),image);
 assertEquals(stripPhoto(a).data,join(new Uint8Array([255,216]),image));
});
function pngChunk(t:string,d:Uint8Array) {
 const a=new Uint8Array(d.length+12),v=new DataView(a.buffer);v.setUint32(0,d.length);a.set(enc(t),4);a.set(d,8);
 let c=0xffffffff;for(const b of a.slice(4,-4)){c^=b;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0);}v.setUint32(a.length-4,(c^0xffffffff)>>>0);return a;
}
Deno.test("PNG strips Exif and text chunks and retains image bytes",()=>{
 const h=new Uint8Array([137,80,78,71,13,10,26,10]),ih=pngChunk("IHDR",new Uint8Array(13)),image=pngChunk("IDAT",new Uint8Array([1,2,3])),end=pngChunk("IEND",new Uint8Array());
 assertEquals(stripPhoto(join(h,ih,pngChunk("eXIf",enc("GPS")),pngChunk("tEXt",enc("private")),image,end)).data,join(h,ih,image,end));
});
function webpChunk(t:string,d:Uint8Array){const a=new Uint8Array(8+d.length+d.length%2);a.set(enc(t));new DataView(a.buffer).setUint32(4,d.length,true);a.set(d,8);return a;}
Deno.test("WebP strips Exif/XMP and clears flags without changing the image",()=>{
 const extended=webpChunk("VP8X",new Uint8Array([12,0,0,0,0,0,0,0,0,0])),image=webpChunk("VP8 ",new Uint8Array([1,2,3]));
 const a=join(enc("RIFF"),new Uint8Array(4),enc("WEBP"),extended,webpChunk("EXIF",enc("GPS")),webpChunk("XMP ",enc("private")),image);new DataView(a.buffer).setUint32(4,a.length-8,true);
 const out=stripPhoto(a).data; assertEquals(out[20],0);assertEquals(out.slice(-image.length),image);assertEquals(new DataView(out.buffer).getUint32(4,true),out.length-8);
 assertEquals(new TextDecoder().decode(out).includes("GPS"),false);
});
Deno.test("GIF and malformed files are refused",()=>{
 for(const a of [enc("GIF89a"),new Uint8Array([255,216,255,225,0,99]),enc("RIFFbad")]) assertThrows(()=>stripPhoto(a),PhotoTypeError);
});
Deno.test("only caller-owned non-traversing photo paths are accepted",()=>{
 assertEquals(validPhotoPath("uid/x.jpg","uid"),true);assertEquals(validPhotoPath("other-uid/x.jpg","uid"),false);assertEquals(validPhotoPath("uid/../x.jpg","uid"),false);
});

Deno.test("JPEG preserves APP0 and ICC while stripping metadata between scans",()=>{
 const app0=new Uint8Array([255,224,0,4,1,2]);
 const icc=join(new Uint8Array([255,226,0,16]),enc("ICC_PROFILE\0"),new Uint8Array([1,1]));
 const scan=new Uint8Array([255,218,0,2,7,8]);
 const exif=join(new Uint8Array([255,225,0,5]),enc("GPS"));
 const end=new Uint8Array([255,217]);
 assertEquals(stripPhoto(join(new Uint8Array([255,216]),app0,icc,scan,exif,end)).data,join(new Uint8Array([255,216]),app0,icc,scan,end));
});
