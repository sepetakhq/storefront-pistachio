import { act, cleanup, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

const seen = vi.hoisted(() => ({ mounts: 0 }));
const config = { brand: { sections: {} }, tenant: { slug: 'toko' } };
vi.mock('@sepetakhq/storefront-kit/config/ConfigProvider', () => ({ useConfig: () => config }));
vi.mock('@sepetakhq/storefront-kit/rental/RentalBooking', async () => {
  const { useState } = await import('react');
  return {
    RentalBooking: (props) => {
      const [mount] = useState(() => ++seen.mounts);
      return <div data-testid="booking" data-mount={mount} data-shop={props.shop} data-product={props.product ?? ''} data-outlet={props.outlet ?? ''} />;
    },
  };
});

const SewaRoute = (await import('./SewaRoute.jsx')).default;

afterEach(cleanup);

function setup(url, sections = {}) {
  config.brand = { ...config.brand, sections };
  const router = createMemoryRouter([{ path: '/sewa', element: <SewaRoute /> }], { initialEntries: [url] });
  render(<RouterProvider router={router} />);
  return router;
}

describe('SewaRoute', () => {
  it('titles the page with the shop’s rentals heading', async () => {
    setup('/sewa', { rentals_title: 'Sewa kamera' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Sewa kamera');
    expect((await screen.findByTestId('booking')).dataset.shop).toBe('toko');
  });

  it('hands ?p and ?o to the booking, and a new search remounts it', async () => {
    const router = setup('/sewa?p=kamera&o=out-1');
    const first = await screen.findByTestId('booking');
    expect(first.dataset.product).toBe('kamera');
    expect(first.dataset.outlet).toBe('out-1');

    await act(() => router.navigate('/sewa?p=ps5'));
    const next = await screen.findByTestId('booking');
    expect(next.dataset.product).toBe('ps5');
    expect(next.dataset.outlet).toBe('');
    expect(Number(next.dataset.mount)).toBeGreaterThan(Number(first.dataset.mount));
  });
});
