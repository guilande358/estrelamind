import { useEffect } from "react";
import { Outlet } from "react-router-dom";
import BottomNavigation from "./BottomNavigation";
import GuestBanner from "./GuestBanner";
import VoiceCaptureOverlay from "@/components/offload/VoiceCaptureOverlay";
import { unlockAudioPlayback } from "@/lib/audioPlayback";

const AppLayout = () => {
  useEffect(() => {
    const unlockPlayback = () => {
      void unlockAudioPlayback();
    };
    document.addEventListener("pointerdown", unlockPlayback, { passive: true });
    return () => document.removeEventListener("pointerdown", unlockPlayback);
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <GuestBanner />
      <main className="pb-24">
        <Outlet />
      </main>
      <BottomNavigation />
      <VoiceCaptureOverlay />
    </div>
  );
};

export default AppLayout;
