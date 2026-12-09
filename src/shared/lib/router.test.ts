import { afterEach, describe, expect, it, vi } from 'vitest';
import { PATHS, goBack, navigate, parseRoute } from './router';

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
