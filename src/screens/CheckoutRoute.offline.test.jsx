import { QueryClientProvider, onlineManager } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@sepetakhq/storefront-kit/api/client';
import { createQueryClient } from '@sepetakhq/storefront-kit/api/queryClient';

// The internet gone at each step of paying: the buyer is told at once, what
// they typed stays, and nothing goes by itself once it is back.

// This store's own words: the form's button, the review's, and the code's.
const WORDS = { form: 'Buat pesanan', place: 'Buat pesanan', send: 'Kirim kode verifikasi', edit: 'Ubah pesanan', resend: /^Kirim ulang/, close: /^Batal/ };
const CUT = 'Koneksi terputus. Periksa internetmu, lalu coba lagi.';

const api = vi.hoisted(() => ({ createDraft: vi.fn(), sendCheckoutCode: vi.fn(), verifyCheckoutCode: vi.fn() }));
const clear = vi.hoisted(() => vi.fn());
// No wait between codes here: the ladder has its own tests in the kit.
vi.mock('@sepetakhq/storefront-kit/checkout/otpCooldown', async (real) => ({ ...(await real()), recordSend: () => ({ nextAllowedAt: new Date(0).toISOString() }) }));
vi.mock('@sepetakhq/storefront-kit/api/endpoints', async (real) => ({ ...(await real()), ...api }));
vi.mock('@sepetakhq/storefront-kit/cart/CartProvider', () => ({
  useCart: () => ({ items: [{ productId: 'p1', qty: 1 }], count: 1, isEmpty: false, clear }),
}));
const product = { id: 'p1', slug: 'roti', name: 'Roti', price: 20000, images: [] };
vi.mock('@sepetakhq/storefront-kit/cart/useCartLines', () => ({
  useCartLines: () => ({ lines: [{ key: 'p1', item: { productId: 'p1', qty: 1 }, product, limits: { unit: 'pcs' }, label: '', price: 20000, lineTotal: 20000 }], subtotal: 20000, isLoading: false, hasBlockers: false, preorderLeadDays: 0 }),
}));
vi.mock('@sepetakhq/storefront-kit/config/ConfigProvider', () => ({
  useConfig: () => ({
    brand: { name: 'Toko Uji' }, couriers: [{ code: 'jne', name: 'JNE', cost: 10000 }], paymentMethods: [{ code: 'QRIS', name: 'QRIS', label: 'QRIS' }],
    contactChannel: 'email', freeShipping: false, freeShippingMin: 0, liveShipping: false,
  }),
}));

const { default: CheckoutRoute } = await import('./CheckoutRoute.jsx');

const draft = (over) => ({
  draft_id: 'd1', expires_at: new Date(Date.now() + 1.8e6).toISOString(), otp_required: true, contact: { channel: 'email', masked: 'u***@contoh.id' },
  lines: [{ product_id: 'p1', name: 'Roti', qty: 1, unit_price: 20000, line_total: 20000 }],
  subtotal: 20000, shipping_cost: 10000, shipping_discount: 0, discount_total: 0, payment_fee: 0, unique_code: 0, total: 30000,
  customer_name: 'Budi', address: 'Jalan Uji 12', city: 'Bandung', phone: '6281234567890', courier_code: 'jne', payment_method: 'QRIS', ...over,
});
const cut = () => Promise.reject(new ApiError(0, 'network', CUT));
const button = (name) => screen.getAllByRole('button', { name }).at(-1);
const offline = (on) => act(() => onlineManager.setOnline(!on));

