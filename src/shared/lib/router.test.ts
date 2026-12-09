import { describe, expect, it } from 'vitest';
import { PATHS, parseRoute } from './router';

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

