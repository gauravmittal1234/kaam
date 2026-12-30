// shoot.mjs <width> <full|fold> <names…>: pictures of html/<name>.html, with the app's own fonts
import {createRequire} from 'node:module';import {readFileSync} from 'node:fs';
const {chromium}=createRequire('/Users/macbook/code/Project_Hiring/app/')('@playwright/test');
const S='/private/tmp/claude-501/s/823716036448/scratchpad/wr',F='/Users/macbook/code/Project_Hiring/app/src/modules/resumes/web-resume/fonts/';
const [w,mode,...names]=process.argv.slice(2);const W=+w;const b=await chromium.launch();
await Promise.all(names.map(async n=>{const c=await b.newContext({viewport:{width:W,height:W<500?844:900},deviceScaleFactor:W<500?2:1,reducedMotion:'reduce'});
await c.route('http://x.test/**',r=>{const u=new URL(r.request().url()).pathname;if(u.startsWith('/web-fonts/'))return r.fulfill({body:readFileSync(F+u.slice(11)),contentType:'font/woff2'});if(u.startsWith('/art/'))return r.fulfill({body:readFileSync(S+u)});if(u.startsWith('/demo/'))return r.fulfill({body:readFileSync('/Users/macbook/code/Project_Hiring/demo/img'+u.slice(5))});if(u.startsWith('/img/'))return r.fulfill({body:readFileSync('/Users/macbook/code/Project_Hiring/site'+u)});r.fulfill({body:readFileSync(`${S}/html${u}.html`,'utf8'),contentType:'text/html; charset=utf-8'})});
const p=await c.newPage();p.on('pageerror',e=>console.log(n,e.message));await p.goto('http://x.test/'+n);await p.waitForTimeout(500);
const [sw,h]=await p.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.scrollHeight]);console.log(n,W,sw>W?'OVERFLOW '+sw:'ok','height',h);
await p.screenshot({path:`${S}/${n}-${W}${mode==='full'?'-full':''}.png`,fullPage:mode==='full'});await c.close()}));await b.close();
