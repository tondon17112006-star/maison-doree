import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root=new URL('../',import.meta.url),target=new URL('.env.render',root);
if(fs.existsSync(target)){console.error('RENDER_ENV_ALREADY_EXISTS: kept unchanged.');process.exitCode=2;}
else{
  let body=fs.readFileSync(new URL('.env.render.example',root),'utf8').replace(/\r\n/g,'\n');
  body=body.replace(/^# Render dashboard.*$/m,'# PRIVATE Render configuration: contains secrets. Never commit or upload this file.');
  for(const key of ['JWT_ACCESS_SECRET','REFRESH_TOKEN_HMAC_SECRET','AUTH_OTP_HMAC_KEY','AUTH_VERIFICATION_TOKEN_KEY','OUTBOX_ENCRYPTION_KEY'])body=body.replace(`${key}=\n`,`${key}=${randomBytes(32).toString('base64')}\n`);
  fs.writeFileSync(target,body,{flag:'wx',mode:0o600});
  console.log(`RENDER_ENV_CREATED: ${fileURLToPath(target)}; five independent keys saved privately. No secrets displayed. Fill DB credentials, frontend origin and provider settings manually; never upload or commit this file.`);
}
