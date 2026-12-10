import { afterEach, describe, expect, it, vi } from 'vitest';
import { PATHS, goBack, navigate, parseRoute, returnFromLogin } from './router';

describe('parseRoute (GPU-319)', () => {
  it('maps paths to screens', () => {
    expect(parseRoute('/admin')).toEqual({ name: 'admin' });
    expect(parseRoute('/admin/')).toEqual({ name: 'admin' });
    expect(parseRoute('/')).toEqual({ name: 'landing' });
    expect(parseRoute('/login')).toEqual({ name: 'login' });
    expect(parseRoute('/register')).toEqual({ name: 'register' });
    expect(parseRoute('/register/')).toEqual({ name: 'register' });
    expect(parseRoute('/trainings')).toEqual({ name: 'list' });
    expect(parseRoute('/trainings/')).toEqual({ name: 'list' });
    expect(parseRoute('/trainings/new')).toEqual({ name: 'create' });
    expect(parseRoute('/trainings/job-42')).toEqual({ name: 'run', id: 'job-42' });
    expect(parseRoute(PATHS.upload('a b'))).toEqual({ name: 'upload', key: 'a b' });
    expect(parseRoute('/nope/x/y')).toEqual({ name: 'list' });
  });
});


afterEach(() => { vi.restoreAllMocks(); window.history.replaceState(null, '', '/'); });
describe('permission back navigation', () => {
 it('returns through app history including search and hash', () => {
  window.history.replaceState(null, '', '/trainings?state=failed#list');
  navigate('/admin');
  expect(window.history.state.devoopsPreviousPath).toBe('/trainings?state=failed#list');
  const back=vi.spyOn(window.history,'back').mockImplementation(()=>{});
  goBack();
  expect(back).toHaveBeenCalledOnce();
 });
 it('falls back inside the site for a direct or external entry', () => {
  window.history.replaceState({devoopsPreviousPath:'//external.test'}, '', '/admin');
  const back=vi.spyOn(window.history,'back').mockImplementation(()=>{});
  goBack();
  expect(back).not.toHaveBeenCalled();
  expect(window.location.pathname).toBe('/trainings');
 });
});

describe('authenticated login return', () => {
 it('preserves the previous page query and hash for operators too', () => {
  window.history.replaceState({devoopsPreviousPath:'/trainings/job-42?tab=logs#latest'}, '', '/login');
  returnFromLogin(true);
  expect(window.location.pathname + window.location.search + window.location.hash).toBe('/trainings/job-42?tab=logs#latest');
  expect(window.history.state).toBeNull();
 });
 it.each(['/login', '/login/', '/register', '/admin', '/admin/', '//external.test/path', 'https://external.test/trainings', '/api/admin/holds'])('rejects unsafe or looping previous page %s', previous => {
  window.history.replaceState({devoopsPreviousPath:previous}, '', '/login');
  returnFromLogin(false);
  expect(window.location.pathname).toBe('/trainings');
 });
 it('uses an internal referrer for a full-page link to login', () => {
  vi.spyOn(document, 'referrer', 'get').mockReturnValue(window.location.origin + '/trainings/new?model=test');
  window.history.replaceState(null, '', '/login');
  returnFromLogin(false);
  expect(window.location.pathname + window.location.search).toBe('/trainings/new?model=test');
 });
 it('uses role defaults for direct entries without a previous page', () => {
  window.history.replaceState(null, '', '/login');
  returnFromLogin(true);
  expect(window.location.pathname).toBe('/admin');
 });
});
