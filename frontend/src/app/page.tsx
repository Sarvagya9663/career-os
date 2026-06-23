'use client';
import { SWRConfig } from 'swr';
import Dashboard from '../components/Dashboard';

export default function Home() {
  return (
    <SWRConfig value={{ revalidateOnFocus: false }}>
      <Dashboard />
    </SWRConfig>
  );
}
