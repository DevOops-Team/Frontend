import { expect,it } from 'vitest';
import { fireEvent,render,screen } from '@testing-library/react';
import { useHeaderScroll } from './useHeaderScroll';
function Example(){const scrolled=useHeaderScroll();return <><output>{scrolled?'scrolled':'top'}</output><div className="auth-workspace-content" data-testid="scroll-area"/></>;}
it('인증 화면 내부 스크롤에 반응하고 맨 위로 돌아오면 배경 상태를 복원한다',()=>{
 render(<Example/>);expect(screen.getByText('top')).toBeInTheDocument();
 fireEvent.scroll(screen.getByTestId('scroll-area'),{target:{scrollTop:80}});
 expect(screen.getByText('scrolled')).toBeInTheDocument();
 fireEvent.scroll(screen.getByTestId('scroll-area'),{target:{scrollTop:0}});
 expect(screen.getByText('top')).toBeInTheDocument();
});
