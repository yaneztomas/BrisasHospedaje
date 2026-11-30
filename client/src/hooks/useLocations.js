import { useEffect, useMemo, useState } from 'react';
import { api } from '@/api/client';
import { LOCATIONS } from '@/data/fallbackData';

export function useLocations() {
  const [locations, setLocations] = useState(LOCATIONS);

  useEffect(() => {
    let active = true;
    api
      .getLocations()
      .then((res) => {
        if (active && Array.isArray(res?.items) && res.items.length > 0) {
          setLocations(res.items);
        }
      })
      .catch(() => {
      });
    return () => {
      active = false;
    };
  }, []);

  const accommodations = useMemo(
    () => locations.flatMap((loc) => loc.accommodations || []),
    [locations]
  );

  return { locations, accommodations };
}
