import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import express from 'express';
import request from 'supertest';
import type { PrismaClient } from '../server/src/generated/prisma/client.js';
import { createHealthRouter } from '../server/src/routes/health.routes.js';
import { errorHandler } from '../server/src/middlewares/error-handler.js';
import { readPolicy } from '../server/src/modules/reservations/reservation.rules.js';
import { readOrderPolicy } from '../server/src/modules/orders/order.rules.js';
import { cloudConfirmation,cloudEnvFile,cloudRoot,cloudTarget,CloudError,createCloudClient,loadCloudConfiguration,redactCloud,safeCloudFailure,type CloudConfiguration } from '../database/cloud-config.js';
import { cloudSeedSettings,seedCloud } from '../database/seed-cloud.js';

const pins = {
  '202611260001_initial_restaurant_core':'d37da83ea2aa9ac6c1309ddc1e8d7d0e7a8b123fa76c69d2d7e5c74c98b4f3a3',
  '202612010001_review_moderation':'9e7e2f2120de358721da9a6726a61de28f6eaf233043271f16d7c4ecd571d26f',
} as const;
const digest=(file:string)=>fs.existsSync(file)?createHash('sha256').update(fs.readFileSync(file)).digest('hex'):null;
const protectedPaths=['.env','prisma.config.ts','database/schema.prisma','database/constraints.sql',...Object.keys(pins).map(n=>`database/migrations/${n}/migration.sql`)];
const original=Object.fromEntries(protectedPaths.map(p=>[p,digest(path.join(cloudRoot,p))]));
const command=process.argv[2],report:Record<string,unknown>={command,target:cloudTarget,startedAt:new Date().toISOString()};
let db:PrismaClient|undefined,config:CloudConfiguration|undefined,expectedCloudHash:string|null=null,stage='configuration';
type History={migration_name:string;checksum:string;finished_at:Date|null;rolled_back_at:Date|null};
function assert(ok:unknown,code:string,details:Record<string,unknown>={}):asserts ok{if(!ok)throw new CloudError(code,details);}
function reviewSources(){
  const names=fs.readdirSync(path.join(cloudRoot,'database/migrations'),{withFileTypes:true}).filter(e=>e.isDirectory()).map(e=>e.name).sort();
  assert(JSON.stringify(names)===JSON.stringify(Object.keys(pins)),'CLOUD_MIGRATION_SET_CHANGED');
  const sql=Object.entries(pins).map(([name,hash])=>{const file=path.join(cloudRoot,`database/migrations/${name}/migration.sql`);assert(digest(file)===hash,'CLOUD_MIGRATION_CHECKSUM_CHANGED',{migration:name});return fs.readFileSync(file,'utf8');});
  assert(!sql.some(s=>/\b(?:CREATE\s+DATABASE|DROP\s+(?:DATABASE|TABLE)|TRUNCATE\s+TABLE|DELETE\s+FROM)\b/i.test(s)),'CLOUD_UNSAFE_MIGRATION');
  const template=fs.readFileSync(path.join(cloudRoot,'database/constraints.sql'),'utf8');
  const safeguards=[...new Set([...template.matchAll(/(?:ADD CONSTRAINT|CREATE UNIQUE INDEX)\s+\[([^\]]+)\]|CREATE TRIGGER \[dbo\]\.\[([^\]]+)\]/g)].map(m=>m[1]??m[2]))];
  assert(safeguards.every(n=>sql[0]!.includes(`[${n}]`)),'CLOUD_EXTERNAL_CONSTRAINT_NOT_IN_MIGRATION');
  const schema=fs.readFileSync(path.join(cloudRoot,'database/schema.prisma'),'utf8');
  const models=[...schema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)].map(m=>/@@map\("(\w+)"\)/.exec(m[2]!)?.[1]??m[1]!);
  assert(models.length===36,'CLOUD_MODEL_SET_CHANGED');
  return {names,sql,safeguards,models};
}
let sources:ReturnType<typeof reviewSources>;
async function inventory(client:PrismaClient){
  const tables=await client.$queryRaw<Array<{name:string;schemaName:string}>>`SELECT t.name,SCHEMA_NAME(t.schema_id) AS schemaName FROM sys.tables t WHERE t.is_ms_shipped=0 ORDER BY t.name`;
  const history=tables.some(t=>t.schemaName==='dbo'&&t.name==='_prisma_migrations')?await client.$queryRaw<History[]>`SELECT migration_name,checksum,finished_at,rolled_back_at FROM dbo._prisma_migrations ORDER BY migration_name`:[];
  assert(!history.some(r=>!r.finished_at||r.rolled_back_at),'CLOUD_FAILED_MIGRATION',{migrations:history.filter(r=>!r.finished_at||r.rolled_back_at).map(r=>r.migration_name)});
  assert(history.every(r=>r.migration_name in pins&&pins[r.migration_name as keyof typeof pins]===r.checksum),'CLOUD_MIGRATION_HISTORY_MISMATCH');
  assert(!tables.some(t=>t.schemaName!=='dbo'||(!sources.models.includes(t.name)&&t.name!=='_prisma_migrations')),'CLOUD_UNEXPECTED_TABLES');
  return {tables,history};
}
async function preflight(client:PrismaClient){
  const [target]=await client.$queryRaw<Array<{databaseName:string;serverName:string;version:string;transport:string;authScheme:string}>>`
    SELECT DB_NAME() AS databaseName,CONVERT(nvarchar(128),SERVERPROPERTY('ServerName')) AS serverName,
      CONVERT(nvarchar(128),SERVERPROPERTY('ProductVersion')) AS version,
      CONVERT(nvarchar(40),CONNECTIONPROPERTY('net_transport')) AS transport,
      CONVERT(nvarchar(40),CONNECTIONPROPERTY('auth_scheme')) AS authScheme`;
  assert(target?.databaseName===cloudTarget.database,'CLOUD_CONNECTED_DATABASE_MISMATCH');
  assert(target.transport==='TCP'&&target.authScheme==='SQL','CLOUD_TRANSPORT_OR_AUTH_MISMATCH',{transport:target.transport,authScheme:target.authScheme});
  const [rights]=await client.$queryRaw<Array<{createTable:number;alterSchema:number;viewDefinition:number;selectData:number;insertData:number;updateData:number;deleteData:number}>>`
    SELECT HAS_PERMS_BY_NAME(DB_NAME(),'DATABASE','CREATE TABLE') AS createTable,
      HAS_PERMS_BY_NAME('dbo','SCHEMA','ALTER') AS alterSchema,HAS_PERMS_BY_NAME(DB_NAME(),'DATABASE','VIEW DEFINITION') AS viewDefinition,
      HAS_PERMS_BY_NAME('dbo','SCHEMA','SELECT') AS selectData,HAS_PERMS_BY_NAME('dbo','SCHEMA','INSERT') AS insertData,
      HAS_PERMS_BY_NAME('dbo','SCHEMA','UPDATE') AS updateData,HAS_PERMS_BY_NAME('dbo','SCHEMA','DELETE') AS deleteData`;
  const absent=Object.entries(rights??{}).filter(([,value])=>value!==1).map(([key])=>key);
  assert(rights&&absent.length===0,'CLOUD_SQL_PERMISSIONS_MISSING',{missingPermissions:absent});
  const [lock]=await client.$queryRaw<Array<{result:number}>>`BEGIN TRAN; DECLARE @r int; EXEC @r=sys.sp_getapplock @Resource='MaisonDoree:Cloud:Preflight',@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=1000; ROLLBACK TRAN; SELECT @r AS result;`;
  assert(lock&&lock.result>=0,'CLOUD_SQL_APPLOCK_UNAVAILABLE');
  const state=await inventory(client);
  assert(state.tables.length===0||state.history.length>0,'CLOUD_UNMANAGED_DATABASE_NOT_EMPTY');
  return {...target,configuredHost:cloudTarget.server,tls:{encrypt:true,trustServerCertificate:false,method:'Successful adapter connection with mandatory TLS and certificate validation'},permissions:rights,tableCount:state.tables.length,applied:state.history.map(r=>r.migration_name),pending:sources.names.filter(n=>!state.history.some(r=>r.migration_name===n)),safeguardsInInitialMigration:sources.safeguards.length};
}
function runPrisma(action:'deploy'|'status'|'validate'){
  assert(digest(cloudEnvFile)===expectedCloudHash,'CLOUD_CONFIG_CHANGED_DURING_OPERATION');
  const env={...process.env};
  for(const key of Object.keys(env))if(/^(DB_|DATABASE_URL$|SHADOW_DATABASE_URL$|SEED_|SMTP_|MAIL_|SMS_|AUTH_|JWT_|REFRESH_|GOOGLE_)/.test(key))delete env[key];
  env.MAISON_CLOUD_CONFIG_SHA256=expectedCloudHash!;
  const args=action==='validate'?['validate']:['migrate',action];
  const result=spawnSync(process.execPath,[path.join(cloudRoot,'node_modules/prisma/build/index.js'),...args,'--config','prisma.cloud.config.ts'],{cwd:cloudRoot,env,encoding:'utf8',timeout:180000});
  const output=redactCloud(`${result.stdout??''}${result.stderr??''}`,config);
  fs.mkdirSync(path.join(cloudRoot,'artifacts/cloud-sql'),{recursive:true});fs.writeFileSync(path.join(cloudRoot,`artifacts/cloud-sql/prisma-${action}.log`),output);
  assert(result.status===0,'CLOUD_PRISMA_COMMAND_FAILED',{action,exitCode:result.status,diagnostic:output.slice(-2200)});
  return {action,status:'PASS'};
}
async function seedSnapshot(client:PrismaClient){return JSON.stringify({roles:await client.role.findMany({orderBy:{code:'asc'}}),categories:await client.category.findMany({orderBy:{id:'asc'}}),items:await client.menuItem.findMany({orderBy:{id:'asc'}}),images:await client.menuItemImage.findMany({orderBy:{id:'asc'}}),areas:await client.diningArea.findMany({orderBy:{id:'asc'}}),tables:await client.restaurantTable.findMany({orderBy:{id:'asc'}}),hours:await client.restaurantHour.findMany({orderBy:{id:'asc'}}),settings:await client.restaurantSetting.findMany({orderBy:{key:'asc'}})});}
async function verify(client:PrismaClient){
  const {tables,history}=await inventory(client);assert(tables.length===37&&sources.models.every(n=>tables.some(t=>t.name===n)),'CLOUD_SCHEMA_INCOMPLETE');assert(history.length===2,'CLOUD_MIGRATIONS_PENDING');
  const fk=await client.$queryRaw<Array<{name:string;is_disabled:boolean;is_not_trusted:boolean;delete_referential_action:number;update_referential_action:number}>>`SELECT name,is_disabled,is_not_trusted,delete_referential_action,update_referential_action FROM sys.foreign_keys`;
  const expectedFks=[...sources.sql.join('\n').matchAll(/CONSTRAINT\s+\[([^\]]+)\]\s+FOREIGN KEY/g)].map(m=>m[1]);
  assert(fk.length===expectedFks.length&&expectedFks.every(n=>fk.some(f=>f.name===n))&&!fk.some(f=>f.is_disabled||f.is_not_trusted||f.delete_referential_action||f.update_referential_action),'CLOUD_FOREIGN_KEYS_INVALID');
  const checks=await client.$queryRaw<Array<{name:string;is_disabled:boolean;is_not_trusted:boolean}>>`SELECT name,is_disabled,is_not_trusted FROM sys.check_constraints`;
  assert(!checks.some(c=>c.is_disabled||c.is_not_trusted)&&sources.safeguards.filter(n=>n!.startsWith('CK_')).every(n=>checks.some(c=>c.name===n)),'CLOUD_CHECKS_INVALID');
  const indexes=await client.$queryRaw<Array<{name:string;has_filter:boolean;is_unique:boolean;is_disabled:boolean}>>`SELECT name,has_filter,is_unique,is_disabled FROM sys.indexes WHERE name IS NOT NULL`;
  assert(sources.safeguards.filter(n=>n!.startsWith('UX_')).every(n=>indexes.some(i=>i.name===n&&i.has_filter&&i.is_unique&&!i.is_disabled)),'CLOUD_FILTERED_INDEX_INVALID');
  const triggers=await client.$queryRaw<Array<{name:string;is_disabled:boolean}>>`SELECT name,is_disabled FROM sys.triggers WHERE parent_class=1`;
  assert(sources.safeguards.filter(n=>n!.startsWith('TR_')).every(n=>triggers.some(t=>t.name===n&&!t.is_disabled)),'CLOUD_HISTORY_TRIGGER_INVALID');
  const reviewDefault=await client.$queryRaw<Array<{definition:string}>>`SELECT definition FROM sys.default_constraints WHERE parent_object_id=OBJECT_ID('dbo.Reviews') AND name='Reviews_moderationStatus_df'`;
  assert(reviewDefault[0]?.definition.includes('PENDING'),'CLOUD_REVIEW_DEFAULT_INVALID');
  const counts:Record<string,number>={};for(const name of sources.models){const [row]=await client.$queryRawUnsafe<Array<{count:number}>>(`SELECT COUNT(*) AS count FROM [dbo].[${name}]`);counts[name]=row?.count??-1;}
  const seeded={Roles:3,Categories:6,MenuItems:30,MenuItemImages:30,DiningAreas:3,RestaurantTables:20,RestaurantHours:7,RestaurantSettings:cloudSeedSettings.length};
  for(const [name,count]of Object.entries(seeded))assert(counts[name]===count,'CLOUD_SEED_COUNT_MISMATCH',{table:name,expected:count,actual:counts[name]});
  const nonSeed=sources.models.filter(n=>!(n in seeded));assert(nonSeed.every(n=>counts[n]===0),'CLOUD_SENSITIVE_OR_TRANSACTION_DATA_PRESENT',{tables:nonSeed.filter(n=>counts[n]!==0)});
  const policyRows=await client.restaurantSetting.findMany();readPolicy(policyRows);readOrderPolicy(policyRows);
  let productionPolicy='APPROVED';try{readPolicy(policyRows,true);readOrderPolicy(policyRows,true);}catch{productionPolicy='BLOCKED_CONFIGURATION: DEMO policies require explicit operational approval before production';}
  const app=express();app.use('/api/v1/health',createHealthRouter(async()=>{const [v]=await client.$queryRaw<Array<{value:number}>>`SELECT CAST(1 AS int) AS value`;assert(v?.value===1,'CLOUD_READINESS_FAILED');}));app.use(errorHandler);
  const ready=await request(app).get('/api/v1/health/ready');assert(ready.status===200&&ready.body.data.database==='connected','CLOUD_READINESS_FAILED');
  return {applicationTables:36,totalTables:tables.length,foreignKeys:fk.length,checks:checks.length,filteredIndexes:indexes.filter(i=>i.has_filter).length,historyTriggers:triggers.length,migrations:history.map(r=>r.migration_name),counts,seedRows:Object.values(seeded).reduce((a,b)=>a+b,0),readinessHttp:ready.status,readinessScope:'Existing health router + real cloud SQL probe; isolated local harness, no hosting deployment',productionPolicy};
}
try{
  stage='source-review';sources=reviewSources();report.sourceReview={applicationModels:sources.models.length,migrations:pins,safeguardsInInitialMigration:sources.safeguards.length,separateConstraintsExecution:false};
  assert(['preflight','migrate','seed','verify','status'].includes(command??''),'CLOUD_COMMAND_INVALID');
  if(command==='migrate'||command==='seed')assert(process.argv.includes('--apply')&&process.argv[process.argv.indexOf('--confirm')+1]===cloudConfirmation,'CLOUD_EXPLICIT_TARGET_CONFIRMATION_REQUIRED');
  stage='configuration';config=loadCloudConfiguration();expectedCloudHash=digest(cloudEnvFile);db=createCloudClient(config);
  stage='preflight';report.preflight=await preflight(db);console.log(JSON.stringify({stage,status:'PASS',...report.preflight as object}));
  assert(digest(cloudEnvFile)===expectedCloudHash,'CLOUD_CONFIG_CHANGED_DURING_PREFLIGHT');
  if(command==='migrate'){
    stage='prisma-validate';report.validation=runPrisma('validate');stage='migrate-deploy';await db.$disconnect();db=undefined;report.migration=runPrisma('deploy');db=createCloudClient(config);report.after=await preflight(db);assert((report.after as {pending:string[]}).pending.length===0,'CLOUD_MIGRATIONS_PENDING');report.migrationStatus=runPrisma('status');
  }else if(command==='seed'){
    stage='seed-precheck';const state=await inventory(db);assert(state.history.length===2,'CLOUD_MIGRATIONS_PENDING');
    for(const name of sources.models.filter(n=>!['Roles','Categories','MenuItems','MenuItemImages','DiningAreas','RestaurantTables','RestaurantHours','RestaurantSettings'].includes(n))){const [r]=await db.$queryRawUnsafe<Array<{count:number}>>(`SELECT COUNT(*) AS count FROM [dbo].[${name}]`);assert(r?.count===0,'CLOUD_SEED_REQUIRES_NO_ACCOUNT_OR_TRANSACTION_DATA',{table:name});}
    stage='seed-first';report.seedFirst=await seedCloud(db);const before=await seedSnapshot(db);stage='seed-second';report.seedSecond=await seedCloud(db);assert(await seedSnapshot(db)===before,'CLOUD_SEED_NOT_IDEMPOTENT');report.seedIdempotency='PASS';stage='verify';report.verification=await verify(db);
  }else if(command==='verify'){stage='verify';report.verification=await verify(db);report.migrationStatus=runPrisma('status');}
  else if(command==='status')report.migrationStatus=runPrisma('status');
  report.status='PASS';
}catch(error){report.status='BLOCKED';report.stage=stage;report.error=safeCloudFailure(error,config);process.exitCode=2;}
finally{
  if(db)await db.$disconnect().catch(()=>{report.disconnect='FAILED';process.exitCode=2;});
  const unchanged=protectedPaths.every(p=>original[p]===digest(path.join(cloudRoot,p)));report.localEnvSchemaAndMigrationsUnchanged=unchanged;report.localDatabaseContacted=false;
  if(!unchanged){report.status='BLOCKED';report.protectedFilesChangedSinceStart=protectedPaths.filter(p=>original[p]!==digest(path.join(cloudRoot,p)));process.exitCode=2;}
  report.finishedAt=new Date().toISOString();fs.mkdirSync(path.join(cloudRoot,'artifacts/cloud-sql'),{recursive:true});fs.writeFileSync(path.join(cloudRoot,`artifacts/cloud-sql/${command??'invalid'}-report.json`),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}
