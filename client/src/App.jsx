import { useMemo } from 'react';
import { RouterProvider } from 'react-router-dom';
import { BookingPrefillProvider } from '@/context/BookingPrefillContext';
import { LightboxProvider } from '@/context/LightboxContext';
import { createAppRouter } from '@/router';

export function App() {
  const router = useMemo(() => createAppRouter(), []);

  return (
    <LightboxProvider>
      <BookingPrefillProvider>
        <RouterProvider router={router} />
      </BookingPrefillProvider>
    </LightboxProvider>
  );
}

export default App;
