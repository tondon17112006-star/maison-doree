import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { DishImage } from './MenuPage';
import { AboutPage } from './AboutPage';
import { demoImageSources } from '../services/demo-images';

describe('menu imagery (UI-only evidence)', () => {
  it('uses the SQL image URL with responsive variants for bundled images', () => {
    render(<DishImage url="/images/demo-images/bo-luc-lac-1280.webp" name="Bò lúc lắc" />);
    const image = screen.getByRole('img', { name: 'Bò lúc lắc' });
    expect(image).toHaveAttribute('src', '/images/demo-images/bo-luc-lac-1280.webp');
    expect(image).toHaveAttribute('srcset', expect.stringContaining('bo-luc-lac-640.webp 640w'));
    expect(image).toHaveAttribute('width', '1280');
    expect(image).toHaveAttribute('height', '960');
  });
  it('preserves custom uploaded and external image URLs without invented variants', () => {
    const { rerender } = render(<DishImage url="https://example.com/real-food.jpg" name="Món thực tế" />);
    expect(screen.getByRole('img')).toHaveAttribute('src', 'https://example.com/real-food.jpg');
    expect(screen.getByRole('img')).not.toHaveAttribute('srcset');
    rerender(<DishImage url="/api/v1/media/menu/upload-id" name="Món thực tế" />);
    expect(screen.getByRole('img').getAttribute('src')).toContain('/api/v1/media/menu/upload-id');
    expect(screen.getByRole('img')).not.toHaveAttribute('srcset');
  });
  it('shows a stable accessible fallback after image failure and recovers on a new SQL URL', () => {
    const { rerender } = render(<DishImage url="https://example.com/missing.jpg" name="Món Maison" />);
    fireEvent.error(screen.getByRole('img'));
    expect(screen.getByRole('img', { name: 'Ảnh Món Maison chưa sẵn sàng' })).toBeVisible();
    expect(document.querySelector('img')).toBeNull();
    rerender(<DishImage url="https://example.com/new.jpg" name="Món Maison" />);
    expect(screen.getByRole('img', { name: 'Món Maison' })).toHaveAttribute('src', 'https://example.com/new.jpg');
  });
  it.each([null, undefined, '', 'javascript:alert(1)'])('handles absent/unsafe source %s without a broken image', url => {
    render(<DishImage url={url} name="Món Maison" />);
    expect(screen.getByRole('img', { name: 'Ảnh Món Maison chưa sẵn sàng' })).toBeVisible();
    expect(document.querySelector('img')).toBeNull();
  });
  it('does not rewrite unrelated local assets or unknown names', () => {
    for (const url of ['/images/demo-dish.svg', '/images/demo-images/unrelated-1280.webp', 'https://example.com/images/demo-images/bo-luc-lac-1280.webp']) expect(demoImageSources(url)).toBeUndefined();
  });
});

describe('Maison story imagery', () => {
  it('renders one eager hero, three lazy supporting photographs, honest captions and real destinations', () => {
    render(<MemoryRouter><AboutPage /></MemoryRouter>);
    const images = screen.getAllByRole('img');
    expect(images).toHaveLength(4);
    expect(images[0]).toHaveAttribute('loading', 'eager');
    expect(images[0]).toHaveAttribute('fetchpriority', 'high');
    for (const image of images.slice(1)) expect(image).toHaveAttribute('loading', 'lazy');
    for (const image of images) expect(image.getAttribute('alt')).toContain('minh họa');
    expect(screen.getByRole('link', { name: 'Khám phá thực đơn' })).toHaveAttribute('href', '/thuc-don');
    expect(screen.getByRole('link', { name: 'Khám phá & đặt bàn' })).toHaveAttribute('href', '/dat-ban');
    expect(screen.getByText(/Bộ ảnh minh họa tinh thần Maison Dorée/)).toBeVisible();
  });
  it('retains the story when a photograph cannot load', () => {
    render(<MemoryRouter><AboutPage /></MemoryRouter>);
    fireEvent.error(screen.getAllByRole('img')[0]!);
    expect(screen.getByRole('img', { name: /ảnh chưa sẵn sàng/ })).toBeVisible();
    expect(screen.getByRole('heading', { level: 1 })).toBeVisible();
    expect(screen.getAllByRole('img')).toHaveLength(4);
  });
});
