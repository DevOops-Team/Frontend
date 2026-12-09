import {afterEach,expect,it,vi} from 'vitest';
import {render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {AccountMenu} from './AccountMenu';
afterEach(()=>{vi.unstubAllGlobals();window.history.replaceState(null,'','/');});
it('regular users can log out and never receive an operator entry',async()=>{
 const fetchMock=vi.fn(async(url:string)=>url.endsWith('/logout')?new Response(null,{status:204}):Response.json({username:'learner',role:'user'}));
 vi.stubGlobal('fetch',fetchMock);
 render(<AccountMenu/>);
 await userEvent.click(await screen.findByRole('button',{name:'learner 프로필'}));
 expect(screen.queryByRole('link',{name:'운영자 관리'})).not.toBeInTheDocument();
 await userEvent.click(screen.getByRole('menuitem',{name:'로그아웃'}));
 await waitFor(()=>expect(window.location.pathname).toBe('/login'));
 expect(screen.getByRole('link',{name:'로그인'})).toHaveAttribute('href','/login');
 expect(fetchMock.mock.calls.some(([url])=>url.endsWith('/logout'))).toBe(true);
});