async function review(over) {
  api.createDraft.mockResolvedValueOnce(draft(over));
  const client = createQueryClient();
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/checkout']}>
        <Routes>
          <Route path="/checkout" element={<CheckoutRoute />} />
          <Route path="/pesanan/:token" element={<p>order page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const type = (name, value) => fireEvent.change(document.querySelector(`[name="${name}"]`), { target: { name, value } });
  type('customer_name', 'Budi');
  type('phone', '081234567890');
  type('contact', 'uji@contoh.id');
  type('address', 'Jalan Uji 12');
  type('city', 'Bandung');
}

beforeEach(() => {
  window.scrollTo = () => {};
  Object.values(api).forEach((f) => f.mockReset());
  clear.mockReset();
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  onlineManager.setOnline(true);
  cleanup();
});

describe('paying with no internet', () => {
  it('the order form: says so, keeps what was typed, and sends nothing later', async () => {
    await review();
    api.createDraft.mockReset().mockImplementation(cut);
    offline(true);
    fireEvent.click(button(WORDS.form));
    expect(await screen.findByText(CUT)).toBeTruthy();
    expect(document.querySelector('[name="address"]').value).toBe('Jalan Uji 12');
    expect(button(WORDS.form).disabled).toBe(false);
    offline(false);
    await new Promise((r) => setTimeout(r, 30));
    expect(api.createDraft).toHaveBeenCalledTimes(1);
  });

  it('a buyer who needs no code: the failed order is said on the page', async () => {
    await review({ otp_required: false });
    fireEvent.click(button(WORDS.form));
    await waitFor(() => expect(document.querySelector('[name="address"]')).toBeNull());
    api.verifyCheckoutCode.mockImplementation(cut);
    offline(true);
    fireEvent.click(button(WORDS.place));
    expect(await screen.findByText(CUT)).toBeTruthy();
    offline(false);
    await new Promise((r) => setTimeout(r, 30));
    expect(api.verifyCheckoutCode).toHaveBeenCalledTimes(1);
  });

  it('the code: a failed send is on the page, a failed check in the code window', async () => {
    await review();
    fireEvent.click(button(WORDS.form));
    await waitFor(() => expect(document.querySelector('[name="address"]')).toBeNull());
    api.sendCheckoutCode.mockImplementationOnce(cut);
    offline(true);
    fireEvent.click(button(WORDS.send));
    expect(await screen.findByText(CUT)).toBeTruthy();
    offline(false);
    await new Promise((r) => setTimeout(r, 30));
    expect(api.sendCheckoutCode).toHaveBeenCalledTimes(1);

    api.sendCheckoutCode.mockResolvedValueOnce({ channel: 'email', masked: 'u***@contoh.id', expires_in_seconds: 300 });
    fireEvent.click(button(WORDS.send));
    const dialog = await screen.findByRole('dialog');
    api.verifyCheckoutCode.mockImplementation(cut);
    fireEvent.change(dialog.querySelector('input'), { target: { value: '123456' } });
    offline(true);
    fireEvent.keyDown(dialog.querySelector('input'), { key: 'Enter' });
    await waitFor(() => expect(dialog.textContent).toContain(CUT));
    offline(false);
    await new Promise((r) => setTimeout(r, 30));
    expect(api.verifyCheckoutCode).toHaveBeenCalledTimes(1);
  });

  // The window open on a code just sent.
  async function codeWindow(over) {
    await review(over);
    fireEvent.click(button(WORDS.form));
    await waitFor(() => expect(document.querySelector('[name="address"]')).toBeNull());
    api.sendCheckoutCode.mockResolvedValueOnce({ channel: 'email', masked: 'u***@contoh.id', expires_in_seconds: 300 });
    fireEvent.click(button(WORDS.send));
    return screen.findByRole('dialog');
  }
  const enter = (dialog) => {
    fireEvent.change(dialog.querySelector('input'), { target: { value: '123456' } });
    fireEvent.keyDown(dialog.querySelector('input'), { key: 'Enter' });
  };

  it('a new code that was not sent, or has to wait, is said in the window, not behind it', async () => {
    const dialog = await codeWindow();
    api.sendCheckoutCode.mockImplementationOnce(cut);
    fireEvent.click(button(WORDS.resend));
    await waitFor(() => expect(dialog.textContent).toContain(CUT));
    const wait = Object.assign(new ApiError(429, 'rate_limited', 'Coba lagi dalam 4 menit.'), { retryAfter: 240 });
    api.sendCheckoutCode.mockImplementationOnce(() => Promise.reject(wait));
    fireEvent.click(button(WORDS.resend));
    await waitFor(() => expect(dialog.textContent).toContain('Coba lagi dalam 4 menit.'));
    expect(dialog.textContent).not.toContain(CUT);
    expect(screen.queryAllByRole('button', { name: WORDS.resend }).filter((b) => !b.disabled)).toEqual([]);
  });

  it('a check that fails after the window was closed is said on the page', async () => {
    const dialog = await codeWindow();
    let fail;
    api.verifyCheckoutCode.mockImplementationOnce(() => new Promise((_ok, no) => (fail = no)));
    enter(dialog);
    await waitFor(() => expect(api.verifyCheckoutCode).toHaveBeenCalled());
    fireEvent.click(button(WORDS.close));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await act(async () => fail(new ApiError(0, 'network', CUT)));
    expect(await screen.findByText(CUT)).toBeTruthy();
  });

  it('an order on its way cannot be edited away, and lands even when the page expired meanwhile', async () => {
    await review({ otp_required: false, expires_at: new Date(Date.now() + 700).toISOString() });
    fireEvent.click(button(WORDS.form));
    await waitFor(() => expect(document.querySelector('[name="address"]')).toBeNull());
    let answer;
    api.verifyCheckoutCode.mockImplementationOnce(() => new Promise((ok) => (answer = ok)));
    fireEvent.click(button(WORDS.place));
    await waitFor(() => expect(button(WORDS.edit).disabled).toBe(true));
    // The countdown runs out and the form is back before the answer is.
    await waitFor(() => expect(document.querySelector('[name="address"]')).toBeTruthy(), { timeout: 4000 });
    await act(async () => answer({ data: { track_token: 'tok', order: { number: 'A-1', total: 30000, placed_at: '2026-12-25T00:00:00Z' }, payment: null } }));
    expect(await screen.findByText('order page')).toBeTruthy();
    expect(clear).toHaveBeenCalledTimes(1);
  });
});
