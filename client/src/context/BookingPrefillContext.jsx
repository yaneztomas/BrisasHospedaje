import { createContext, useCallback, useContext, useMemo, useState } from 'react';

export const BookingPrefillContext = createContext({
  selectedSlug: '',
  selectedLabel: 'Cualquiera disponible',
  setAccommodation: () => {},
  clearAccommodation: () => {},
});

export function BookingPrefillProvider({ children }) {
  const [prefill, setPrefill] = useState({
    selectedSlug: '',
    selectedLabel: 'Cualquiera disponible',
  });

  const setAccommodation = useCallback((slug, label) => {
    setPrefill({
      selectedSlug: slug || '',
      selectedLabel: label || 'Cualquiera disponible',
    });
  }, []);

  const clearAccommodation = useCallback(() => {
    setPrefill({
      selectedSlug: '',
      selectedLabel: 'Cualquiera disponible',
    });
  }, []);

  const value = useMemo(
    () => ({
      ...prefill,
      setAccommodation,
      clearAccommodation,
    }),
    [prefill, setAccommodation, clearAccommodation]
  );

  return (
    <BookingPrefillContext.Provider value={value}>
      {children}
    </BookingPrefillContext.Provider>
  );
}

export function useBookingPrefill() {
  return useContext(BookingPrefillContext);
}
