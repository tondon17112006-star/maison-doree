import { beforeEach,describe,expect,it,vi } from 'vitest';
const mocks=vi.hoisted(()=>({request:vi.fn(),csrf:vi.fn()}));
vi.mock('./session',()=>({authenticatedApi:{request:mocks.request},csrfHeaders:mocks.csrf}));
const input=[{menuItemId:'723936b4-febd-4da4-841e-8c3c3e21f540',quantity:1}];
const response={data:{data:{items:[],subtotal:'0',valid:false}}};
beforeEach(()=>{vi.resetModules();vi.clearAllMocks();mocks.csrf.mockResolvedValue({'X-CSRF-Token':'controlled-ui-fixture'});mocks.request.mockResolvedValue(response);});
describe('order transport uses existing CSRF without changing Auth',()=>{
 it('reuses valid token within module requests',async()=>{const {quoteCart}=await import('./orders');await quoteCart(input);await quoteCart(input);expect(mocks.csrf).toHaveBeenCalledTimes(1);expect(mocks.request).toHaveBeenCalledTimes(2);});
 it('reacquires once on explicit pre-controller CSRF_INVALID',async()=>{mocks.request.mockRejectedValueOnce({isAxiosError:true,response:{status:403,data:{error:{code:'CSRF_INVALID'}}}});const {quoteCart}=await import('./orders');await quoteCart(input);expect(mocks.csrf).toHaveBeenCalledTimes(2);expect(mocks.request).toHaveBeenCalledTimes(2);});
 it('does not retry authorization failures',async()=>{mocks.request.mockRejectedValue({isAxiosError:true,response:{status:403,data:{error:{code:'ROLE_FORBIDDEN'}}}});const {quoteCart}=await import('./orders');await expect(quoteCart(input)).rejects.toBeDefined();expect(mocks.request).toHaveBeenCalledTimes(1);});
 it('does not blindly retry unknown network results',async()=>{mocks.request.mockRejectedValue(new Error('controlled timeout'));const {quoteCart}=await import('./orders');await expect(quoteCart(input)).rejects.toThrow('controlled timeout');expect(mocks.request).toHaveBeenCalledTimes(1);});
});
