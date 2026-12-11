import {render,screen} from '@testing-library/react';
import {expect,it} from 'vitest';
import {IncidentRawDetails} from './IncidentRawDetails';
import type {IncidentEvent} from '../incidents/types';
it('shows returned raw and init error with original event provenance',()=>{
 render(<IncidentRawDetails event={{raw:{log_line:'original classifier line'},initDetail:{error:'AccessDenied'},initReason:'download_failed',rawSourceEventId:'original-id'} as IncidentEvent}/>);
 expect(screen.getByText('원본 raw · init 오류 상세')).toBeInTheDocument();
 expect(screen.getByText(/original classifier line/)).toBeInTheDocument();
 expect(screen.getByText(/AccessDenied/)).toBeInTheDocument();
 expect(screen.getByText('original-id')).toBeInTheDocument();
});
it('hides unavailable raw notice without inventing an error',()=>{
 render(<IncidentRawDetails event={{rawStatus:'unavailable'} as IncidentEvent}/>);
 expect(screen.queryByRole('status')).not.toBeInTheDocument();
 expect(screen.queryByText(/AccessDenied/)).not.toBeInTheDocument();
});
