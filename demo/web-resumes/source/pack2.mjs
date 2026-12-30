import {createRequire} from 'node:module';import {readFileSync,writeFileSync} from 'node:fs';
const q=createRequire('/Users/macbook/code/Project_Hiring/app/');const sharp=q('sharp');const {chromium}=q('@playwright/test');
const S='/private/tmp/claude-501/s/823716036448/scratchpad/wr',R='/Users/macbook/code/Project_Hiring',O=R+'/demo/web-resumes';
const b=await chromium.launch();const kept={};
await Promise.all([['rohan-pro2-face','professional'],['rohan-cre2','creative'],['rohan-dat2','data'],['rohan-pro2','professional-without-photo']].map(async([src,out])=>{
 let h=readFileSync(`${S}/html/${src}.html`,'utf8');
 for(const u of new Set(h.match(/\/(?:web-fonts|art)\/[\w.\-]+/g))){if(u.endsWith('woff2')){const d=readFileSync(u.startsWith('/art')?S+u:R+'/app/src/modules/resumes/web-resume/fonts/'+u.slice(11));h=h.replaceAll(u,`data:font/woff2;base64,${d.toString('base64')}`)}else{kept[u]??=sharp(S+u).resize({width:u.includes('hero')?2000:1300,withoutEnlargement:true}).webp({quality:78}).toBuffer();h=h.replaceAll(u,`data:image/webp;base64,${(await kept[u]).toString('base64')}`)}}
 writeFileSync(`${O}/${out}.html`,h);
 for(const w of [1440,390,320]){const p=await b.newPage({viewport:{width:w,height:850},reducedMotion:'reduce'});p.setDefaultTimeout(6000);const er=[];p.on('pageerror',x=>er.push(x.message));await p.goto('file://'+O+'/'+out+'.html');const r=[];
  r.push('overflow',await p.evaluate(()=>{const o=document.documentElement.scrollWidth-innerWidth;return o>0?o+' '+[...document.querySelectorAll('body *')].filter(x=>x.getBoundingClientRect().right>innerWidth+1&&!x.closest('.sto,dialog')).slice(0,4).map(x=>x.tagName+'.'+x.className).join():o}));
  await p.locator('[data-story]').first().click();r.push('opens',await p.locator('dialog[open]').count());if(out==='creative'&&w!==320){await p.waitForTimeout(200);await p.locator('dialog[open]').evaluate(d=>{d.style.height='auto';d.style.position='absolute'});await p.screenshot({path:`${S}/story-${w}.png`,fullPage:true});}
  await p.keyboard.press('Escape');r.push('closed',await p.locator('dialog[open]').count()===0);
  const k=p.locator('[data-k]').first();if(await k.count()){const n=()=>p.locator('li[data-shows]:visible').count();const a=await n();await k.click();const m=await n();r.push('filter',a,m);await k.click()}
  const se=p.locator('input[type=search]');if(await se.count()){await se.fill('kyc');r.push('search kyc',await p.locator('li[data-shows]:visible').count())}
  const de=p.locator('details').first();if(await de.count()){await de.locator('summary').click();r.push('job opens',await de.evaluate(x=>x.open))}
  console.log(out,w,(h.length/1024|0)+'KB',...r,er.join());await p.close()}}));await b.close();
