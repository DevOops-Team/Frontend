import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it } from 'vitest';
import { IncidentDateTimeFilter } from './IncidentDateTimeFilter';

function Field({ initial = '', min, max }: { initial?: string; min?: string; max?: string }) {
 const [value,setValue]=useState(initial);
 return <IncidentDateTimeFilter label="발생 시각 시작" value={value} min={min} max={max} onChange={setValue}/>;
}
it('applies calendar and time choices only after confirmation and clears the value',async()=>{
 const user=userEvent.setup();
 render(<Field initial="2026-12-08T09:00:00"/>);
 const trigger=screen.getByRole('button',{name:'발생 시각 시작 달력 열기'});
 await user.click(trigger);
 const dialog=screen.getByRole('dialog',{name:'발생 시각 시작 선택'});
 await user.click(within(dialog).getByRole('button',{name:'2026-12-09'}));
 fireEvent.change(within(dialog).getByRole('spinbutton',{name:'시'}),{target:{value:'10'}});
 expect(screen.getByRole('textbox',{name:'발생 시각 시작'})).toHaveValue('2026-12-08 09:00:00');
 await user.click(within(dialog).getByRole('button',{name:'적용'}));
 expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
 expect(trigger).toHaveFocus();
 expect(screen.getByRole('textbox',{name:'발생 시각 시작'})).toHaveValue('2026-12-09 10:00:00');
 await user.click(trigger);
 await user.click(screen.getByRole('button',{name:'초기화'}));
 expect(screen.getByRole('textbox',{name:'발생 시각 시작'})).toHaveValue('');
 expect(screen.getByPlaceholderText('선택')).toBeInTheDocument();
});
it('keeps min/max constraints and dismisses the calendar without changing the value',async()=>{
 const user=userEvent.setup();
 render(<Field initial="2026-12-08T09:00:00" min="2026-12-08T08:00:00" max="2026-12-08T10:00:00"/>);
 await user.click(screen.getByRole('button',{name:'발생 시각 시작 달력 열기'}));
 expect(screen.getByRole('button',{name:'2026-12-07'})).toBeDisabled();
 fireEvent.change(screen.getByRole('spinbutton',{name:'시'}),{target:{value:'11'}});
 expect(screen.getByRole('button',{name:'적용'})).toBeDisabled();
 await user.keyboard('{Escape}');
 expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
 expect(screen.getByRole('textbox',{name:'발생 시각 시작'})).toHaveValue('2026-12-08 09:00:00');
});
