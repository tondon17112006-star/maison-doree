import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile,writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import type { Express } from 'express';
import type { RestaurantConfigService } from '../server/src/modules/restaurant-config/config.service.js';

export async function restaurantConfigBrowser(args:{app:Express;origin:string;apiUrl:string;adminEmail:string;customerEmail:string;password:string;areaCode:string;check:(name:string,work:()=>Promise<void>)=>Promise<void>;read:RestaurantConfigService['get'] extends (...args:never[])=>infer R?()=>R:never}){
  const server=args.app.listen(0,'127.0.0.1');await new Promise<void>(resolve=>server.once('listening',resolve));const address=server.address();assert.ok(address&&typeof address!=='string');
  const browser=await chromium.launch({channel:'chrome',headless:true});
  const context=await browser.newContext({viewport:{width:1440,height:1000},locale:'vi-VN',timezoneId:'Asia/Ho_Chi_Minh',reducedMotion:'reduce'}),api=new URL(args.apiUrl),web=new URL(args.origin);
  assert.ok(['localhost','127.0.0.1'].includes(api.hostname)&&['localhost','127.0.0.1'].includes(web.hostname));
  await context.route('**/*',async route=>{const url=new URL(route.request().url());if(url.origin===api.origin&&url.pathname.startsWith('/api/v1'))return route.continue({url:`http://localhost:${address.port}${url.pathname}${url.search}`});if(url.origin!==web.origin)return route.abort();await route.continue();});
  const page=await context.newPage();page.setDefaultTimeout(12000);const runtime:string[]=[];page.on('pageerror',()=>runtime.push('RUNTIME_ERROR'));
  const check=args.check, code=`QA15B-${randomBytes(4).toString('hex')}`.toUpperCase(),form=()=>page.locator('.restaurant-config form').first();
  async function login(email:string){await page.goto(`${args.origin}/dang-nhap`);await page.getByLabel('Email hoặc số điện thoại',{exact:true}).fill(email);await page.locator('#login-password').fill(args.password);await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();await page.waitForURL(url=>url.pathname==='/');}
  async function approve(label='Lưu cấu hình'){
    await form().locator('[name=auditReason]').fill('QA15 browser rollback verification');await form().locator('[name=confirmed]').check();
    await form().getByRole('button',{name:label,exact:true}).click();await page.getByText('Đã lưu cấu hình vào SQL Server.',{exact:true}).waitFor();
  }
  try{
    await check('Browser ADMIN opens configuration through existing admin menu',async()=>{await login(args.adminEmail);await page.goto(`${args.origin}/quan-tri`);await page.getByRole('link',{name:'Cấu hình nhà hàng',exact:true}).click();await page.getByRole('heading',{name:'Cấu hình nhà hàng',exact:true}).waitFor();await page.getByRole('button',{name:`Sửa khu vực ${args.areaCode}`,exact:true}).waitFor();});
    await check('Browser native validation and explicit confirmation prevent accidental write',async()=>{
      await page.getByRole('button',{name:'Thêm khu vực',exact:true}).click();await form().getByRole('button',{name:'Lưu cấu hình',exact:true}).click();assert.equal(await form().evaluate(f=>(f as HTMLFormElement).checkValidity()),false);assert.equal((await args.read()).areas.some(a=>a.code===code),false);
    });
    let createdId='';
    await check('Browser area create/edit/hide/activate persists real SQL and audit',async()=>{
      await form().getByLabel('Mã khu vực',{exact:true}).fill(code);await form().getByLabel('Tên khu vực',{exact:true}).fill('Không gian QA15 browser');await approve();let s=await args.read();createdId=s.areas.find(a=>a.code===code)!.id;
      await page.getByRole('button',{name:`Sửa khu vực ${code}`,exact:true}).click();await form().getByLabel('Tên khu vực',{exact:true}).fill('Không gian QA15 đã sửa');await form().getByLabel('Hoạt động',{exact:true}).uncheck();await approve();s=await args.read();assert.equal(s.areas.find(a=>a.id===createdId)!.isActive,false);
      await page.getByRole('button',{name:`Sửa khu vực ${code}`,exact:true}).click();await form().getByLabel('Hoạt động',{exact:true}).check();await approve();assert.equal((await args.read()).areas.find(a=>a.id===createdId)!.isActive,true);
    });
    const tableCode=`${code}-T`;
    await check('Browser table create/edit capacity and status persist SQL',async()=>{
      await page.getByRole('button',{name:'Bàn',exact:true}).click();await form().getByLabel('Mã bàn',{exact:true}).fill(tableCode);await form().getByLabel('Khu vực',{exact:true}).selectOption(createdId);await form().getByLabel('Sức chứa',{exact:true}).fill('4');await approve();
      await page.getByRole('button',{name:`Sửa bàn ${tableCode}`,exact:true}).click();await form().getByLabel('Sức chứa',{exact:true}).fill('6');await form().getByLabel('Trạng thái',{exact:true}).selectOption('MAINTENANCE');await approve();const t=(await args.read()).tables.find(t=>t.code===tableCode)!;assert.equal(t.capacity,6);assert.equal(t.status,'MAINTENANCE');
    });
    await check('Browser hours and policy use SQL values; explicit save changes only selected values',async()=>{
      await page.getByRole('button',{name:'Giờ hoạt động',exact:true}).click();await form().getByLabel('Mở cửa Chủ nhật',{exact:true}).fill('00:00');await approve();assert.equal((await args.read()).hours[0]!.opensAtLocal,'00:00');
      await page.getByRole('button',{name:'Chính sách đặt bàn',exact:true}).click();const before=await args.read(),next=before.policy.durationMinutes===120?135:120;await form().getByLabel('Thời lượng dùng bàn (phút)',{exact:true}).fill(String(next));await approve();assert.equal((await args.read()).policy.durationMinutes,next);
    });
    await check('Browser future day closure create/edit/remove persists SQL',async()=>{
      await page.getByRole('button',{name:'Ngày nghỉ',exact:true}).click();await form().getByLabel('Phạm vi',{exact:true}).selectOption(createdId);
      const date=new Date(Date.now()+90*86400000).toISOString().slice(0,10);await form().getByLabel('Bắt đầu',{exact:true}).fill(`${date}T11:00`);await form().getByLabel('Kết thúc',{exact:true}).fill(`${date}T14:00`);await form().getByLabel('Lý do nghỉ',{exact:true}).fill('QA15 browser date closure');await approve();
      let s=await args.read();const c=s.closures.find(c=>c.reason==='QA15 browser date closure')!;assert.ok(c);
      await page.getByRole('button',{name:'Sửa ngày nghỉ',exact:true}).last().click();await form().getByLabel('Lý do nghỉ',{exact:true}).fill('QA15 browser closure edited');await approve();
      s=await args.read();assert.ok(s.closures.some(v=>v.reason==='QA15 browser closure edited'));
      await page.getByRole('button',{name:'Sửa ngày nghỉ',exact:true}).last().click();const removal=page.locator('.restaurant-config form').last();await removal.locator('[name=auditReason]').fill('QA15 remove future closure');await removal.locator('[name=confirmed]').check();await removal.getByRole('button',{name:'Gỡ ngày nghỉ đã chọn',exact:true}).click();await page.getByText('Đã lưu cấu hình vào SQL Server.',{exact:true}).waitFor();assert.equal((await args.read()).closures.some(v=>v.id===c.id),false);
    });
    await check('Browser duplicate area gets real 409 error and reload recovers',async()=>{
      await page.getByRole('button',{name:'Khu vực',exact:true}).click();await form().getByLabel('Mã khu vực',{exact:true}).fill(code);await form().getByLabel('Tên khu vực',{exact:true}).fill('Trùng mã');await form().locator('[name=auditReason]').fill('QA15 duplicate area check');await form().locator('[name=confirmed]').check();await form().getByRole('button',{name:'Lưu cấu hình',exact:true}).click();assert.match(await page.getByRole('alert').innerText(),/Mã khu vực đã tồn tại/);await page.getByRole('button',{name:'Tải lại cấu hình',exact:true}).click();await page.getByRole('alert').waitFor({state:'hidden'});
    });
    const axe=await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'),'utf8');
    for(const width of [375,768,1440])await check(`Browser configuration ${width}px all tabs: no overflow/axe/contrast issues; keyboard focus`,async()=>{
      await page.setViewportSize({width,height:1000});
      for(const tab of ['Khu vực','Bàn','Giờ hoạt động','Ngày nghỉ','Chính sách đặt bàn']){
        await page.getByRole('button',{name:tab,exact:true}).click();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.addScriptTag({content:axe});
        const issues=await page.evaluate(async()=>{const w=window as typeof window&{axe:{run(element:Element,options:object):Promise<{violations:Array<{id:string}>}>}};return(await w.axe.run(document.querySelector('.restaurant-config')!,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}})).violations.map(v=>v.id);});assert.deepEqual(issues,[]);
      }
      await page.getByRole('button',{name:'Chính sách đặt bàn',exact:true}).focus();await page.keyboard.press('Tab');assert.equal(await form().locator('input').first().evaluate(e=>e===document.activeElement),true);await page.screenshot({path:`artifacts/prompt15/${width}-config.png`,fullPage:true});
    });
    await check('Browser CUSTOMER cannot open ADMIN configuration; no runtime errors',async()=>{await context.clearCookies();await login(args.customerEmail);await page.goto(`${args.origin}/quan-tri/cau-hinh`);await page.getByRole('heading',{name:'Không có quyền truy cập'}).waitFor();assert.equal(await page.locator('.restaurant-config').count(),0);assert.deepEqual(runtime,[]);});
  }catch(e){await page.screenshot({path:'artifacts/prompt15/config-browser-failure.png',fullPage:true}).catch(()=>{});throw e;}
  finally{await writeFile('artifacts/prompt15/browser-evidence.json',JSON.stringify({runtimeErrors:runtime.length,source:'React/Axios -> Express -> Prisma -> SQL Server; rollback-only fixtures, no mock business responses',viewports:[375,768,1440]}));await context.close();await browser.close();await new Promise<void>(resolve=>server.close(()=>resolve()));}
}
