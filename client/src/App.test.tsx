import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AppRoutes } from './App';

describe('Public application routing', () => {
  it('offers a working route home from an unknown URL', async () => {
    render(<MemoryRouter initialEntries={['/trang-khong-ton-tai']}><AppRoutes /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: /Có lẽ bạn đang tìm/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: /^Về trang chủ$/i }));
    expect(await screen.findByRole('heading', { name: /Dành chỗ cho/i })).toBeInTheDocument();
  });

  it.each(['/#%', '/gioi-thieu#%E0%A4%A'])('keeps the page usable for malformed fragment %s', (path) => {
    render(<MemoryRouter initialEntries={[path]}><AppRoutes /></MemoryRouter>);
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Điều hướng chính' })).toBeInTheDocument();
  });

  it('opens and closes mobile navigation with an accessible button', () => {
    render(<MemoryRouter><AppRoutes /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Mở điều hướng' }));
    expect(screen.getByRole('button', { name: 'Đóng điều hướng' })).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Mở điều hướng' })).toHaveAttribute('aria-expanded', 'false');
  });
});
