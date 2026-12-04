import { useEffect, useState } from "react";
import type { MapCrs } from "./api";
import { latLonToUtm, type Point } from "./geo";

export interface MyLocation {
  point: Point; // drawing coordinates (UTM metres)
  accuracy: number; // metres
  at: number; // ms timestamp
}

/** Follow the phone GPS while `on`, converted to the drawing's coordinates. */
export function useMyLocation(on: boolean, crs: MapCrs | undefined) {
  const [location, setLocation] = useState<MyLocation | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!on) return;
    if (typeof window !== "undefined" && !window.isSecureContext) {
      setError("الـ GPS بيشتغل بس على https (بعد ما الموقع يترفع على السيرفر) أو على localhost.");
      return;
    }
    if (!("geolocation" in navigator)) {
      setError("الجهاز ده مفيهوش GPS.");
      return;
    }
    setError(null);
    const zone = crs?.zone ?? 36;
    const north = crs?.north ?? true;
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        setLocation({
          point: latLonToUtm(pos.coords.latitude, pos.coords.longitude, zone, north),
          accuracy: pos.coords.accuracy,
          at: pos.timestamp,
        });
        setError(null);
      },
      (err) => {
        setError(
          err.code === err.PERMISSION_DENIED
            ? "اسمح للموقع يستخدم الـ Location من إعدادات المتصفح."
            : err.code === err.TIMEOUT
              ? "الـ GPS مش لاقي إشارة. اطلع مكان مفتوح وجرّب تاني."
              : "مش قادر أحدد مكانك دلوقتي.",
        );
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [on, crs?.zone, crs?.north]);

  return { location: on ? location : null, error: on ? error : null };
}
