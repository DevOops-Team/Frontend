import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ServiceAvailabilityGate } from './features/service-status/ServiceAvailabilityGate';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ServiceAvailabilityGate><App /></ServiceAvailabilityGate>
  </StrictMode>,
);
