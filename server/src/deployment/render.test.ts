import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll,beforeAll,describe,expect,it,vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import { parseEnvironment } from '../validators/environment.js';
import { sessionCookiePolicy } from '../modules/session/session.config.js';

vi.mock('../config/prisma.js',()=>({getPrismaClient:()=>{throw new Error('DATABASE_ACCESS_FORBIDDEN_IN_CONFIG_TEST');},disconnectDatabase:vi.fn()}));
let createApp:typeof import('../app.js')['createApp'];
beforeAll(async()=>{
  vi.stubEnv('WEB_ORIGIN','https://frontend.example.invalid');vi.stubEnv('TRUST_PROXY_HOPS','1');vi.stubEnv('SESSION_COOKIE_SECURE','true');vi.stubEnv('SESSION_COOKIE_SAME_SITE','none');
  vi.stubEnv('JWT_ACCESS_SECRET',Buffer.alloc(32,1).toString('base64'));vi.stubEnv('REFRESH_TOKEN_HMAC_SECRET',Buffer.alloc(32,2).toString('base64'));
  ({createApp}=await import('../app.js'));
});
afterAll(()=>vi.unstubAllEnvs());
describe('Render deployment configuration (no SQL writes or provider calls)',()=>{
  it('prefers platform PORT over API_PORT',()=>{expect(parseEnvironment({PORT:'10000',API_PORT:'3000'}).API_PORT).toBe(10000);});
  it('binds production to all interfaces while preserving local defaults',()=>{expect(parseEnvironment({NODE_ENV:'production',WEB_ORIGIN:'https://frontend.example.invalid',DB_TRUST_SERVER_CERTIFICATE:'false',API_HOST:'127.0.0.1'}).API_HOST).toBe('0.0.0.0');expect(parseEnvironment({}).API_HOST).toBe('127.0.0.1');expect(parseEnvironment({API_PORT:'3030'}).API_PORT).toBe(3030);});
  it.each(['','bad','65536'])('fails closed for invalid PORT %s',PORT=>{expect(()=>parseEnvironment({PORT})).toThrow('API_PORT');});
  it.each(['-1','6','true'])('rejects unbounded/invalid proxy hops %s',TRUST_PROXY_HOPS=>{expect(()=>parseEnvironment({TRUST_PROXY_HOPS})).toThrow('TRUST_PROXY_HOPS');});
  it('keeps local Lax default and requires Secure for cross-site cookies',()=>{expect(sessionCookiePolicy({}).sameSite).toBe('lax');expect(sessionCookiePolicy({SESSION_COOKIE_SECURE:'true',SESSION_COOKIE_SAME_SITE:'none'}).sameSite).toBe('none');expect(()=>sessionCookiePolicy({SESSION_COOKIE_SAME_SITE:'none'})).toThrow();expect(()=>sessionCookiePolicy({SESSION_COOKIE_SAME_SITE:'strict'})).toThrow();});
  it('uses repository root/server-only build and never migrates/seeds in start/build hooks',()=>{
    const root=fileURLToPath(new URL('../../../',import.meta.url));const pkg=JSON.parse(fs.readFileSync(`${root}package.json`,'utf8')) as {scripts:Record<string,string>};const blueprint=fs.readFileSync(`${root}render.yaml`,'utf8');
    expect(blueprint).toContain('buildCommand: npm ci --include=dev && npm run build:render');expect(blueprint).not.toMatch(/rootDir:\s*server/);expect(blueprint).toContain('autoDeployTrigger: off');expect(blueprint).toContain('healthCheckPath: /api/v1/health/ready');
    for(const key of ['postinstall','db:generate','build:render','start:render'])expect(pkg.scripts[key]).not.toMatch(/migrate|seed|db push|\.exe|powershell/i);
    expect(pkg.scripts['build:render']).toContain('--workspace @maison-doree/server');
  });
  it('health and missing-login API operate without SQL in test harness',async()=>{const app=createApp({logging:false,readinessProbe:async()=>{}});expect((await request(app).get('/api/v1/health/ready')).status).toBe(200);expect((await request(app).get('/api/v1/restaurant-config')).status).toBe(401);});
  it('CORS is exact-origin and credential-enabled, hostile origin rejected',async()=>{const app=createApp({logging:false});const good=await request(app).options('/api/v1/auth/refresh').set('Origin','https://frontend.example.invalid').set('Access-Control-Request-Method','POST');expect(good.headers['access-control-allow-origin']).toBe('https://frontend.example.invalid');expect(good.headers['access-control-allow-credentials']).toBe('true');expect((await request(app).get('/api/v1/health').set('Origin','https://attacker.example.invalid')).status).toBe(403);});
  it('CSRF cookie uses Secure/HttpOnly/None and refuses requests without matching proof',async()=>{const app=createApp({logging:false}),r=await request(app).get('/api/v1/auth/csrf').set('Origin','https://frontend.example.invalid');expect(r.status).toBe(200);const cookies=r.headers['set-cookie'] as unknown as string[];expect(cookies.some(c=>c.startsWith('md_csrf=')&&c.includes('SameSite=None')&&c.includes('Secure')&&c.includes('HttpOnly')&&c.includes('Path=/api/v1'))).toBe(true);expect((await request(app).post('/api/v1/auth/refresh').set('Origin','https://frontend.example.invalid').send({})).status).toBe(403);});
  it('keeps OAuth binding Lax while refresh cookie uses cross-site policy',async()=>{const {setBrowserCookie,OAUTH_COOKIE,REFRESH_COOKIE}=await import('../modules/session/session.http.js');const app=express();app.get('/',(_req,res)=>{setBrowserCookie(res,OAUTH_COOKIE,'synthetic',10000);setBrowserCookie(res,REFRESH_COOKIE,'synthetic',10000);res.json({ok:true});});const response=await request(app).get('/');const cookies=response.headers['set-cookie'] as unknown as string[];expect(cookies.some(c=>c.startsWith('md_oauth=')&&c.includes('SameSite=Lax')&&c.includes('Secure'))).toBe(true);expect(cookies.some(c=>c.startsWith('md_refresh=')&&c.includes('SameSite=None')&&c.includes('HttpOnly'))).toBe(true);});
  it('trusts only the configured proxy hop, not arbitrary leftmost IP',async()=>{const actual=createApp({logging:false});const app=express();app.set('trust proxy',actual.get('trust proxy'));app.get('/',(req,res)=>res.json({ip:req.ip}));const response=await request(app).get('/').set('X-Forwarded-For','192.0.2.1, 198.51.100.2');expect(response.body.ip).toBe('198.51.100.2');
  });
});
