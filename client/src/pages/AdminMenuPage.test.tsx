import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { AdminMenuPage } from './AdminMenuPage';
import { adminCatalog, type AdminItem } from '../services/catalog';

vi.mock('../services/catalog', async () => { const actual = await vi.importActual<typeof import('../services/catalog')>('../services/catalog'); return { ...actual, adminCatalog: { ...actual.adminCatalog, categories: vi.fn(), items: vi.fn() } }; });
it('keeps exactly one editor when an image update increments item version', async () => {
  const category = { id: '723936b4-febd-4da4-841e-8c3c3e21f540', name: 'Món Âu', slug: 'mon-au', description: null, sortOrder: 0, version: 1, isActive: true };
  const item: AdminItem = { id: '823936b4-febd-4da4-841e-8c3c3e21f540', categoryId: category.id, category, name: 'Món fixture', slug: 'mon-fixture', description: 'Món kiểm thử', ingredients: null, cuisineType: 'FUSION', price: '120000', imageUrl: null, isAvailable: true, isFeatured: false, isDemo: false, images: [], version: 1 };
  vi.mocked(adminCatalog.categories).mockResolvedValue([category]); vi.mocked(adminCatalog.items).mockResolvedValue({ data: [item], total: 1, page: 1, pageSize: 10 });
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={cache}><MemoryRouter><AdminMenuPage /></MemoryRouter></QueryClientProvider>);
  await userEvent.click(await screen.findByRole('button', { name: 'Sửa Món fixture' }));
  expect(screen.getAllByLabelText('Giá VND')).toHaveLength(1);
  await act(async () => { cache.setQueryData(['admin-catalog', 'items', '', 1, ''], { data: [{ ...item, version: 2 }], total: 1, page: 1, pageSize: 10 }); });
  expect(screen.getAllByLabelText('Giá VND')).toHaveLength(1); expect(screen.getAllByRole('heading', { name: 'Chỉnh sửa món' })).toHaveLength(1);
});
