import { expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PasswordInput } from './PasswordInput';

it('비밀번호와 확인 입력칸을 값 변경이나 폼 제출 없이 각각 보이고 숨긴다', async () => {
  let submissions = 0;
  render(<form onSubmit={event => { event.preventDefault(); submissions++; }}>
    <PasswordInput id="password" aria-label="비밀번호" defaultValue="test-password" />
    <PasswordInput id="confirmation" aria-label="비밀번호 확인" defaultValue="test-password" />
  </form>);
  const password = screen.getByLabelText('비밀번호', { exact:true });
  const confirmation = screen.getByLabelText('비밀번호 확인', { exact:true });
  expect(password).toHaveAttribute('type','password');
  await userEvent.click(screen.getByRole('button',{name:'비밀번호 보기',exact:true}));
  expect(password).toHaveAttribute('type','text');
  expect(password).toHaveValue('test-password');
  expect(confirmation).toHaveAttribute('type','password');
  await userEvent.click(screen.getByRole('button',{name:'비밀번호 확인 보기',exact:true}));
  expect(confirmation).toHaveAttribute('type','text');
  await userEvent.click(screen.getByRole('button',{name:'비밀번호 숨기기',exact:true}));
  expect(password).toHaveAttribute('type','password');
  expect(submissions).toBe(0);
});

it('요청 중에는 보기 버튼도 비활성화한다', () => {
  render(<PasswordInput id="password" aria-label="비밀번호" disabled />);
  expect(screen.getByRole('button',{name:'비밀번호 보기'})).toBeDisabled();
});
