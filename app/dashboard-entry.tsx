"use client";

import { useEffect, useRef } from "react";
import styles from "./home.module.css";

export default function DashboardEntry() {
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    const reset = () => {
      window.clearTimeout(timer.current);
      timer.current = undefined;
      document.getElementById("sparta-home")?.removeAttribute("data-entering");
    };
    window.addEventListener("pageshow", reset);
    return () => {
      reset();
      window.removeEventListener("pageshow", reset);
    };
  }, []);
  return <a className={styles.primary} href="/dashboard-monitoring.html" onClick={event => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    event.preventDefault();
    if (timer.current !== undefined) return;
    const destination = event.currentTarget.href;
    document.getElementById("sparta-home")?.setAttribute("data-entering", "");
    timer.current = window.setTimeout(() => window.location.assign(destination), 420);
  }}>Dashboard Monitoring</a>;
}
