import {render,screen} from '@testing-library/react';
import {describe,it,expect} from 'vitest';
import {OperationErrorDetails} from './OperationErrorDetails';
import {IncidentRawDetails} from './IncidentRawDetails';
import type {IncidentEvent} from '../incidents/types';

describe('operation error diagnostics',()=>{
 it('shows stage, HTTP failure and code location',()=>{
  render(<OperationErrorDetails error={{schemaVersion:1,recordedAt:100,stage:'CLAIMED',stageLabel:'복구 권한 확보·재배치 요청 준비',exceptionType:'HTTPError',httpStatus:403,message:'API 접근 권한이 거부되었습니다.',failureLocation:{file:'executor.py',function:'submit',line:42}}}/>);
  expect(screen.getByText('API 접근 권한이 거부되었습니다.')).toBeInTheDocument();
  expect(screen.getByText('403')).toBeInTheDocument();
  expect(screen.getByText('executor.py:42 · submit')).toBeInTheDocument();
 });
 it('does not call an old missing diagnostic a pending raw migration',()=>{
  render(<OperationErrorDetails/>);
  expect(screen.getByRole('status')).toHaveTextContent('상세 예외가 저장되지 않았습니다');
 });
 it('does not use classifier raw as the controller exception',()=>{
  const {container}=render(<IncidentRawDetails event={{reason:'operation_error',rawStatus:'unavailable',raw:{log_line:'Pod failed'}} as IncidentEvent}/>);
  expect(container).toBeEmptyDOMElement();
 });
});
