import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { errorHandler } from '../../middlewares/error-handler.js';
import { requestContext } from '../../middlewares/request-context.js';
import { createCatalogRouter } from './catalog.routes.js';
import type { CatalogRepository, MenuItemDetailDto } from './catalog.types.js';

function repository(): CatalogRepository {
  return {
    categories: vi.fn(async () => ({ data: [], total: 0 })),
    menuItems: vi.fn(async () => ({ data: [], total: 0 })),
    menuItemBySlug: vi.fn(async () => null),
    diningAreas: vi.fn(async () => ({ data: [], total: 0 })),
    restaurantTables: vi.fn(async () => ({ data: [], total: 0 })),
  };
}

function app(repo: CatalogRepository) {
  const application = express();
  application.use(requestContext);
  application.use('/api/v1', createCatalogRouter({ repository: repo }));
  application.use(errorHandler);
  return application;
}

describe('Catalog HTTP contracts (injected repositories, not SQL integration evidence)', () => {
  it.each(['/categories', '/menu-items', '/dining-areas', '/restaurant-tables'])('returns an honest empty page for %s', async (route) => {
    const response = await request(app(repository())).get(`/api/v1${route}`);
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.meta).toMatchObject({ page: 1, pageSize: 20, total: 0, totalPages: 0 });
    expect(response.body.meta.requestId).toBe(response.headers['x-request-id']);
  });

  it('preserves combined filters, exact VND strings and pagination', async () => {
    const repo = repository();
    const response = await request(app(repo)).get('/api/v1/menu-items')
      .query({ q: '  Bò  ', categorySlug: 'mon-au', cuisineType: 'EUROPEAN', minPrice: '100000', maxPrice: '999999999999999999', isAvailable: 'false', sort: 'price_desc', page: 2, pageSize: 10 });
    expect(response.status).toBe(200);
    expect(repo.menuItems).toHaveBeenCalledWith({ q: 'Bò', categorySlug: 'mon-au', cuisineType: 'EUROPEAN', minPrice: '100000', maxPrice: '999999999999999999', isAvailable: false, sort: 'price_desc', page: 2, pageSize: 10 });
    expect(response.body.meta).toMatchObject({ page: 2, pageSize: 10 });
  });

  it.each([
    '?page=0', '?page=oops', '?pageSize=101', '?minPrice=-1', '?minPrice=1.5',
    '?minPrice=200&maxPrice=100', '?isAvailable=yes', '?sort=DROP_TABLE', '?includeUsers=true',
    '?categoryId=not-a-uuid', '?q=' + 'a'.repeat(101), '?maxPrice=1000000000000000000',
  ])('rejects invalid or unimplemented query %s before querying SQL', async (query) => {
    const repo = repository();
    const response = await request(app(repo)).get(`/api/v1/menu-items${query}`);
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(repo.menuItems).not.toHaveBeenCalled();
  });

  it('rejects invalid capacity filters and repeated query fields', async () => {
    const repo = repository();
    const invalidCapacity = await request(app(repo)).get('/api/v1/restaurant-tables?minCapacity=0');
    const repeated = await request(app(repo)).get('/api/v1/categories?page=1&page=2');
    expect(invalidCapacity.status).toBe(400);
    expect(repeated.status).toBe(400);
    expect(repo.restaurantTables).not.toHaveBeenCalled();
    expect(repo.categories).not.toHaveBeenCalled();
  });

  it('returns a safe 404 for a missing or archived dish', async () => {
    const repo = repository();
    const response = await request(app(repo)).get('/api/v1/menu-items/mon-khong-con');
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('MENU_ITEM_NOT_FOUND');
    expect(repo.menuItemBySlug).toHaveBeenCalledWith('mon-khong-con');
  });

  it('returns detail money as a string and clearly identifies demonstration data', async () => {
    const repo = repository();
    const item: MenuItemDetailDto = {
      id: '11111111-1111-4111-8111-111111111111', categoryId: '22222222-2222-4222-8222-222222222222',
      slug: 'bo-ap-chao-demo', name: 'Bò áp chảo (dữ liệu demo)', description: 'Fixture kiểm tra hợp đồng.',
      ingredients: 'Bò', cuisineType: 'EUROPEAN', price: '185000', imageUrl: '/images/demo-dish.svg',
      isAvailable: true, isFeatured: false, isDemo: true,
      category: { id: '22222222-2222-4222-8222-222222222222', slug: 'mon-au', name: 'Món Âu' }, images: [],
    };
    repo.menuItemBySlug = vi.fn(async () => item);
    const response = await request(app(repo)).get('/api/v1/menu-items/bo-ap-chao-demo');
    expect(response.status).toBe(200);
    expect(response.body.data.price).toBe('185000');
    expect(response.body.data.isDemo).toBe(true);
    expect(response.body.data).not.toHaveProperty('passwordHash');
  });

  it('converts database failure to HTTP 503 without exposing driver messages or credentials', async () => {
    const repo = repository();
    repo.menuItems = vi.fn(async () => { throw { code: 'ELOGIN', message: 'password=private-fixture; SELECT secret FROM Users', originalError: { number: 18456 } }; });
    const response = await request(app(repo)).get('/api/v1/menu-items');
    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('DATABASE_UNAVAILABLE');
    expect(response.body.error.driverCode).toBe('ELOGIN');
    expect(response.text).not.toContain('private-fixture');
    expect(response.text).not.toContain('SELECT secret');
    expect(response.body.data).toBeUndefined();
  });

  it('does not implement advanced catalog writes in this stage', async () => {
    const response = await request(app(repository())).post('/api/v1/menu-items').send({ name: 'unexpected write' });
    expect(response.status).toBe(404);
  });
});
