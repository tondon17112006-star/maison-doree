import { render,screen,waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient,QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter,Route,Routes } from 'react-router-dom';
import { beforeEach,describe,expect,it,vi } from 'vitest';
import { RestaurantConfigPage } from './RestaurantConfigPage';
import { ProtectedRoute } from '../components/ProtectedRoute';
import { useSession } from '../hooks/useSession';
import { getRestaurantConfig,saveRestaurantConfig,toVnInput,fromVnInput,type RestaurantConfig } from '../services/restaurant-config';
vi.mock('../hooks/useSession',()=>({useSession:vi.fn()}));
vi.mock('../services/restaurant-config',async()=>({...await vi.importActual('../services/restaurant-config'),getRestaurantConfig:vi.fn(),saveRestaurantConfig:vi.fn()}));
const id='a1111111-1111-4111-8111-111111111111';
const data:RestaurantConfig={revision:'a'.repeat(64),timezone:'Asia/Ho_Chi_Minh',areas:[{id,code:'GARDEN',name:'Sân vườn',description:'Không gian mở',isActive:true,sortOrder:1,version:3}],tables:[{id,code:'G01',areaId:id,capacity:4,minPartySize:1,status:'ACTIVE',version:2,codeLocked:true}],hours:Array.from({length:7},(_,dayOfWeek)=>({dayOfWeek,opensAtLocal:'11:00',closesAtLocal:'22:00',closesNextDay:false,isClosed:false})),closures:[],policy:{durationMinutes:120,bufferBeforeMinutes:0,bufferAfterMinutes:15,pendingMinutes:15,minAdvanceMinutes:60,maxAdvanceDays:30,changeCutoffMinutes:120,maxPartySize:20,idempotencyHours:48},policyLimits:{durationMinutes:[15,720]},developmentPolicy:true};
function show(){return render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}})}><MemoryRouter initialEntries={['/quan-tri/cau-hinh']}><Routes><Route element={<ProtectedRoute roles={['ADMIN']}/>}><Route path="/quan-tri/cau-hinh" element={<RestaurantConfigPage/>}/></Route><Route path="/dang-nhap" element={<p>Đăng nhập</p>}/></Routes></MemoryRouter></QueryClientProvider>);}
beforeEach(()=>{vi.clearAllMocks();vi.mocked(useSession).mockReturnValue({user:{id,roleCode:'ADMIN'},loading:false} as ReturnType<typeof useSession>);vi.mocked(getRestaurantConfig).mockResolvedValue(structuredClone(data));vi.mocked(saveRestaurantConfig).mockResolvedValue({...structuredClone(data),revision:'b'.repeat(64)});});
describe('Restaurant admin UI (frontend logic fixtures)',()=>{
  it('converts Vietnam datetimes without browser timezone dependence',()=>{expect(toVnInput('2026-12-05T04:30:00Z')).toBe('2026-12-05T11:30');expect(fromVnInput('2026-12-05T11:30')).toBe('2026-12-05T11:30:00+07:00');});
  it('shows loading and no invented settings',()=>{vi.mocked(getRestaurantConfig).mockReturnValue(new Promise(()=>{}));show();expect(screen.getByText('Đang tải cấu hình…')).toBeVisible();expect(screen.queryByText('Sân vườn')).not.toBeInTheDocument();});
  it('renders SQL response and five configuration groups without writing automatically',async()=>{show();await screen.findByText('Sân vườn');expect(screen.getByRole('navigation',{name:'Nhóm cấu hình'}).querySelectorAll('button')).toHaveLength(5);expect(saveRestaurantConfig).not.toHaveBeenCalled();});
  it('handles read error and retry',async()=>{vi.mocked(getRestaurantConfig).mockRejectedValueOnce(new Error('controlled'));show();await screen.findByRole('alert');await userEvent.click(screen.getByRole('button',{name:'Tải lại cấu hình'}));expect(await screen.findByText('Sân vườn')).toBeVisible();});
  it('sends version, revision, reason and confirmation; prevents double submit while busy',async()=>{
    let resolve!:(value:RestaurantConfig)=>void;vi.mocked(saveRestaurantConfig).mockReturnValue(new Promise(r=>{resolve=r;}));show();await userEvent.click(await screen.findByRole('button',{name:'Sửa khu vực GARDEN'}));
    await userEvent.clear(screen.getByLabelText('Tên khu vực'));await userEvent.type(screen.getByLabelText('Tên khu vực'),'Sân vườn mới');await userEvent.type(screen.getByLabelText('Lý do thay đổi'),'Sắp xếp không gian');await userEvent.click(screen.getByRole('checkbox',{name:'Tôi đã kiểm tra nội dung và ảnh hưởng đến lịch phục vụ.'}));
    await userEvent.click(screen.getByRole('button',{name:'Lưu cấu hình'}));expect(screen.getByRole('button',{name:'Đang lưu…'})).toBeDisabled();expect(saveRestaurantConfig).toHaveBeenCalledTimes(1);expect(saveRestaurantConfig).toHaveBeenCalledWith('areas',expect.objectContaining({revision:data.revision,version:3,confirmed:true,reason:'Sắp xếp không gian',values:expect.objectContaining({name:'Sân vườn mới'})}),id,undefined);
    resolve({...data,revision:'b'.repeat(64)});expect(await screen.findByText('Đã lưu cấu hình vào SQL Server.')).toBeVisible();
  });
  it('requires human confirmation and reason before allowing native form submission',async()=>{show();await screen.findByText('Sân vườn');await userEvent.click(screen.getByRole('button',{name:'Lưu cấu hình'}));expect(saveRestaurantConfig).not.toHaveBeenCalled();expect(screen.getByLabelText('Lý do thay đổi')).toBeRequired();});
  it('keeps history table code read-only and shows actual hours/policy',async()=>{
    show();await screen.findByText('Sân vườn');await userEvent.click(screen.getByRole('button',{name:'Bàn'}));await userEvent.click(screen.getByRole('button',{name:'Sửa bàn G01'}));expect(screen.getByLabelText('Mã bàn')).toHaveAttribute('readonly');expect(screen.getByLabelText('Sức chứa')).toHaveValue(4);
    await userEvent.click(screen.getByRole('button',{name:'Giờ hoạt động'}));expect(screen.getByLabelText('Mở cửa Chủ nhật')).toHaveValue('11:00');await userEvent.click(screen.getByRole('button',{name:'Chính sách đặt bàn'}));expect(screen.getByLabelText('Thời lượng dùng bàn (phút)')).toHaveValue(120);expect(saveRestaurantConfig).not.toHaveBeenCalled();
  });
  it('shows empty closures and real mutation error without success',async()=>{
    show();await screen.findByText('Sân vườn');await userEvent.click(screen.getByRole('button',{name:'Ngày nghỉ'}));expect(screen.getByText('Chưa có ngày nghỉ riêng.')).toBeVisible();await userEvent.click(screen.getByRole('button',{name:'Khu vực'}));
    vi.mocked(saveRestaurantConfig).mockRejectedValueOnce(new Error('controlled'));await userEvent.click(screen.getByRole('button',{name:'Sửa khu vực GARDEN'}));await userEvent.type(screen.getByLabelText('Lý do thay đổi'),'Lỗi kiểm thử có kiểm soát');await userEvent.click(screen.getByRole('checkbox',{name:'Tôi đã kiểm tra nội dung và ảnh hưởng đến lịch phục vụ.'}));await userEvent.click(screen.getByRole('button',{name:'Lưu cấu hình'}));expect(await screen.findByRole('alert')).toBeVisible();expect(screen.queryByText('Đã lưu cấu hình vào SQL Server.')).not.toBeInTheDocument();
  });
  it('blocks CUSTOMER before loading any configuration',async()=>{vi.mocked(useSession).mockReturnValue({user:{id,roleCode:'CUSTOMER'},loading:false} as ReturnType<typeof useSession>);show();await waitFor(()=>expect(screen.getByRole('heading',{name:'Không có quyền truy cập'})).toBeVisible());expect(getRestaurantConfig).not.toHaveBeenCalled();});
});
