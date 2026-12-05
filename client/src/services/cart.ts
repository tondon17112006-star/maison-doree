import { useEffect,useSyncExternalStore } from 'react';
import { z } from 'zod';
import { useSession } from '../hooks/useSession';
const line=z.object({menuItemId:z.uuid(),quantity:z.number().int().min(1).max(100),note:z.string().max(1000).optional()}).strict();
export type CartLine=z.infer<typeof line>;
const cartSchema=z.array(line).max(100).refine(a=>new Set(a.map(v=>v.menuItemId)).size===a.length);
let owner='guest',state:CartLine[]=read('guest');const listeners=new Set<()=>void>();
function read(key:string):CartLine[]{try{const result=cartSchema.safeParse(JSON.parse(sessionStorage.getItem(`md.cart.${key}`)??'[]'));return result.success?result.data:[];}catch{return[];}}
function update(next:CartLine[]){state=cartSchema.parse(next);try{sessionStorage.setItem(`md.cart.${owner}`,JSON.stringify(state));}catch{/* In-memory cart remains usable. */}for(const listener of listeners)listener();}
export function switchCartOwner(key:string){if(owner===key)return;owner=key;state=read(key);if(key!=='guest'){const guest=read('guest');for(const i of guest){const old=state.find(v=>v.menuItemId===i.menuItemId);if(old)old.quantity=Math.min(100,old.quantity+i.quantity);else if(state.length<100)state.push(i);}try{sessionStorage.removeItem('md.cart.guest');}catch{/* no persistent browser storage */}}update([...state]);}
export function CartLifecycle(){const {user}=useSession();useEffect(()=>{switchCartOwner(user?.roleCode==='CUSTOMER'?user.id:'guest');},[user?.id,user?.roleCode]);return null;}
export function useCart(){return useSyncExternalStore(listener=>{listeners.add(listener);return()=>{listeners.delete(listener);};},()=>state);}
export function addToCart(menuItemId:string){const current=state.find(i=>i.menuItemId===menuItemId);if(current&&current.quantity>=100)throw new Error('Giới hạn giỏ hàng');update(current?state.map(i=>i.menuItemId===menuItemId?{...i,quantity:i.quantity+1}:i):[...state,{menuItemId,quantity:1}]);}
export function editCart(menuItemId:string,quantity:number,note?:string){if(quantity===0){update(state.filter(i=>i.menuItemId!==menuItemId));return;}update(state.map(i=>i.menuItemId===menuItemId?{menuItemId,quantity,...(note?{note}:{})}:i));}
export function emptyCart(){update([]);}
export function consumeCart(submitted:CartLine[]){update(state.flatMap(i=>{const sent=submitted.find(s=>s.menuItemId===i.menuItemId&&s.note===i.note);return !sent?[i]:i.quantity>sent.quantity?[{...i,quantity:i.quantity-sent.quantity}]:[];}));}
export function checkoutIntentKey(){const key=`md.checkout.${owner}`;try{const old=JSON.parse(sessionStorage.getItem(key)??'null') as {id?:unknown;at?:unknown}|null;if(old&&typeof old.id==='string'&&z.uuid().safeParse(old.id).success&&typeof old.at==='number'){if(Date.now()-old.at>48*3600000)throw new CheckoutIntentError('Yêu cầu cũ quá 48 giờ. Kiểm tra lịch sử đơn trước khi bắt đầu đơn mới.');return old.id;}const id=crypto.randomUUID();sessionStorage.setItem(key,JSON.stringify({id,at:Date.now()}));return id;}catch(e){if(e instanceof CheckoutIntentError)throw e;return memoryKey??=crypto.randomUUID();}}
let memoryKey:string|null=null;
export class CheckoutIntentError extends Error{}
export function finishCheckoutIntent(){try{sessionStorage.removeItem(`md.checkout.${owner}`);}catch{/* in-memory fallback */}memoryKey=null;}
