"use client";

import { useEffect, useState } from "react";
import Image from "next/image";

const SPLASH_KEY = "shd_splash_shown_v1";

export function SplashScreen() {
  const [visible, setVisible] = useState(false);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(SPLASH_KEY)) return;
      sessionStorage.setItem(SPLASH_KEY, "1");
    } catch {
      // ignore storage errors
    }

    const showTimer = setTimeout(() => setVisible(true), 0);
    const fadeTimer = setTimeout(() => setFading(true), 1150);
    const hideTimer = setTimeout(() => setVisible(false), 1520);

    return () => {
      clearTimeout(showTimer);
      clearTimeout(fadeTimer);
      clearTimeout(hideTimer);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      className={`splash-overlay ${fading ? "splash-fade-out" : ""}`}
      aria-hidden="true"
    >
      <div className="splash-logo-wrap">
        <Image
          src="/splash-logo.jpg"
          alt="SWIFTHUB DATA"
          width={320}
          height={214}
          className="splash-logo"
          priority
        />
      </div>
    </div>
  );
}