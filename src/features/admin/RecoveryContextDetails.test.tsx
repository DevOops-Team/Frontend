import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RecoveryContextDetails } from './RecoveryContextDetails';
import type { RecoveryContext, RecoveryReference } from './holdActionsApi';
const ref:RecoveryReference={id:'current-owner',jobId:'job-a',sourceEventId:'fault-a',sourceCategory:'infra',state:'RESUMING',stage:'RESUMING',relocationRequest:'rr-a',sourceGeneration:1,generation:2};
describe('recovery ownership diagnostics',()=>{
 it('keeps current ownership distinct from the explicit historical link',()=>{
  const context:RecoveryContext={observedAt:'2026-12-14T00:00:00Z',currentOwnerStatus:'available',currentOwner:ref,relatedStatus:'available',relatedRecoveryId:'past-link',relatedRecovery:{...ref,id:'past-link',sourceEventId:'old-fault',relocationRequest:'old-rr'}};
  render(<RecoveryContextDetails context={context}/>);
  expect(screen.getByText('current-owner')).toBeInTheDocument();expect(screen.getByText('old-fault')).toBeInTheDocument();expect(screen.getByText('old-rr')).toBeInTheDocument();
  expect(screen.getByText(/과거 장애 당시의 권한을 의미하지 않/)).toBeInTheDocument();
 });
 it('does not invent a link from a current owner',()=>{
  render(<RecoveryContextDetails context={{observedAt:'',currentOwnerStatus:'available',currentOwner:ref,relatedStatus:'not_recorded'}}/>);
  expect(screen.getByText(/과거 연결로 추정하지 않/)).toBeInTheDocument();expect(screen.queryByText('연결된 복구 ID ·')).not.toBeInTheDocument();
 });
 it('explains failed or racing reads rather than showing false certainty',()=>{
  render(<RecoveryContextDetails context={{observedAt:'',currentOwnerStatus:'changed',relatedStatus:'unavailable'}}/>);
  expect(screen.getByText(/조회 중 복구 권한/)).toBeInTheDocument();expect(screen.getByText(/조회 권한과 테이블/)).toBeInTheDocument();
 });
 it('does not show other as a human-readable cause',()=>{
  render(<RecoveryContextDetails context={{observedAt:'',currentOwnerStatus:'available',currentOwner:{...ref,reason:'other'},relatedStatus:'not_recorded'}}/>);
  expect(screen.getByText('보류 사유 확인 필요')).toBeInTheDocument();expect(screen.queryByText('other')).not.toBeInTheDocument();
 });
});
