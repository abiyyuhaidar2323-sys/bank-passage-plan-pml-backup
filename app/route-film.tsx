"use client";

import { useEffect, useRef } from "react";
import styles from "./home.module.css";

export default function RouteFilm() {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncPlayback = () => {
      if (document.hidden || motionPreference.matches) {
        video.pause();
      } else {
        video.play().catch(() => {});
      }
    };

    video.defaultMuted = true;
    video.muted = true;
    syncPlayback();
    document.addEventListener("visibilitychange", syncPlayback);
    document.addEventListener("touchend", syncPlayback, { passive: true });
    motionPreference.addEventListener("change", syncPlayback);
    return () => {
      motionPreference.removeEventListener("change", syncPlayback);
      document.removeEventListener("visibilitychange", syncPlayback);
      document.removeEventListener("touchend", syncPlayback);
    };
  }, []);

  return (
    <div className={styles.media}>
      <video
        id="sparta-route-film"
        ref={videoRef}
        poster="/sparta-peta-18-rute-putih.webp"
        aria-label="Animasi peta Indonesia dengan 18 rute dari Bank Passage Plan PML"
        autoPlay
        muted
        playsInline
        loop
        preload="auto"
      >
        <source media="(orientation: portrait)" src="/sparta-rute-portrait.mp4" type="video/mp4" />
        <source src="/sparta-peta-18-rute-putih.mp4" type="video/mp4" />
      </video>
    </div>
  );
}
