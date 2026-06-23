import puppeteer from 'puppeteer-core';
import { writeFileSync } from 'fs';
const CHROME='/nix/store/zi4f80l169xlmivz8vja8wlphq74qqk0-chromium-125.0.6422.141/bin/chromium';
const base=['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage','--disable-gpu'];
async function go(label, extra, opts={}){
  const t0=Date.now(); let out='';
  try{
    const b=await puppeteer.launch({headless:true,executablePath:CHROME,timeout:60000,args:[...base,...extra],...opts});
    const p=await b.newPage();
    await p.goto('https://example.com',{waitUntil:'domcontentloaded',timeout:30000});
    out=`OK ${label} in ${Date.now()-t0}ms title="${await p.title()}"`;
    await b.close();
  }catch(e){ out=`FAIL ${label} in ${Date.now()-t0}ms : ${e.message.split('\n')[0]}`; }
  return out;
}
const r1 = await go('clean', ['--no-first-run','--disable-extensions','--window-size=1280,800']);
writeFileSync('/tmp/pptr1.txt', r1+'\n'); console.log(r1);
process.exit(0);
