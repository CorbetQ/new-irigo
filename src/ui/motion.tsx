import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, type StyleProp, type ViewStyle } from 'react-native';

const Motion = createContext(true);

export function MotionProvider({ children }: { children: ReactNode }) {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => { if (mounted) setReduced(enabled); }).catch(() => {});
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { mounted = false; listener.remove(); };
  }, []);
  return <Motion.Provider value={reduced}>{children}</Motion.Provider>;
}

export const useReducedMotion = () => useContext(Motion);

export function usePressBounce() {
  const reduced = useReducedMotion();
  const movement = useRef(new Animated.Value(1)).current;
  function go(toValue: number) {
    if (reduced) return;
    Animated.spring(movement, { toValue, speed: 29, bounciness: 12, useNativeDriver: true }).start();
  }
  return {
    style: { transform: [{ scale: reduced ? 1 : movement }] },
    onPressIn: () => go(.95),
    onPressOut: () => go(1),
  };
}

export function BounceIn({ children, identity, style, reduced }: {
  children: ReactNode; identity: number | string; style?: StyleProp<ViewStyle>; reduced: boolean;
}) {
  const movement = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduced) return;
    movement.setValue(0);
    const spring = Animated.spring(movement, { toValue: 1, speed: 19, bounciness: 13, useNativeDriver: true });
    spring.start();
    return () => spring.stop();
  }, [identity, movement, reduced]);
  return <Animated.View style={[style, { transform: [
    { scale: reduced ? 1 : movement.interpolate({ inputRange: [0, 1], outputRange: [.935, 1] }) },
    { translateY: reduced ? 0 : movement.interpolate({ inputRange: [0, 1], outputRange: [11, 0] }) },
  ] }]}>{children}</Animated.View>;
}
