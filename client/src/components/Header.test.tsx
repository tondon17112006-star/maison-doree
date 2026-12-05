import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { Header } from './Header';

describe('Navigation keyboard focus regression', () => {
  it('returns focus to the menu toggle when Escape closes a focused menu', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><Header /></MemoryRouter>);
    const toggle = screen.getByRole('button', { name: 'Mở điều hướng' });
    await user.click(toggle);
    screen.getByRole('link', { name: 'Câu chuyện Maison' }).focus();
    await user.keyboard('{Escape}');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveFocus();
  });

  it('does not steal focus from a separate control when closing the menu', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><Header /><button type="button">Điều khiển ngoài menu</button></MemoryRouter>);
    const toggle = screen.getByRole('button', { name: 'Mở điều hướng' });
    await user.click(toggle);
    const outside = screen.getByRole('button', { name: 'Điều khiển ngoài menu' });
    outside.focus();
    await user.keyboard('{Escape}');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(outside).toHaveFocus();
  });
});
