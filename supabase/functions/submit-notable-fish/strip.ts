// 319: strip private metadata without decoding or changing compressed image data.
export class PhotoTypeError extends Error { constructor() { super("photo_type"); } }
export function validPhotoPath(path: unknown, uid: string): path is string {
  return typeof path === "string" && path.startsWith(`${uid}/`) && path.length > uid.length + 1 && path.length <= 200 && !path.includes("..");
}
const fail = (): never => { throw new PhotoTypeError(); };
const ascii = (a: Uint8Array) => String.fromCharCode(...a);
const join = (parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; };
function jpeg(a: Uint8Array): Uint8Array {
  const parts = [a.slice(0, 2)]; let p = 2, scanned = false;
  while (p < a.length) {
    const start = p;
    if (a[p++] !== 0xff) fail();
    while (a[p] === 0xff) p++;
    const marker = a[p++];
    if (marker === 0xd9) { if (!scanned || p !== a.length) fail(); parts.push(a.slice(start,p)); return join(parts); }
    if (marker === 0 || marker === 0xd8 || marker === undefined) fail();
    if (marker === 1 || (marker >= 0xd0 && marker <= 0xd7)) { parts.push(a.slice(start,p)); continue; }
    if (p + 2 > a.length) fail();
    const length = a[p] * 256 + a[p + 1];
    if (length < 2 || p + length > a.length) fail();
    const end = p + length;
    const icc = marker === 0xe2 && ascii(a.slice(p+2,p+14)) === "ICC_PROFILE\0";
    if (!((marker >= 0xe1 && marker <= 0xef) || marker === 0xfe) || icc) parts.push(a.slice(start,end));
    p = end;
    if (marker === 0xda) {
      scanned = true; const scanStart = p; let found = false;
      while (p < a.length) {
        if (a[p++] !== 0xff) continue;
        const markerStart = p - 1;
        while (a[p] === 0xff) p++;
        const m = a[p++];
        if (m === 0 || (m >= 0xd0 && m <= 0xd7)) continue;
        if (m === undefined) fail();
        parts.push(a.slice(scanStart,markerStart)); p = markerStart; found = true; break;
      }
      if (!found) fail();
    }
  }
  return fail();
}
const crc32 = (a: Uint8Array) => { let c = 0xffffffff; for (const b of a) { c ^= b; for (let k=0;k<8;k++) c=(c>>>1)^((c&1)?0xedb88320:0); } return (c^0xffffffff)>>>0; };
function png(a: Uint8Array): Uint8Array {
  const v = new DataView(a.buffer,a.byteOffset,a.byteLength), parts = [a.slice(0,8)]; let p=8, image=false, header=false;
  while (p+12<=a.length) {
    const n=v.getUint32(p), end=p+12+n; if (end>a.length) fail();
    const type=ascii(a.slice(p+4,p+8));
    if (!header && (type!=="IHDR" || n!==13)) fail(); header=true;
    if (crc32(a.slice(p+4,p+8+n))!==v.getUint32(p+8+n)) fail();
    if (type==="IDAT") image=true;
    if (!["eXIf","tEXt","iTXt","zTXt","tIME"].includes(type)) parts.push(a.slice(p,end));
    p=end;
    if (type==="IEND") { if(n!==0 || p!==a.length || !image) fail(); return join(parts); }
  }
  return fail();
}
function webp(a: Uint8Array): Uint8Array {
  const view = new DataView(a.buffer,a.byteOffset,a.byteLength); if(view.getUint32(4,true)+8!==a.length) fail();
  const parts: Uint8Array[]=[]; let p=12, image=false;
  while(p+8<=a.length) {
    const type=ascii(a.slice(p,p+4)), n=view.getUint32(p+4,true), end=p+8+n+(n%2); if(end>a.length) fail();
    if(type==="VP8 " || type==="VP8L" || type==="ANMF") image=true;
    if(type!=="EXIF" && type!=="XMP ") {
      const part=a.slice(p,end);
      if(type==="VP8X") { if(n!==10) fail(); part[8]&=~0x0c; }
      parts.push(part);
    }
    p=end;
  }
  if(p!==a.length || !image) fail();
  const out=join([a.slice(0,12),...parts]); new DataView(out.buffer).setUint32(4,out.length-8,true); return out;
}
export function stripPhoto(a: Uint8Array): { data: Uint8Array; contentType: string } {
  if(a.length>=4 && a[0]===255 && a[1]===216) return {data:jpeg(a),contentType:"image/jpeg"};
  if(a.length>=8 && ascii(a.slice(0,8))==="\x89PNG\r\n\x1a\n") return {data:png(a),contentType:"image/png"};
  if(a.length>=12 && ascii(a.slice(0,4))==="RIFF" && ascii(a.slice(8,12))==="WEBP") return {data:webp(a),contentType:"image/webp"};
  return fail();
}
