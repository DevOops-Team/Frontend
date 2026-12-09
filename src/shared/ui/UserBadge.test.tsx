import { expect,it,vi } from 'vitest';
import { render,screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UserBadge } from './UserBadge';
it('프로필 클릭 후 아이디와 로그아웃을 표시하고 Escape로 닫는다',async()=>{
 const logout=vi.fn();render(<UserBadge username="learner" onLogout={logout}/>);
 expect(screen.queryByRole('menu')).not.toBeInTheDocument();
 const trigger=screen.getByRole('button',{name:'learner 프로필'});
 await userEvent.click(trigger);
 expect(screen.getByRole('menu')).toHaveTextContent('learner');
 expect(screen.getByRole('menuitem',{name:'로그아웃'})).toHaveFocus();
 await userEvent.keyboard('{Escape}');
 expect(screen.queryByRole('menu')).not.toBeInTheDocument();
 expect(trigger).toHaveFocus();
 await userEvent.click(trigger);
 await userEvent.click(screen.getByRole('menuitem',{name:'로그아웃'}));
 expect(logout).toHaveBeenCalledTimes(1);
});
it('바깥을 누르면 닫히고 진행 중 로그아웃은 중복 요청하지 않는다',async()=>{
 const logout=vi.fn();render(<><UserBadge username="learner" onLogout={logout} busy/><button>바깥</button></>);
 await userEvent.click(screen.getByRole('button',{name:'learner 프로필'}));
 expect(screen.getByRole('menuitem')).toBeDisabled();
 await userEvent.click(screen.getByRole('button',{name:'바깥'}));
 expect(screen.queryByRole('menu')).not.toBeInTheDocument();
 expect(logout).not.toHaveBeenCalled();
});
