import { Router } from 'express';
import type { Response } from 'express';
import { AppError } from '../../middlewares/error-handler.js';
import { databaseUnavailableError } from '../../services/database-error.js';
import { prismaCatalogRepository } from './catalog.repository.js';
import type { CatalogRepository, Page } from './catalog.types.js';
import { categoryQuerySchema, diningAreaQuerySchema, menuQuerySchema, menuSlugSchema, restaurantTableQuerySchema } from './catalog.validators.js';

interface CatalogRouterOptions {
  repository?: CatalogRepository;
}

async function readDatabase<T>(query: () => Promise<T>): Promise<T> {
  try {
    return await query();
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw databaseUnavailableError(error);
  }
}

function pageResponse<T>(response: Response, result: Page<T>, query: { page: number; pageSize: number }): void {
  response.json({
    data: result.data,
    meta: { requestId: response.locals.requestId as string, page: query.page, pageSize: query.pageSize, total: result.total, totalPages: Math.ceil(result.total / query.pageSize) },
  });
}

export function createCatalogRouter(options: CatalogRouterOptions = {}): Router {
  const repository = options.repository ?? prismaCatalogRepository;
  const router = Router();

  router.get('/categories', async (request, response) => {
    const query = categoryQuerySchema.parse(request.query);
    pageResponse(response, await readDatabase(() => repository.categories(query)), query);
  });

  router.get('/menu-items', async (request, response) => {
    const query = menuQuerySchema.parse(request.query);
    pageResponse(response, await readDatabase(() => repository.menuItems(query)), query);
  });

  router.get('/menu-items/:slug', async (request, response) => {
    const { slug } = menuSlugSchema.parse(request.params);
    // Detail requests accept no unimplemented switches or privileged fields.
    categoryQuerySchema.pick({}).parse(request.query);
    const item = await readDatabase(() => repository.menuItemBySlug(slug));
    if (!item) throw new AppError(404, 'MENU_ITEM_NOT_FOUND', 'Không tìm thấy món ăn.');
    response.json({ data: item, meta: { requestId: response.locals.requestId as string } });
  });

  router.get('/dining-areas', async (request, response) => {
    const query = diningAreaQuerySchema.parse(request.query);
    pageResponse(response, await readDatabase(() => repository.diningAreas(query)), query);
  });

  router.get('/restaurant-tables', async (request, response) => {
    const query = restaurantTableQuerySchema.parse(request.query);
    pageResponse(response, await readDatabase(() => repository.restaurantTables(query)), query);
  });

  return router;
}
