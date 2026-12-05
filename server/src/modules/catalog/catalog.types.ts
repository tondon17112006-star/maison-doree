import type { CategoryQuery, DiningAreaQuery, MenuQuery, RestaurantTableQuery } from './catalog.validators.js';

export interface Page<T> {
  data: T[];
  total: number;
}

export interface CategoryDto {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isDemo: boolean;
}

export interface MenuItemDto {
  id: string;
  categoryId: string;
  slug: string;
  name: string;
  description: string;
  ingredients: string | null;
  cuisineType: string;
  price: string;
  imageUrl: string | null;
  isAvailable: boolean;
  isFeatured: boolean;
  isDemo: boolean;
  category: { id: string; slug: string; name: string };
}

export interface MenuItemDetailDto extends MenuItemDto {
  images: { id: string; url: string; altText: string | null; sortOrder: number; isPrimary: boolean }[];
}

export interface DiningAreaDto {
  id: string;
  code: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isDemo: boolean;
}

export interface RestaurantTableDto {
  id: string;
  code: string;
  capacity: number;
  minPartySize: number;
  status: string;
  isDemo: boolean;
  area: { id: string; code: string; name: string };
}

export interface CatalogRepository {
  categories(query: CategoryQuery): Promise<Page<CategoryDto>>;
  menuItems(query: MenuQuery): Promise<Page<MenuItemDto>>;
  menuItemBySlug(slug: string): Promise<MenuItemDetailDto | null>;
  diningAreas(query: DiningAreaQuery): Promise<Page<DiningAreaDto>>;
  restaurantTables(query: RestaurantTableQuery): Promise<Page<RestaurantTableDto>>;
}
