import type { readMailjetConfig } from './messaging.config.js';
import type { OtpDeliveryMessage } from './otp-provider.js';
import { SafeDeliveryError } from './delivery-error.js';

export const MAILJET_SEND_URL='https://api.mailjet.com/v3.1/send';
export const MAILJET_TIMEOUT_MS=20000;
export const mailjetAuthorization=(config:ReturnType<typeof readMailjetConfig>)=>`Basic ${Buffer.from(`${config.apiKey}:${config.secretKey}`,'utf8').toString('base64')}`;
export async function readMailjetJson(response:Response):Promise<unknown>{
  const reader=response.body?.getReader();if(!reader)throw new SafeDeliveryError('MAILJET_RESPONSE_INVALID');
  const chunks:Uint8Array[]=[];let bytes=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>65536){await reader.cancel();throw new SafeDeliveryError('MAILJET_RESPONSE_INVALID');}chunks.push(value);}
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  }catch{throw new SafeDeliveryError('MAILJET_RESPONSE_INVALID');}finally{reader.releaseLock();}
}
export function assertMailjetAccepted(body:unknown,destination:string){
  const record=body as {Messages?:Array<{Status?:unknown;Errors?:unknown;To?:Array<{Email?:unknown;MessageUUID?:unknown;MessageID?:unknown}>}>;ErrorMessage?:unknown};
  const rows=record?.Messages,message=Array.isArray(rows)&&rows.length===1?rows[0]:undefined,to=Array.isArray(message?.To)&&message.To.length===1?message.To[0]:undefined;
  if(message?.Status==='error')throw new SafeDeliveryError('MAILJET_REJECTED');
  if(!message||message.Status!=='success'||record.ErrorMessage||(message.Errors!==undefined&&(!Array.isArray(message.Errors)||message.Errors.length))||!to||typeof to.Email!=='string'||to.Email.toLowerCase()!==destination.toLowerCase()
    ||typeof to.MessageUUID!=='string'||!/^[A-Za-z0-9-]{1,100}$/.test(to.MessageUUID)
    ||!((typeof to.MessageID==='number'&&Number.isInteger(to.MessageID)&&to.MessageID>0)||(typeof to.MessageID==='string'&&/^[1-9]\d*$/.test(to.MessageID))))throw new SafeDeliveryError('MAILJET_RESPONSE_INVALID');
  // MessageID can exceed JS safe integers. Do not round-trip/log it; UUID presence rejects SandboxMode receipts.
}
export async function sendMailjetOtp(config:ReturnType<typeof readMailjetConfig>,message:OtpDeliveryMessage,content:{subject:string;text:string;html:string}){
  if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(message.outboxId)||!Number.isFinite(message.expiresAt.getTime())||message.expiresAt<=new Date())throw new SafeDeliveryError('OTP_ENVELOPE_INVALID');
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
  try{
    const sending=(async()=>{
      const response=await fetch(MAILJET_SEND_URL,{method:'POST',redirect:'error',signal:controller.signal,
        headers:{Authorization:mailjetAuthorization(config),'Content-Type':'application/json',Accept:'application/json'},
        body:JSON.stringify({Messages:[{From:{Email:config.from,Name:'Maison Dorée'},To:[{Email:message.destination}],Subject:content.subject,TextPart:content.text,HTMLPart:content.html,
          CustomID:message.outboxId,CustomCampaign:`md-otp-${message.outboxId}`,DeduplicateCampaign:true,TrackOpens:'disabled',TrackClicks:'disabled'}]})});
      if(response.status!==200){await response.body?.cancel();throw new SafeDeliveryError(response.status===401?'MAILJET_AUTH_FAILED':response.status===403?'MAILJET_SEND_FORBIDDEN':response.status===429?'MAILJET_RATE_LIMITED':response.status>=400&&response.status<500?'MAILJET_REJECTED':'MAILJET_SEND_FAILED',response.status);}
      const body=await readMailjetJson(response);assertMailjetAccepted(body,message.destination);
    })();
    const timeout=new Promise<never>((_resolve,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new SafeDeliveryError('MAILJET_TIMEOUT'));},MAILJET_TIMEOUT_MS);});
    await Promise.race([sending,timeout]);
  }catch(error){if(error instanceof SafeDeliveryError)throw error;throw new SafeDeliveryError(controller.signal.aborted?'MAILJET_TIMEOUT':'MAILJET_SEND_FAILED');}
  finally{if(timer)clearTimeout(timer);}
}
