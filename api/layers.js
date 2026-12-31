'use strict';
// The browser decodes source files first. Mock uses fixed-size PNG layers.
// Live uses an opaque canvas JPEG at the original aspect ratio.
const { inflateSync, deflateSync, crc32 } = require('node:zlib');
const { PreviewError } = require('./previews');
const width = 560, height = 820, stride = width * 4;
const signature = Buffer.from([137,80,78,71,13,10,26,10]);
const invalid = () => new PreviewError(422,'Use a valid, visible image. Check the preview and try again.');

function chunk(tag, data) {
  const out = Buffer.alloc(12+data.length);
  out.writeUInt32BE(data.length);
  out.write(tag,4,'ascii');
  data.copy(out,8);
  out.writeUInt32BE(crc32(out.subarray(4,-4)),out.length-4);
  return out;
}

function encode(pixels) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width,0);
  header.writeUInt32BE(height,4);
  header[8]=8;
  header[9]=6;
  const rows=Buffer.alloc((stride+1)*height);
  for (let y=0; y<height; y++) {
    pixels.copy(rows,y*(stride+1)+1,y*stride,(y+1)*stride);
  }
  return Buffer.concat([signature,chunk('IHDR',header),chunk('IDAT',deflateSync(rows,{level:3})),chunk('IEND',Buffer.alloc(0))]);
}

function paeth(a,b,c) {
  const p=a+b-c;
  const da=Math.abs(p-a),db=Math.abs(p-b),dc=Math.abs(p-c);
  return da<=db && da<=dc ? a : db<=dc ? b : c;
}

function decode(png) {
  if (!png.subarray(0,8).equals(signature)) throw invalid();
  let end=false, offset=8;
  const parts=[];
  for (let index=0; offset+12<=png.length && index<512; index++) {
    const n=png.readUInt32BE(offset);
    if (offset+n+12>png.length) throw invalid();
    const tag=png.toString('latin1',offset+4,offset+8);
    const data=png.subarray(offset+8,offset+8+n);
    if (crc32(png.subarray(offset+4,offset+8+n))!==png.readUInt32BE(offset+8+n)) throw invalid();
    offset+=12+n;
    if (!index) {
      if (tag!=='IHDR' || n!==13 || data.readUInt32BE(0)!==width || data.readUInt32BE(4)!==height ||
          !data.subarray(8).equals(Buffer.from([8,6,0,0,0]))) throw invalid();
    } else if (tag==='IDAT') parts.push(data);
    else if (tag==='IEND') { end=n===0; break; }
    else if (!(tag.charCodeAt(0)&32) || tag==='acTL') throw invalid();
  }
  if (!end || offset!==png.length || !parts.length) throw invalid();
  const expected=(stride+1)*height;
  let raw;
  try { raw=inflateSync(Buffer.concat(parts),{maxOutputLength:expected}); }
  catch { throw invalid(); }
  if (raw.length!==expected) throw invalid();
  const pixels=Buffer.alloc(stride*height);
  let src=0,dst=0,visible=false;
  for (let y=0;y<height;y++) {
    const filter=raw[src++];
    if (filter>4) throw invalid();
    for (let x=0;x<stride;x++,dst++) {
      const a=x<4?0:pixels[dst-4], b=y?pixels[dst-stride]:0, c=y && x>=4?pixels[dst-stride-4]:0;
      const predictor=filter===0?0:filter===1?a:filter===2?b:filter===3?(a+b)>>1:paeth(a,b,c);
      pixels[dst]=raw[src++]+predictor;
      if (x%4===3 && pixels[dst]) visible=true;
    }
  }
  if (!visible) throw invalid();
  return pixels;
}

// Source-over alpha composition. It never predicts pose, fit or drape.
function combine(model, coat) {
  const out=Buffer.alloc(model.length);
  for (let i=0;i<out.length;i+=4) {
    const top=coat[i+3], base=model[i+3]*(1-top/255), alpha=top+base;
    if (!alpha) continue;
    for (let c=0;c<3;c++) out[i+c]=Math.round((coat[i+c]*top+model[i+c]*base)/alpha);
    out[i+3]=Math.round(alpha);
  }
  return encode(out);
}

// Accept the browser encoder's single-scan baseline JPEG structure. Discard
// APP and comment segments, never accept trailing bytes or a second stream.
function cleanJpeg(data) {
  if (data.length<4 || data.readUInt16BE(0)!==0xffd8 || data.readUInt16BE(data.length-2)!==0xffd9) throw invalid();
  const parts=[data.subarray(0,2)];
  let frame=false,quant=false,huffman=false;
  for (let p=2,n=0; p+4<data.length && n<128; n++) {
    const tag=data[p+1], size=data.readUInt16BE(p+2), end=p+2+size;
    if (data[p]!==255 || size<2 || end>data.length-2) throw invalid();
    if (tag===0xc0) {
      if (frame || size!==17 || data[p+4]!==8 || data[p+9]!==3) throw invalid();
      const w=data.readUInt16BE(p+7), h=data.readUInt16BE(p+5);
      if (Math.min(w,h)<128 || Math.max(w,h)>1600) throw invalid();
      frame=true;
    } else if (tag===0xdb) quant=true;
    else if (tag===0xc4) huffman=true;
    else if (tag===0xda) {
      if (!frame || !quant || !huffman || size!==12 || data[p+4]!==3 || end>=data.length-2) throw invalid();
      for (let i=end;i<data.length-2;i++) {
        if (data[i]===255 && data[++i]!==0) throw invalid();
      }
      parts.push(data.subarray(p));
      return Buffer.concat(parts);
    } else if (tag===0xfe || (tag>=0xe0 && tag<=0xef)) {
      p=end;
      continue;
    } else throw invalid();
    parts.push(data.subarray(p,end));
    p=end;
  }
  throw invalid();
}

module.exports={encode,decode,combine,cleanJpeg};
