import puppeteer from 'puppeteer-core';
import { appendFileSync } from 'fs';
const LOG='/tmp/pptr2.txt';
const log=(m)=>appendFileSync(LOG, `[+${Date.now()-T0}ms] ${m}\n`);
const T0=Date.now();
const PW=process.env.REPLIT_PLAYWRIGHT_CHROMIUM_EXECUTABLE;
const base=['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-first-run','--disable-extensions'];
appendFileSync(LOG, `START bin=${PW}\n`);
try{
  log('launching');
  const b=await puppeteer.launch({headless:true,executablePath:PW,timeout:45000,args:base});
  log('launched ok');
  const p=await b.newPage();
  log('newPage ok');
  await p.goto('https://example.com',{waitUntil:'domcontentloaded',timeout:20000});
  log(`goto ok title="${await p.title()}"`);
  await b.close();
  log('DONE-OK');
}catch(e){ log('ERROR '+e.message.split('\n')[0]); }
process.exit(0);
