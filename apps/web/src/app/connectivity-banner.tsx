"use client";

import { WifiSlash } from "@phosphor-icons/react";
import { useEffect, useState } from "react";

export function ConnectivityBanner() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  if (!offline) {
    return null;
  }

  return (
    <div className="connectivity-banner" role="status">
      <WifiSlash size={18} weight="bold" aria-hidden="true" />
      <span>You’re offline. Some account details may not be available.</span>
    </div>
  );
}
