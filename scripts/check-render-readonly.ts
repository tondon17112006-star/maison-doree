import fs from 'node:fs';
import path from 'node:path';
import { createHash,randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { cloudRoot,loadCloudConfiguration,createCloudClient,safeCloudFailure } from '../database/cloud-config.js';

const output=path.join(cloudRoot,'artifacts/render');fs.mkdirSync(output,{recursive:true});
const hash=(file:string)=>createHash('sha256').update(fs.readFileSync(path.join(cloudRoot,file))).digest('hex');
const protectedFiles=['.env','.env.cloud','database/schema.prisma','prisma.config.ts','database/migrations/202611260001_initial_restaurant_core/migration.sql','database/migrations/202612010001_review_moderation/migration.sql'];
const original=Object.fromEntries(protectedFiles.map(f=>[f,hash(f)]));
const report:Record<string,unknown>={startedAt:new Date().toISOString(),scope:'Compiled production API + SQL cloud read-only; no workers, no migration/seed/provider calls'};
const cloud=loadCloudConfiguration(),db=createCloudClient(cloud);
async function snapshot(){
  const tables=await db.$queryRaw<Array<{name:string}>>`SELECT name FROM sys.tables WHERE is_ms_shipped=0 ORDER BY name`;
  const counts:Record<string,number>={};for(const t of tables){if(!/^\w+$/.test(t.name))throw new Error('UNEXPECTED_TABLE_NAME');const [r]=await db.$queryRawUnsafe<Array<{count:number}>>(`SELECT COUNT(*) AS count FROM [dbo].[${t.name}]`);counts[t.name]=r!.count;}
  return {counts,settings:await db.restaurantSetting.findMany({orderBy:{key:'asc'}}),history:await db.$queryRaw`SELECT migration_name,checksum,finished_at,rolled_back_at FROM dbo._prisma_migrations ORDER BY migration_name`};
}
try{
  const before=await snapshot();
  const env:NodeJS.ProcessEnv={...process.env};for(const key of Object.keys(env))if(/^(DB_|DATABASE_URL$|SHADOW_DATABASE_URL$|SEED_|SMTP_|MAIL_|SMS_|AUTH_|JWT_|REFRESH_|GOOGLE_|SESSION_|NODE_OPTIONS$)/.test(key))delete env[key];
  Object.assign(env,{NODE_ENV:'production',PORT:'10000',API_PORT:'3000',API_HOST:'127.0.0.1',WEB_ORIGIN:'https://frontend.example.invalid',TRUST_PROXY_HOPS:'1',DB_SERVER:cloud.server,DB_PORT:String(cloud.port),DB_NAME:cloud.database,DB_USER:cloud.user,DB_PASSWORD:cloud.password,DB_ENCRYPT:'true',DB_TRUST_SERVER_CERTIFICATE:'false',SESSION_COOKIE_SECURE:'true',SESSION_COOKIE_SAME_SITE:'none',AUTH_OUTBOX_WORKER_ENABLED:'false',MAIL_ENABLED:'false',SMS_ENABLED:'false',GOOGLE_ENABLED:'false'});
  for(const key of ['JWT_ACCESS_SECRET','REFRESH_TOKEN_HMAC_SECRET','AUTH_OTP_HMAC_KEY','AUTH_VERIFICATION_TOKEN_KEY','OUTBOX_ENCRYPTION_KEY'])env[key]=randomBytes(32).toString('base64');
  // No server.ts import: starting expiry/outbox/realtime workers would permit SQL writes.
  const code=`
    import assert from 'node:assert/strict';
    import request from 'supertest';
    const {createApp}=await import(${JSON.stringify(pathToFileURL(path.join(cloudRoot,'server/dist/app.js')).href)});
    const {env,ENV_FILE_LOADED}=await import(${JSON.stringify(pathToFileURL(path.join(cloudRoot,'server/dist/config/env.js')).href)});
    const {disconnectDatabase}=await import(${JSON.stringify(pathToFileURL(path.join(cloudRoot,'server/dist/config/prisma.js')).href)});
    let server;
    try {
      assert.equal(ENV_FILE_LOADED,false);assert.equal(env.API_HOST,'0.0.0.0');assert.equal(env.API_PORT,10000);
      const app=createApp({logging:false});server=app.listen(0,env.API_HOST);await new Promise(r=>server.once('listening',r));assert.equal(server.address().address,'0.0.0.0');
      const ready=await request(server).get('/api/v1/health/ready');assert.equal(ready.status,200);assert.equal(ready.body.data.database,'connected');
      const good=await request(server).options('/api/v1/auth/refresh').set('Origin',env.WEB_ORIGIN).set('Access-Control-Request-Method','POST');assert.equal(good.status,204);assert.equal(good.headers['access-control-allow-origin'],env.WEB_ORIGIN);assert.equal(good.headers['access-control-allow-credentials'],'true');
      assert.equal((await request(server).get('/api/v1/health').set('Origin','https://attacker.example.invalid')).status,403);
      assert.equal((await request(server).get('/api/v1/restaurant-config')).status,401);
      const csrf=await request(server).get('/api/v1/auth/csrf');assert.equal(csrf.status,200);assert.ok(csrf.headers['set-cookie'].some(c=>c.startsWith('md_csrf=')&&c.includes('Secure')&&c.includes('HttpOnly')&&c.includes('SameSite=None')));
      console.log(JSON.stringify({compiledProductionApi:'PASS',readinessHttp:ready.status,PORTPriority:true,boundHost:'0.0.0.0',localDotenvLoaded:false,corsExactOrigin:true,unauthenticatedAdminHttp:401,secureCrossSiteCsrfCookie:true,workersStarted:false,linuxRuntime:'NOT_RUN_ENVIRONMENT'}));
    } finally {if(server)await new Promise(r=>server.close(r));await disconnectDatabase();}
  `;
  const result=await new Promise<{status:number|null;stdout:string}>((resolve,reject)=>{const child=spawn(process.execPath,['--input-type=module','-'],{cwd:cloudRoot,env,stdio:['pipe','pipe','pipe']});let stdout='';child.stdout.on('data',data=>{stdout+=String(data);});child.stderr.resume();child.on('error',reject);const timer=setTimeout(()=>child.kill(),60000);child.on('close',status=>{clearTimeout(timer);resolve({status,stdout});});child.stdin.end(code);});
  if(result.status!==0)throw new Error('COMPILED_PRODUCTION_SMOKE_FAILED');report.runtime=JSON.parse(result.stdout.trim());
  const rows=await db.restaurantSetting.findMany({where:{OR:[{key:{startsWith:'booking.'}},{key:{startsWith:'order.'}},{key:'delivery.baseFeeVnd'}]},select:{key:true,isDemo:true}});
  report.productionPolicyBlockers=rows.filter(r=>r.isDemo).map(r=>r.key);report.mailHttps='MAILJET_HTTPS_ADAPTER_IMPLEMENTED: auth/sender/real acceptance checked separately by mailjet:check/probe; not exercised by this read-only DB check';
  const after=await snapshot();if(JSON.stringify(before)!==JSON.stringify(after))throw new Error('CLOUD_DATA_CHANGED_DURING_READONLY_CHECK');report.cloudRowCountsSettingsHistoryUnchanged=true;report.tableCount=Object.keys(after.counts).length;
  report.status='PREPARATION_CHECKS_PASS_DEPLOYMENT_BLOCKED';
}catch(e){report.status='BLOCKED';report.error=safeCloudFailure(e,cloud);process.exitCode=2;}
finally{
  await db.$disconnect();report.protectedFilesUnchanged=protectedFiles.every(f=>hash(f)===original[f]);if(!report.protectedFilesUnchanged){report.status='BLOCKED';process.exitCode=2;}
  report.finishedAt=new Date().toISOString();fs.writeFileSync(path.join(output,'readonly-report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}
