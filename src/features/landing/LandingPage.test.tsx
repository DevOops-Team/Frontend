import { expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LandingPage } from './LandingPage';

it('기술 스택은 중복 안내 없이 세 행으로 표시하고 자동 스크롤을 일시 정지·재생한다', async () => {
  render(<LandingPage />);
  const stacks = screen.getByRole('region', { name: '프로젝트 기술 스택' });
  expect(within(stacks).getAllByRole('list')).toHaveLength(3);
  expect(within(stacks).getAllByRole('listitem').filter(item => item.textContent === 'Kubernetes')).toHaveLength(1);
  const pause = within(stacks).getByRole('button', { name: '기술 스택 자동 스크롤 일시 정지' });
  expect(pause).toHaveAttribute('aria-pressed', 'false');
  await userEvent.click(pause);
  const play = within(stacks).getByRole('button', { name: '기술 스택 자동 스크롤 재생' });
  expect(play).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(play);
  expect(within(stacks).getByRole('button', { name: '기술 스택 자동 스크롤 일시 정지' })).toHaveAttribute('aria-pressed', 'false');
});
