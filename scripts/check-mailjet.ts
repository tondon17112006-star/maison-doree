import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomInt,randomUUID,createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { parse } from 'dotenv';
import { readMailjetConfig } from '../server/src/modules/messaging/messaging.config.js';
import { mailjetAuthorization,readMailjetJson,sendMailjetOtp } from '../server/src/modules/messaging/mailjet.js';
import { SafeDeliveryError } from '../server/src/modules/messaging/delivery-error.js';
import { otpEmailTemplate } from '../server/src/modules/messaging/otp-template.js';
import { AppError } from '../server/src/middlewares/error-handler.js';

const root=fileURLToPath(new URL('../',import.meta.url)),configFile=new URL('../.env.render',import.meta.url),mode=process.argv[2]??'check';
const report:Record<string,unknown>={mode,startedAt:new Date().toISOString(),sqlAccessed:false,realEmailAttempted:false};
const fingerprints=()=>Object.fromEntries(['.env','.env.cloud','.env.render',...fs.readdirSync(`${root}/database/migrations`,{withFileTypes:true}).filter(e=>e.isDirectory()).map(e=>`database/migrations/${e.name}/migration.sql`)].map(file=>[file,fs.existsSync(`${root}/${file}`)?createHash('sha256').update(fs.readFileSync(`${root}/${file}`)).digest('hex'):null]));
const before=fingerprints();
try{
  if(!['check','probe','sandbox'].includes(mode))throw new Error('MAILJET_PROBE_COMMAND_INVALID');
  if(mode==='probe'&&(!process.argv.includes('--allow-send')||!process.argv.includes('--to-sender')))throw new Error('EXPLICIT_ONE_EMAIL_APPROVAL_REQUIRED');
  execFileSync('git',['check-ignore','--quiet','.env.render'],{cwd:root,stdio:'ignore'});
  const source=parse(fs.readFileSync(configFile)),config=readMailjetConfig(source);
  report.configuration={credentialsPresent:true,privateFileIgnored:true,providerSelected:source.MAIL_PROVIDER==='mailjet',mailEnabled:source.MAIL_ENABLED==='true'};
  // GET only: validates API credentials and an active sender without sending/creating contacts.
  const url=new URL('https://api.mailjet.com/v3/REST/sender');url.searchParams.set('Email',config.from);url.searchParams.set('Limit','100');
  const response=await fetch(url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(15000),headers:{Authorization:mailjetAuthorization(config),Accept:'application/json'}});
  if(response.status!==200){await response.body?.cancel();throw new SafeDeliveryError(response.status===401||response.status===403?'MAILJET_AUTH_FAILED':response.status===429?'MAILJET_RATE_LIMITED':'MAILJET_SEND_FAILED');}
  const result=await readMailjetJson(response) as {Data?:Array<{Email?:unknown;Status?:unknown}>};
  if(!Array.isArray(result?.Data)||!result.Data.some(r=>typeof r.Email==='string'&&r.Email.toLowerCase()===config.from.toLowerCase()&&r.Status==='Active'))throw new Error('MAILJET_SENDER_NOT_ACTIVE');
  report.apiAuthentication='PASS';report.senderVerified='PASS';
  if(mode==='sandbox'){
    const expires=new Date(Date.now()+300000),content=otpEmailTemplate('000000',expires);
    const response=await fetch('https://api.mailjet.com/v3.1/send',{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:mailjetAuthorization(config),'Content-Type':'application/json',Accept:'application/json'},
      body:JSON.stringify({SandboxMode:true,Messages:[{From:{Email:config.from,Name:'Maison Dorée'},To:[{Email:config.from}],Subject:content.subject,TextPart:content.text,HTMLPart:content.html,TrackOpens:'disabled',TrackClicks:'disabled'}]})});
    const body=await readMailjetJson(response) as {ErrorMessage?:unknown;ErrorCode?:unknown;Messages?:Array<{Status?:unknown;Errors?:Array<{ErrorCode?:unknown;ErrorMessage?:unknown}>}>};
    const redact=(value:unknown)=>{let text=typeof value==='string'?value:'';for(const secret of [config.apiKey,config.secretKey,config.from,mailjetAuthorization(config).slice(6)])for(const variant of [secret,encodeURIComponent(secret)])text=text.replaceAll(variant,'[REDACTED]');return text.slice(0,1500);};
    report.sandbox={enabled:true,httpStatus:response.status,messageStatuses:body.Messages?.map(m=>m.Status),providerCodes:[body.ErrorCode,...(body.Messages??[]).flatMap(m=>(m.Errors??[]).map(e=>e.ErrorCode))].filter(c=>typeof c==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(c)),diagnostics:[redact(body.ErrorMessage),...(body.Messages??[]).flatMap(m=>(m.Errors??[]).map(e=>redact(e.ErrorMessage)))].filter(Boolean),deliveryAttempted:false};
    if(response.status!==200||body.Messages?.length!==1||!body.Messages.every(m=>m.Status==='success'))throw new Error('MAILJET_SANDBOX_VALIDATION_FAILED');
    report.realEmailSend='NOT_RUN_SANDBOX_ONLY';
  }else if(mode==='probe'){
    if(source.MAIL_ENABLED!=='true'||source.MAIL_PROVIDER!=='mailjet')throw new Error('MAILJET_PRODUCTION_SELECTION_NOT_ENABLED');
    const code=randomInt(0,1000000).toString().padStart(6,'0'),expiresAt=new Date(Date.now()+300000),outboxId=randomUUID();
    const content=otpEmailTemplate(code,expiresAt);content.subject+=' — Kiểm tra kênh Mailjet';
    content.text+='\n\nEmail kiểm tra đường gửi theo yêu cầu. Mã này không có bản ghi SQL, không kích hoạt tài khoản và không dùng để xác minh trên giao diện.';
    content.html=content.html.replace('</main>','<p>Email kiểm tra đường gửi theo yêu cầu; mã này không kích hoạt tài khoản hoặc dùng để xác minh trên giao diện.</p></main>');
    report.realEmailAttempted=true;
    await sendMailjetOtp(config,{outboxId,challengeId:randomUUID(),channel:'EMAIL',destination:config.from,code,expiresAt},content);
    report.mailjetAcceptance='PASS';report.acceptedRecipients=1;report.recipient='verified sender from ignored config';report.inboxReceipt='NOT_RUN_USER_CONFIRMATION_REQUIRED';report.accountOtpVerification='NOT_RUN_NO_SQL_CHALLENGE';report.expiresAt=expiresAt.toISOString();
  }else report.realEmailSend='NOT_RUN_REQUIRES_USER_PERMISSION';
  report.status='PASS';
}catch(e){report.status='BLOCKED';report.error=e instanceof SafeDeliveryError?{code:e.safeCode,httpStatus:e.httpStatus}:e instanceof AppError?{code:e.code,missingVariables:e.diagnostics?.missingVariables??[]}:e instanceof Error&&/^MAILJET_|^EXPLICIT_/.test(e.message)?e.message:'MAILJET_CHECK_FAILED';process.exitCode=2;}
finally{
  report.protectedFilesUnchanged=JSON.stringify(fingerprints())===JSON.stringify(before);if(!report.protectedFilesUnchanged){report.status='BLOCKED';process.exitCode=2;}
  report.finishedAt=new Date().toISOString();fs.mkdirSync(`${root}/artifacts/mailjet`,{recursive:true});fs.writeFileSync(`${root}/artifacts/mailjet/${mode}-report.json`,JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}
