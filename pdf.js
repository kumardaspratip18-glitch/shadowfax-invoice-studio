'use strict';
(() => {
 const W=794,H=1123,M=53,R=W-M,TEAL='#008a71',DEEP='#006953',INK='#231f20',MUTED='#51625b',LIGHT='#eaf4ef',LINE='#dbe7e1';
 function jpegPDF(images,note){
  const enc=new TextEncoder(), parts=[], offsets=[0];let cursor=0;
  function add(x){const b=typeof x==='string'?enc.encode(x):x;parts.push(b);cursor+=b.byteLength;}
  function obj(n,body){offsets[n]=cursor;add(n+' 0 obj\n');for(const x of body)add(x);add('\nendobj\n');}
  add('%PDF-1.4\n');add(new Uint8Array([37,226,227,207,211,10]));
  obj(1,['<< /Type /Catalog /Pages 2 0 R >>']);
  obj(2,['<< /Type /Pages /Count '+images.length+' /Kids ['+images.map((_,i)=>(4+i*3)+' 0 R').join(' ')+'] >>']);
  obj(3,['<< /Title ('+note+') /Creator (Shadowfax Invoice Studio) >>']);
  images.forEach(({bytes,width,height},i)=>{
   let n=4+i*3;obj(n,['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /P '+(n+1)+' 0 R >> >> /Contents '+(n+2)+' 0 R >>']);
   obj(n+1,['<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bytes.length+' >>\nstream\n',bytes,'\nendstream']);
   const draw='q\n595.28 0 0 841.89 0 0 cm\n/P Do\nQ\n';obj(n+2,['<< /Length '+draw.length+' >>\nstream\n'+draw+'endstream']);
  });
  const start=cursor;add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(x=>String(x).padStart(10,'0')+' 00000 n \n').join(''));
  add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R /Info 3 0 R >>\nstartxref\n'+start+'\n%%EOF\n');
  return new Blob(parts,{type:'application/pdf'});
 }
 const toJpeg=canvas=>new Promise((resolve,reject)=>canvas.toBlob(async blob=>{
  if(!blob)return reject(Error('Image encoding failed'));
  try{resolve({bytes:new Uint8Array(await blob.arrayBuffer()),width:canvas.width,height:canvas.height});}catch(e){reject(e);}
 },'image/jpeg',.94));
 async function getLogo(data){if(!data)return null;const img=new Image();img.src=data;try{await img.decode();return img;}catch{return null;}}
 window.makeInvoicePDF=async function(data,{currency,displayDate,rowsFor,cents,total,logoData}){
  const logo=await getLogo(logoData);if(document.fonts?.ready)await Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,1000))]);
  const images=[];let canvas,ctx,y,pageNo=0;
  function font(size,weight=500){ctx.font=weight+' '+size+'px Montserrat, Arial, sans-serif';}
  function text(content,x,yy,{size=15,weight=500,color=INK,align='left'}={}){font(size,weight);ctx.fillStyle=color;ctx.textAlign=align;ctx.fillText(String(content),x,yy);}
  function box(x,yy,w,h,fill){ctx.fillStyle=fill;ctx.fillRect(x,yy,w,h);}
  function line(yy){box(M,yy,R-M,1,LINE);}
  function wraps(value,width,size=15,weight=500){
   font(size,weight);const result=[];
   for(const para of String(value??'').split(/\r?\n/u)){
    let row='';for(const word of para.split(/ +/u)){
     if(!word)continue;const next=row?row+' '+word:word;
     if(ctx.measureText(next).width<=width){row=next;continue;}
     if(row){result.push(row);row='';}
     for(const ch of word){if(ctx.measureText(row+ch).width>width&&row){result.push(row);row='';}row+=ch;}
    }
    result.push(row);
   }return result;
  }
  function base(){
   canvas=document.createElement('canvas');canvas.width=W*2;canvas.height=H*2;
   ctx=canvas.getContext('2d',{alpha:false});ctx.scale(2,2);box(0,0,W,H,'#fff');box(0,0,W,9,TEAL);box(0,9,94,4,'#d5d226');pageNo++;
   if(logo){const scale=Math.min(174/logo.naturalWidth,64/logo.naturalHeight);ctx.drawImage(logo,M,51,logo.naturalWidth*scale,logo.naturalHeight*scale);}
   text('INVOICE',R,68,{size:29,weight:800,align:'right'});
   text(data.number,R,96,{size:16,weight:750,color:DEEP,align:'right'});
   text(displayDate(data.date),R,120,{size:14,color:MUTED,align:'right'});
   line(139);y=167;
  }
  async function finish(){line(1051);text('INVOICE  /  '+data.number,M,1077,{size:11,weight:700,color:MUTED});text('PAGE '+pageNo,R,1077,{size:11,color:MUTED,align:'right'});images.push(await toJpeg(canvas));}
  async function next(){await finish();base();}
  const bottom=1030,rowLeading=21;
  function partyLines(p){
   const nameStyle={size:16,weight:750},detailStyle={size:14,weight:500,color:MUTED};
   const lines=wraps(p.name,316,nameStyle.size,nameStyle.weight).map(value=>({value,style:nameStyle,leading:21}));
   for(const str of [p.address,p.email,p.phone,p.tax?'GSTIN: '+p.tax:''])if(str)
    for(const value of wraps(str,316,detailStyle.size,detailStyle.weight))lines.push({value,style:detailStyle,leading:19});
   return lines;
  }
  base();
  const parties=[
   {heading:'BILLED FROM',x:M,lines:partyLines(data.sender),offset:0},
   {heading:'BILL TO',x:411,lines:partyLines(data.customer),offset:0}
  ];
  function paintParties(){
   const top=y;
   let end=top;
   for(const p of parties){
    if(p.offset===p.lines.length)continue;
    text(p.heading,p.x,top,{size:12,weight:800,color:DEEP});
    let yy=top+24;
    while(p.offset<p.lines.length&&yy<=bottom-19){
     const row=p.lines[p.offset++];
     text(row.value,p.x,yy,row.style);yy+=row.leading;
    }
    end=Math.max(end,yy);
   }
   y=end+13;
  }
  function tableHeader(){box(M,y,R-M,35,LIGHT);text('WORK DESCRIPTION',M+12,y+23,{size:12,weight:800,color:DEEP});[['QTY',477],['UNIT COST',608],['AMOUNT',R-10]].forEach(([s,x])=>text(s,x,y+23,{size:12,weight:800,color:DEEP,align:'right'}));y+=35;}
  paintParties();
  while(parties.some(p=>p.offset<p.lines.length)){await next();paintParties();}
  let hasTable=false;
  for(const i of rowsFor(data)){
   const desc=wraps(i.description,342,15,650);
   const rowHeight=count=>Math.max(45,count*rowLeading+19);
   // Keep short items together, but split any item taller than a full page.
   const height=rowHeight(desc.length);
   const spaceNeeded=height<=bottom-167-35?height:45;
   if(y+(hasTable?0:35)+spaceNeeded>bottom && (hasTable||y>167)){
    await next();hasTable=false;
   }
   if(!hasTable){tableHeader();hasTable=true;}
   for(let offset=0;offset<desc.length;){
    const fit=Math.floor((bottom-y-19)/rowLeading);
    const count=Math.min(fit,desc.length-offset);
    for(let j=0;j<count;j++)text(desc[offset+j],M+12,y+24+j*rowLeading,{size:15,weight:650});
    if(offset===0){
     text(i.qty,477,y+24,{size:14,align:'right'});
     text(currency(Math.round(Number(i.rate)*100)),608,y+24,{size:13,align:'right'});
     text(currency(cents(i)),R-10,y+24,{size:13,weight:750,align:'right'});
    }
    offset+=count;
    y+=rowHeight(count);line(y);
    if(offset<desc.length){await next();tableHeader();}
   }
  }
  if(y+62>1030)await next();
  y+=14;box(M,y,R-M,43,LIGHT);text('TOTAL DUE',M+12,y+27,{size:14,weight:800,color:DEEP});text(currency(total(data)),R-12,y+29,{size:20,weight:800,color:DEEP,align:'right'});y+=72;
  if(data.notes.trim()){
   if(y+42>1030)await next();text('NOTES',M,y,{size:12,weight:800,color:DEEP});y+=23;
   const notes=wraps(data.notes,R-M,14,500);
   for(const s of notes){if(y>1030){await next();text('NOTES (CONTINUED)',M,y,{size:12,weight:800,color:DEEP});y+=24;}text(s,M,y,{size:14,color:MUTED});y+=21;}
  }
  await finish();return jpegPDF(images,data.number);
 };
})();
