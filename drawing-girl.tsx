import React, { useEffect, useState } from "react";
import {
  AccessibilityInfo,
  AppState,
  Image,
  View,
  useWindowDimensions,
} from "react-native";

const sheet = require("./assets/drawing-girl.jpg");
const frames = 4;
const frameDuration = 210;

/** Four hand-drawn poses of the same girl, with only the pencil hand moving. */
export function DrawingGirl() {
  const { width, height } = useWindowDimensions();
  const size = Math.max(1, Math.floor(Math.min(310, width - 68, height * 0.42)));
  const [frame, setFrame] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(true);
  const [active, setActive] = useState(AppState.currentState === "active");

  useEffect(() => {
    let mounted = true;
    let changed = false;
    const motion = AccessibilityInfo.addEventListener("reduceMotionChanged", value => {
      changed = true;
      setReduceMotion(value);
    });
    AccessibilityInfo.isReduceMotionEnabled()
      .then(value => { if (mounted && !changed) setReduceMotion(value); })
      .catch(() => {});
    const app = AppState.addEventListener("change", state => setActive(state === "active"));
    return () => {
      mounted = false;
      motion?.remove();
      app?.remove();
    };
  }, []);

  useEffect(() => {
    if (reduceMotion || !active) {
      setFrame(0);
      return;
    }
    const timer = setInterval(() => setFrame(previous => (previous + 1) % frames), frameDuration);
    return () => clearInterval(timer);
  }, [active, reduceMotion]);

  return (
    <View
      testID="drawing-girl"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, overflow: "hidden", alignSelf: "center" }}
    >
      <Image
        accessible={false}
        source={sheet}
        resizeMode="stretch"
        fadeDuration={0}
        style={{
          position: "absolute",
          width: size * 2,
          height: size * 2,
          left: -(frame % 2) * size,
          top: -Math.floor(frame / 2) * size,
        }}
      />
    </View>
  );
}
