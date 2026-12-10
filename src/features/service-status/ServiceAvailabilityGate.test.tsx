import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ServiceAvailabilityGate } from './ServiceAvailabilityGate';

const active = { state: 'vpn_recovering', blocked: true, projectionFresh: true, message: 'VPN 연결 장애로 학습 서비스를 복구하고 있습니다.' };
const healthy = { state: 'available', blocked: false, projectionFresh: true, message: '정상' };

beforeEach(() => { window.history.replaceState(null, '', '/trainings'); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function backend(role = 'user', initial: unknown = active) {
  let value = initial;
  let unavailable = false;
  vi.stubGlobal('fetch', vi.fn(async (url: string) => url === '/api/auth/session'
    ? Response.json({ username: 'admin', role })
    : unavailable ? new Response(null, { status: 503 }) : Response.json(value)));
  return { status: (next: unknown) => { value = next; }, fail: () => { unavailable = true; } };
}

function page() { return render(<ServiceAvailabilityGate><button>학습 제출</button></ServiceAvailabilityGate>); }

describe('VPN service screen gate', () => {
  it('dims and makes the background inert, with only the persistent notice interactive', async () => {
    backend();
    page();
    expect(await screen.findByText(active.message)).toBeInTheDocument();
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveAttribute('open');
    expect(document.querySelector('.service-gate-content')).toHaveAttribute('inert');
    expect(document.querySelector('.service-gate-content')).toHaveAttribute('aria-hidden', 'true');
    expect(fireEvent(dialog, new Event('cancel', { cancelable: true }))).toBe(false);
    expect(dialog).toHaveAttribute('open');
    (dialog as HTMLDialogElement).close();
    expect(dialog).toHaveAttribute('open');
    fireEvent.click(screen.getByRole('button', { name: '메인으로' }));
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it.each(['/', '/admin', '/login'])('keeps %s available without a service status dependency', (path) => {
    window.history.replaceState(null, '', path);
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    page();
    expect(screen.getByRole('button', { name: '학습 제출' })).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('uses the verified operator role for bypass, not the admin username', async () => {
    backend('operator'); page();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(document.querySelector('.service-gate-content')).not.toHaveAttribute('inert');
  });

  it('automatically removes the gate once a verified healthy status is returned', async () => {
    const api = backend(); page();
    await screen.findByText(active.message);
    await waitFor(() => expect(screen.getByRole('button', { name: '상태 다시 확인' })).toBeEnabled());
    api.status(healthy);
    fireEvent.click(screen.getByRole('button', { name: '상태 다시 확인' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(document.querySelector('.service-gate-content')).not.toHaveAttribute('inert');
  });

  it('keeps a stale or unavailable outage blocked instead of timing it out', async () => {
    const api = backend('user', { ...active, projectionFresh: false }); page();
    await screen.findByText(/상태 갱신이 지연/);
    api.fail();
    fireEvent.click(screen.getByRole('button', { name: '상태 다시 확인' }));
    await waitFor(() => expect(screen.getByRole('alertdialog')).toHaveAttribute('open'));
    expect(document.querySelector('.service-gate-content')).toHaveAttribute('inert');
  });

  it.each(['/trainings/new', '/trainings/job1', '/uploads/one', '/register'])('covers direct entry to %s', async (path) => {
    window.history.replaceState(null, '', path); backend(); page();
    expect(await screen.findByText(active.message)).toBeInTheDocument();
    expect(screen.getByRole('alertdialog')).toHaveAttribute('open');
  });

  it('rejects malformed or contradictory status rather than unlocking the page', async () => {
    backend('user', { ...healthy, blocked: true }); page();
    await screen.findByText(/서비스 상태를 확인하지 못했습니다/);
    expect(screen.getByRole('alertdialog')).toHaveAttribute('open');
  });

  it('rechecks on window focus and unlocks without a dismissal action', async () => {
    const api = backend(); page();
    await screen.findByText(active.message);
    api.status(healthy);
    fireEvent.focus(window);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  });

  it('blocks again when a previously healthy status becomes unavailable', async () => {
    const api = backend('user', healthy); page();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    api.fail(); fireEvent.focus(window);
    expect(await screen.findByText(/서비스 상태를 확인하지 못했습니다/)).toBeInTheDocument();
    expect(document.querySelector('.service-gate-content')).toHaveAttribute('inert');
  });
});
