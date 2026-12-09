import { useCallback, useEffect, useRef } from "react";
import { Mic, X } from "lucide-react";
import { useNavigate, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useVoiceCapture, STOP_WORDS, containsAny, stripTrailingStopWord } from "@/contexts/VoiceCaptureContext";
import { useSpeechRecognition } from "@/hooks/useSpeechRecognition";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { scheduleVoiceSilence } from "@/lib/voiceSilence";

const VoiceCaptureOverlay = () => {
  const { isOpen, close, setPendingText } = useVoiceCapture();
  const finishRef = useRef<() => void>(() => {});
  const finishingRef = useRef(false);
  const endedRef = useRef<(error?: string) => void>(() => {});
  const speech = useSpeechRecognition((error) => endedRef.current(error));
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const { toast } = useToast();

  const finish = useCallback(() => {
    if (!isOpen || finishingRef.current) return;
    finishingRef.current = true;

    const raw = (speech.transcript + " " + speech.interimTranscript).trim();
    const cleaned = stripTrailingStopWord(raw);
    speech.stop();
    speech.reset();
    close();
    if (cleaned) {
      setPendingText(cleaned);
      if (location.pathname !== "/offload") navigate("/offload");
    }
  }, [close, isOpen, location.pathname, navigate, setPendingText, speech]);

  finishRef.current = finish;
  endedRef.current = (error) => {
    if (error && error !== "no-speech") {
      finishingRef.current = true;
      speech.reset();
      close();
      return;
    }
    finishRef.current();
  };

  useEffect(() => {
    if (!isOpen) return;
    finishingRef.current = false;
    speech.reset();

    if (!speech.isSupported) {
      toast({ title: t("offload.speechNotSupported"), variant: "destructive" });
      close();
      return;
    }

    if (!speech.start()) {
      toast({ title: t("offload.speechNotSupported"), variant: "destructive" });
      close();
      return;
    }

    return () => {
      finishingRef.current = true;
      speech.stop();
    };
    // Recognition starts once when the overlay opens; callbacks remain current via refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !speech.isListening) return;
    const live = (speech.transcript + " " + speech.interimTranscript).trim();
    if (!live) return;
    if (containsAny(live, STOP_WORDS)) {
      finishRef.current();
      return;
    }
    return scheduleVoiceSilence(() => finishRef.current());
  }, [isOpen, speech.transcript, speech.interimTranscript, speech.isListening]);

  const cancel = () => {
    finishingRef.current = true;
    speech.stop();
    speech.reset();
    close();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-background/95 backdrop-blur-xl animate-fade-in">
      <Button
        variant="ghost"
        size="icon"
        onClick={cancel}
        className="absolute right-6 top-6 h-10 w-10 rounded-full border border-border bg-card"
        aria-label={t("offload.cancel")}
      >
        <X className="h-5 w-5" />
      </Button>

      <div className="relative flex h-[220px] w-[220px] items-center justify-center">
        <div className={`absolute inset-0 rounded-full bg-primary/10 ${speech.isListening ? "animate-ping" : ""}`} />
        <div className="absolute inset-4 rounded-full bg-primary/10" />
        <div className="relative flex h-28 w-28 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg">
          <Mic className="h-12 w-12" />
        </div>
      </div>

      <p className="mt-8 text-xl font-medium text-foreground">{t("offload.listening")}</p>
      <p className="mt-1 text-sm text-muted-foreground">{t("offload.sayDone")}</p>

      <div className="mt-6 min-h-[3rem] max-w-md px-6 text-center">
        <p className="text-foreground">{speech.transcript}</p>
        <p className="italic text-muted-foreground/60">{speech.interimTranscript}</p>
      </div>

      <Button onClick={finish} className="mt-8 rounded-full px-8 gradient-calm text-primary-foreground">
        {t("offload.done")}
      </Button>
    </div>
  );
};

export default VoiceCaptureOverlay;