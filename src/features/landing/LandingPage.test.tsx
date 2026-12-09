import { expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { LandingPage } from './LandingPage';

it('기술 스택은 장식 로고와 반복 항목을 중복 안내하지 않고 세 행으로 표시한다', () => {
  render(<LandingPage />);
  const stacks = screen.getByRole('region', { name: '프로젝트 기술 스택' });
  expect(within(stacks).getAllByRole('list')).toHaveLength(3);
  expect(within(stacks).getAllByRole('listitem').filter(item => item.textContent === 'Kubernetes')).toHaveLength(1);
});
