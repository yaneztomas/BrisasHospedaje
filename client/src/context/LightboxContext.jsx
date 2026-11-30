import { createContext, useCallback, useMemo, useState } from 'react';

export const LightboxContext = createContext({
  isOpen: false,
  src: '',
  caption: '',
  open: () => {},
  close: () => {},
});

export function LightboxProvider({ children }) {
  const [state, setState] = useState({
    isOpen: false,
    src: '',
    caption: '',
  });

  const open = useCallback((src, caption = '') => {
    if (!src) return;
    setState({ isOpen: true, src, caption });
  }, []);

  const close = useCallback(() => {
    setState((prev) => ({ ...prev, isOpen: false }));
  }, []);

  const value = useMemo(
    () => ({
      isOpen: state.isOpen,
      src: state.src,
      caption: state.caption,
      open,
      close,
    }),
    [state, open, close]
  );

  return <LightboxContext.Provider value={value}>{children}</LightboxContext.Provider>;
}
