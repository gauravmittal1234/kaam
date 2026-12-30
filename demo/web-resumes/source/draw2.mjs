// draw.mjs <out> <aspect> <prompt>: one picture from Gemini; the key only goes in the header to Google
import {readFileSync,writeFileSync} from 'node:fs';
const key=/^GEMINI_API_KEY=["']?([^"'\n]+)/m.exec(readFileSync('/Users/macbook/code/Project_Hiring/.env','utf8'))[1];
const base='https://generativelanguage.googleapis.com/v1beta/';const h={'x-goog-api-key':key,'content-type':'application/json'};
if(process.argv[2]==='models'){const r=await(await fetch(base+'models?pageSize=200',{headers:h})).json();console.log(r.models.map(m=>m.name).filter(n=>/image|imagen/.test(n)).join('\n'));process.exit()}
const [out,aspectRatio,prompt]=process.argv.slice(2);const model=process.env.MODEL;
const r=await fetch(`${base}models/${model}:generateContent`,{method:'POST',headers:h,body:JSON.stringify({contents:[{parts:[{text:prompt},...(process.env.REF?[{inlineData:{mimeType:'image/png',data:readFileSync(process.env.REF).toString('base64')}}]:[])]}],generationConfig:{responseModalities:['IMAGE'],imageConfig:{aspectRatio,...(process.env.SIZE?{imageSize:process.env.SIZE}:{})}}})});
const j=await r.json();const p=j.candidates?.[0]?.content?.parts?.find(p=>p.inlineData);if(!p){console.log(out,r.status,JSON.stringify(j).slice(0,300));process.exit(1)}
writeFileSync(out,Buffer.from(p.inlineData.data,'base64'));console.log(out,j.usageMetadata?.candidatesTokenCount);
