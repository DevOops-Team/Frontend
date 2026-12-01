import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { splitFileName } from '@/shared/lib/fileName';
import { FileName } from './FileName';

describe('splitFileName', () => {
  it('keeps short names whole', () => {
    expect(splitFileName('config.json')).toEqual(['', 'config.json']);
  });

  it('keeps the shard number and extension in the tail', () => {
    expect(splitFileName('model-00001-of-00004.safetensors')).toEqual(['model-', '00001-of-00004.safetensors']);
  });

  it('keeps a long extension whole', () => {
    expect(splitFileName('weights.an-unusually-long-extension-name')).toEqual(['weights', '.an-unusually-long-extension-name']);
  });

  it('uses the last characters when there is no extension', () => {
    expect(splitFileName('global_checkpoint_step_000120000_rank0')).toEqual(['global_check', 'point_step_000120000_rank0']);
  });
});

describe('FileName', () => {
  it('keeps the full name in the DOM', () => {
    render(<FileName name="model-00001-of-00004.safetensors" />);
    expect(screen.getByText((_, el) => el?.classList.contains('filename') === true && el.textContent === 'model-00001-of-00004.safetensors')).toHaveAttribute('title', 'model-00001-of-00004.safetensors');
  });
});
