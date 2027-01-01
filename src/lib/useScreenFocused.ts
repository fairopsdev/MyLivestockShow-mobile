import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

/** True while this screen is the one on top (a tab in view, not hidden behind another). */
export function useScreenFocused() {
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  return focused;
}
