import { render,screen } from '@testing-library/react';
import { QueryClient,QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter,Route,Routes } from 'react-router-dom';
import { beforeEach,describe,expect,it,vi } from 'vitest';
import { OrderDetailPage } from './OrderPages';
import { getFoodOrder } from '../services/orders';
vi.mock('../services/orders',async()=>({...await vi.importActual('../services/orders'),getFoodOrder:vi.fn()}));
vi.mock('../components/CashPanel',()=>({CashPanel:()=>null,CheckoutPaymentMethods:()=>null}));
vi.mock('../hooks/useSession',()=>({useSession:()=>({user:{roleCode:'STAFF'}})}));
const row={id:'723936b4-febd-4da4-841e-8c3c3e21f540',code:'QA8',type:'TAKEAWAY' as const,status:'PENDING',paymentStatus:'PAID',contactName:'QA test',contactPhone:'+84901234567',deliveryAddress:null,deliveryNote:null,requestedReadyAt:null,reservationId:null,tableId:null,promotionCode:null,version:1,createdAt:'2026-11-30T06:00:00Z',currency:'VND',subtotal:'150000',discountAmount:'0',taxAmount:'0',serviceFeeAmount:'0',deliveryFeeAmount:'0',totalAmount:'150000',items:[],histories:[]};
function show(){const cache=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}});return render(<QueryClientProvider client={cache}><MemoryRouter initialEntries={[`/order/${row.id}`]}><Routes><Route path="/order/:id" element={<OrderDetailPage staff/>}/></Routes></MemoryRouter></QueryClientProvider>);}
beforeEach(()=>{vi.mocked(getFoodOrder).mockResolvedValue(row);});
describe('CASH order cancellation UX',()=>{
 it('paid order shows reconciliation guidance instead of a cancellation action',async()=>{show();expect(await screen.findByText('Đơn đã có khoản thu hoặc cần đối soát. Liên hệ quản lý trước khi hủy.')).toBeVisible();expect(screen.queryByRole('button',{name:'Hủy đơn hàng'})).not.toBeInTheDocument();});
 it('unpaid order retains normal cancel flow',async()=>{vi.mocked(getFoodOrder).mockResolvedValue({...row,paymentStatus:'UNPAID'});show();expect(await screen.findByRole('button',{name:'Hủy đơn hàng'})).toBeVisible();});
});
