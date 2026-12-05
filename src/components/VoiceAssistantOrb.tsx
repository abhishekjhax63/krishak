import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { Mic, MicOff, MapPin, Send, Sparkles, Square, Volume2, VolumeX, X } from 'lucide-react';
import {
  parseVoiceCommandDeterministic,
  type VoiceAction,
  type VoiceResponseAction,
} from '../utils/voiceCommands';

type OrbState = 'IDLE' | 'LISTENING' | 'RECORDING' | 'PROCESSING' | 'FETCHING' | 'SPEAKING' | 'ERROR';

export interface VoiceFarmContext {
  farmName: string;
  cropType: string;
  cropStage: string;
  village: string;
  district: string;
  drainageCondition: string;
  irrigationMethod: string;
  khataNumber?: string;
  khesraNumber?: string;
  soilType?: string;
  topRecommendedCrop?: string;
  tempC?: number;
  weatherLabel?: string;
  humidityPct?: number;
  rainMm?: number;
  riskIndex?: number;
  riskCategory?: string;
  /** Real land geometry summary so the assistant can answer "how big is my field". */
  areaHectares?: number;
  boundaryCorners?: number;
  /** Count of unread monitoring alerts for the active land. */
  activeAlerts?: number;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface VoiceAssistantOrbProps {
  language: 'en' | 'hi';
  farmContext?: VoiceFarmContext;
  /** Increment this counter to open the assistant (e.g. from "Ask KRISHAK AI"). */
  openSignal?: number;
  onExecuteAction: (
    action: VoiceAction,
    params?: {
      searchQuery?: string;
      targetLanguage?: 'en' | 'hi';
      disasterType?: 'FLOOD' | 'HEAVY_RAINFALL' | 'DROUGHT' | 'HEATWAVE' | 'STRONG_WIND';
    }
  ) => void;
}

interface SpeechRecognitionAlternative {
  transcript: string;
}

interface SpeechRecognitionResultItem {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternative;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultItem>;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

export const VoiceAssistantOrb: React.FC<VoiceAssistantOrbProps> = ({
  language,
  farmContext,
  openSignal,
  onExecuteAction,
}) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  // Default voice conversation to Hindi ('hi') as requested so single-click speaks Hindi immediately
  const [voiceLang, setVoiceLang] = useState<'hi' | 'en'>('hi');
  const [orbState, setOrbState] = useState<OrbState>('IDLE');
  const [textInput, setTextInput] = useState('');
  const [interimText, setInterimText] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [canRetry, setCanRetry] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const vadTimerRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const interimRef = useRef('');
  const handledFinalRef = useRef(false);
  const busyRef = useRef(false);
  const lastQuestionRef = useRef<string | null>(null);
  const handsFreeRef = useRef(handsFree);
  handsFreeRef.current = handsFree;

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, interimText, open]);

  // Open the assistant when a caller raises the signal (e.g. from a land card).
  useEffect(() => {
    if (openSignal && openSignal > 0) setOpen(true);
  }, [openSignal]);

  useEffect(() => {
    return () => {
      stopAllAudioAndMic();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const unlockAudioElement = () => {
    if (typeof window === 'undefined') return;
    if (!audioRef.current) {
      audioRef.current = new Audio();
    }
    try {
      // Unlock audio element inside user gesture with a tiny silent wav
      const el = audioRef.current;
      if (el.paused && !el.src) {
        el.src =
          'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
        void el.play().catch(() => {});
      }
    } catch {
      // Ignore autoplay probe error
    }
  };

  const stopSpeechOutput = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  const cleanupMediaRecorder = () => {
    if (recordTimerRef.current) {
      window.clearTimeout(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (vadTimerRef.current) {
      window.clearInterval(vadTimerRef.current);
      vadTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
  };

  const stopAllAudioAndMic = () => {
    try {
      recognitionRef.current?.abort?.();
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    recognitionRef.current = null;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    cleanupMediaRecorder();
    stopSpeechOutput();
    setOrbState('IDLE');
  };

  const speakWithWebSpeechFallback = (text: string, lang: 'en' | 'hi', onDone: () => void) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onDone();
      return;
    }
    let finished = false;
    const safeDone = () => {
      if (finished) return;
      finished = true;
      window.clearTimeout(safetyTimer);
      onDone();
    };
    const safetyTimer = window.setTimeout(safeDone, Math.min(18000, Math.max(4000, text.length * 110)));

    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      const voices = window.speechSynthesis.getVoices();
      // Prefer a natural female voice for KRISHAK in both Hindi and English.
      const femaleHint =
        /(female|woman|swara|kalpana|heera|aditi|lekha|veena|raveena|zira|samantha|karen|tessa|aria|jenny|neerja|google हिन्दी|google hindi)/i;
      const langVoices =
        lang === 'hi'
          ? voices.filter((v) => v.lang.toLowerCase().startsWith('hi'))
          : voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
      const preferredVoice =
        langVoices.find((v) => femaleHint.test(v.name)) ||
        (lang === 'en' ? langVoices.find((v) => v.lang.toLowerCase().includes('en-in')) : undefined) ||
        langVoices[0];
      if (preferredVoice) {
        utter.voice = preferredVoice;
      }
      utter.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
      utter.rate = 1.0;
      utter.onend = safeDone;
      utter.onerror = safeDone;
      window.speechSynthesis.speak(utter);
    } catch {
      safeDone();
    }
  };

  const speakReply = async (text: string, lang: 'en' | 'hi') => {
    if (muted || !text.trim()) {
      setOrbState('IDLE');
      return;
    }

    setOrbState('SPEAKING');
    const finishSpeaking = () => {
      setOrbState('IDLE');
      if (handsFreeRef.current) {
        window.setTimeout(() => {
          startListening(lang);
        }, 350);
      }
    };

    try {
      const res = await fetch('/api/ai/voice-speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, language: lang }),
      });
      if (!res.ok) throw new Error('TTS unavailable');
      const data = await res.json();
      if (!data.audioBase64) throw new Error('Empty TTS audio');

      if (!audioRef.current) {
        audioRef.current = new Audio();
      }
      const el = audioRef.current;
      stopSpeechOutput();
      el.src = `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`;
      el.onended = finishSpeaking;
      el.onerror = () => speakWithWebSpeechFallback(text, lang, finishSpeaking);
      await el.play();
    } catch {
      speakWithWebSpeechFallback(text, lang, finishSpeaking);
    }
  };

  const processTranscript = async (transcript: string) => {
    const clean = transcript.trim();
    if (!clean) {
      setOrbState('IDLE');
      return;
    }
    // A request is already in flight — ignore repeat submits (Enter spam, double
    // click, or a voice transcript racing a typed question) so the thread can
    // never stack up user messages that each wait for the same answer.
    if (busyRef.current) return;
    busyRef.current = true;

    setInterimText('');
    setNoticeMsg(null);
    setCanRetry(false);
    lastQuestionRef.current = clean;
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', text: clean };
    const nextHistory = [...messages, userMsg].slice(-8);
    setMessages(nextHistory);
    setOrbState('PROCESSING');

    let answered = false;
    try {
      // Bound the wait. Without this a stalled provider leaves the conversation
      // on "thinking" forever, showing the user's message and no reply.
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 30_000);
      let res: Response;
      try {
        res = await fetch('/api/ai/voice-intent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            transcript: clean,
            language,
            voiceLocale: voiceLang,
            history: nextHistory.map((m) => ({ role: m.role, text: m.text })),
            farmContext,
          }),
          signal: controller.signal,
        });
      } finally {
        window.clearTimeout(timeoutId);
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not interpret request');
      }

      const replyLang: 'en' | 'hi' =
        data.detectedLanguage === 'hi' || data.detectedLanguage === 'en'
          ? data.detectedLanguage
          : voiceLang;
      const reply =
        replyLang === 'hi'
          ? data.replyHi || data.replyEn
          : data.replyEn || data.replyHi;

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: reply,
      };
      setMessages((prev) => [...prev, assistantMsg].slice(-12));
      answered = true;
      // The answer is on screen — release the guard so the farmer can ask the
      // next question while this one is still being spoken.
      busyRef.current = false;

      const action = data.action as VoiceResponseAction;
      if (action && action !== 'CHAT_REPLY') {
        // The assistant is about to open a map / land view — surface an honest
        // "fetching land data" state while that navigation is applied.
        setOrbState('FETCHING');
        onExecuteAction(action as VoiceAction, {
          searchQuery: data.searchQuery,
          targetLanguage: data.targetLanguage,
          disasterType: data.disasterType,
        });
        await new Promise((resolve) => window.setTimeout(resolve, 520));
      }

      await speakReply(reply, data.targetLanguage || replyLang);
    } catch (err) {
      busyRef.current = false;
      if (answered) {
        // Only the spoken playback failed; the reply itself is already shown.
        setOrbState('IDLE');
        return;
      }

      const timedOut = err instanceof Error && err.name === 'AbortError';
      const serverMessage = timedOut
        ? voiceLang === 'hi'
          ? 'सहायक से जवाब आने में बहुत देर हो गई।'
          : 'The assistant took too long to answer.'
        : err instanceof Error && err.message
          ? err.message
          : '';
      const local = parseVoiceCommandDeterministic(clean);
      const reply = local
        ? voiceLang === 'hi'
          ? local.replyHi
          : local.replyEn
        : serverMessage ||
          (voiceLang === 'hi'
            ? 'माफ़ कीजिए, अभी सर्वर से संपर्क नहीं हो पा रहा है। कृपया दोबारा बोलें या लिखें।'
            : 'Sorry, I could not reach the assistant right now. Please try again.');

      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', text: reply },
      ]);
      setOrbState('ERROR');
      if (!local) {
        setNoticeMsg(reply);
        setCanRetry(true);
      }

      if (local && local.action !== 'CHAT_REPLY') {
        onExecuteAction(local.action as VoiceAction, {
          searchQuery: local.searchQuery,
          targetLanguage: local.targetLanguage,
          disasterType: local.disasterType,
        });
      }
      await speakReply(reply, local?.targetLanguage || voiceLang);
    }
  };

  const blobToBase64 = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = String(reader.result || '');
        resolve(res.split(',')[1] || '');
      };
      reader.onerror = () => reject(new Error('Audio read failed'));
      reader.readAsDataURL(blob);
    });

  const startMediaRecorderFallback = async (targetLang: 'hi' | 'en') => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setOrbState('IDLE');
      setNoticeMsg(
        targetLang === 'hi'
          ? 'माइक उपलब्ध नहीं है। आप नीचे हिंदी में लिखकर या चिप्स दबाकर बात कर सकते हैं।'
          : 'Microphone unavailable in this browser. Type below or tap a starter prompt.'
      );
      inputRef.current?.focus();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      recordedChunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const chunks = recordedChunksRef.current;
        const type = recorder.mimeType || 'audio/webm';
        cleanupMediaRecorder();
        if (!chunks.length) {
          setOrbState('IDLE');
          return;
        }
        setOrbState('PROCESSING');
        try {
          const audioBlob = new Blob(chunks, { type });
          const audioBase64 = await blobToBase64(audioBlob);
          const trRes = await fetch('/api/ai/voice-transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64, mimeType: type, language: targetLang }),
          });
          const trData = await trRes.json();
          if (trRes.ok && trData.transcript) {
            await processTranscript(trData.transcript);
          } else {
            throw new Error(trData.error || 'Could not understand audio');
          }
        } catch {
          setOrbState('IDLE');
          setNoticeMsg(
            targetLang === 'hi'
              ? 'आवाज़ साफ़ नहीं सुनी जा सकी। कृपया माइक दबाकर दोबारा बोलें या लिखें।'
              : 'Could not transcribe audio. Please speak clearly or type below.'
          );
        }
      };

      setOrbState('RECORDING');
      setNoticeMsg(null);
      recorder.start();

      // Voice-activity silence auto-stop so user only clicks once
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 512;
          source.connect(analyser);
          const buf = new Uint8Array(analyser.fftSize);
          let heardSpeech = false;
          let silentTicks = 0;

          vadTimerRef.current = window.setInterval(() => {
            if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== 'recording') return;
            analyser.getByteTimeDomainData(buf);
            let sum = 0;
            for (let i = 0; i < buf.length; i += 1) {
              const v = (buf[i] - 128) / 128;
              sum += v * v;
            }
            const rms = Math.sqrt(sum / buf.length);
            if (rms > 0.025) {
              heardSpeech = true;
              silentTicks = 0;
            } else if (heardSpeech) {
              silentTicks += 1;
              if (silentTicks >= 12) {
                // ~1.5s silence after speech -> auto-send
                mediaRecorderRef.current.stop();
              }
            }
          }, 125);
        }
      } catch {
        // Fallback to max timeout if AudioContext unavailable
      }

      // Max 9s safety cap
      recordTimerRef.current = window.setTimeout(() => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
          mediaRecorderRef.current.stop();
        }
      }, 9000);
    } catch {
      cleanupMediaRecorder();
      setOrbState('IDLE');
      setNoticeMsg(
        targetLang === 'hi'
          ? 'माइक की अनुमति नहीं मिली। ब्राउज़र में माइक Allow करें या नीचे लिखकर बात करें।'
          : 'Microphone permission denied. Allow microphone access or type your question below.'
      );
      inputRef.current?.focus();
    }
  };

  const startListening = (langOverride?: 'hi' | 'en') => {
    const targetLang = langOverride ?? voiceLang;
    setNoticeMsg(null);
    stopSpeechOutput();

    if (orbState === 'LISTENING') {
      recognitionRef.current?.stop();
      return;
    }
    if (orbState === 'RECORDING') {
      mediaRecorderRef.current?.stop();
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      void startMediaRecorderFallback(targetLang);
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = targetLang === 'hi' ? 'hi-IN' : 'en-IN';
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      interimRef.current = '';
      handledFinalRef.current = false;

      rec.onresult = (event) => {
        let interim = '';
        let finalText = '';
        for (let i = 0; i < event.results.length; i += 1) {
          const item = event.results[i];
          const text = item[0]?.transcript || '';
          if (item.isFinal) {
            finalText += `${text} `;
          } else {
            interim += text;
          }
        }
        interimRef.current = interim.trim();
        setInterimText(interimRef.current);

        if (finalText.trim() && !handledFinalRef.current) {
          handledFinalRef.current = true;
          interimRef.current = '';
          setInterimText('');
          try {
            rec.stop();
          } catch {
            // ignore
          }
          void processTranscript(finalText.trim());
        }
      };

      rec.onerror = (event) => {
        recognitionRef.current = null;
        if (event.error === 'aborted') {
          setOrbState('IDLE');
          return;
        }
        if (
          event.error === 'network' ||
          event.error === 'service-not-allowed' ||
          event.error === 'language-not-supported'
        ) {
          // Automatically fall back to MediaRecorder + Gemini 3.5 Transcribe
          void startMediaRecorderFallback(targetLang);
          return;
        }
        if (event.error === 'not-allowed' || event.error === 'audio-capture') {
          setOrbState('IDLE');
          setNoticeMsg(
            targetLang === 'hi'
              ? 'माइक की अनुमति नहीं मिली। कृपया माइक Allow करें या नीचे लिखकर बात करें।'
              : 'Microphone permission unavailable. Please allow mic access or type below.'
          );
          inputRef.current?.focus();
          return;
        }
        if (event.error === 'no-speech') {
          setOrbState('IDLE');
          setNoticeMsg(
            targetLang === 'hi'
              ? 'कोई आवाज़ सुनाई नहीं दी। माइक दबाकर फिर से बोलें।'
              : 'No speech detected. Tap the mic and try again.'
          );
          return;
        }
        void startMediaRecorderFallback(targetLang);
      };

      rec.onend = () => {
        recognitionRef.current = null;
        const leftover = interimRef.current;
        if (leftover && !handledFinalRef.current) {
          handledFinalRef.current = true;
          interimRef.current = '';
          setInterimText('');
          void processTranscript(leftover);
          return;
        }
        setOrbState((prev) => (prev === 'LISTENING' ? 'IDLE' : prev));
      };

      recognitionRef.current = rec;
      setOrbState('LISTENING');
      rec.start();
    } catch {
      void startMediaRecorderFallback(targetLang);
    }
  };

  const handleOrbClick = () => {
    unlockAudioElement();
    if (!open) {
      setOpen(true);
      // Single-click: immediately start listening in Hindi!
      startListening(voiceLang);
    } else if (orbState === 'LISTENING' || orbState === 'RECORDING') {
      stopAllAudioAndMic();
    } else if (orbState === 'SPEAKING') {
      stopSpeechOutput();
      setOrbState('IDLE');
    } else {
      startListening(voiceLang);
    }
  };

  const quickChips =
    voiceLang === 'hi'
      ? [
          'बाढ़ का नक्शा दिखाओ',
          'मेरी ज़मीन दिखाओ',
          'सबसे ज्यादा खतरे वाले इलाके दिखाओ',
          'मेरे खेत का जोखिम बताओ',
          'मेरे अलर्ट पढ़ो',
        ]
      : [
          'Show the flood map',
          'Show my saved lands',
          'Show the highest-risk areas',
          'What is my farm risk?',
          'Read my alerts',
        ];

  const isListeningNow = orbState === 'LISTENING' || orbState === 'RECORDING';
  // Error visual state — a failed request or a mic/transcription failure while idle
  const isErrorState =
    orbState === 'ERROR' || (!isListeningNow && orbState !== 'PROCESSING' && orbState !== 'SPEAKING' && !open && Boolean(noticeMsg));

  // Siri-style state palette — drives the orb's aurora colours + spin speed
  const orbTheme = isListeningNow
    ? { c1: '#EF4444', c2: '#F97316', c3: '#FDE047', spin: '3.2s' }
    : orbState === 'PROCESSING'
      ? { c1: '#c08b57', c2: '#c7f17b', c3: '#91bd65', spin: '2.2s' }
      : orbState === 'FETCHING'
        ? { c1: '#087F5B', c2: '#22D3EE', c3: '#C6F36B', spin: '1.6s' }
      : orbState === 'SPEAKING'
        ? { c1: '#14B8A6', c2: '#22D3EE', c3: '#c7f17b', spin: '3s' }
        : isErrorState
          ? { c1: '#b45309', c2: '#f59e0b', c3: '#fde68a', spin: '5.5s' }
          : { c1: '#16834a', c2: '#91bd65', c3: '#c7f17b', spin: '11s' };

  const orbStyleVars = {
    '--orb-c1': orbTheme.c1,
    '--orb-c2': orbTheme.c2,
    '--orb-c3': orbTheme.c3,
    '--orb-spin': orbTheme.spin,
  } as React.CSSProperties;

  return (
    <>
      {/* Floating Siri-style Voice Assistant Orb */}
      <div className="fixed bottom-[72px] right-3 lg:bottom-6 lg:right-6 z-40">
        <button
          type="button"
          onClick={handleOrbClick}
          aria-label={t('voice.title')}
          data-testid="voice-orb-trigger"
          style={orbStyleVars}
          className="kr-siri-orb group h-14 w-14 lg:h-16 lg:w-16 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#c7f17b]"
        >
          {/* Layered aurora + animated blue flame aura */}
          <span
            aria-hidden="true"
            className={`kr-siri-flame ${
              isListeningNow || orbState === 'SPEAKING' ? 'kr-siri-flame--active' : ''
            }`}
          />
          <span aria-hidden="true" className="kr-siri-halo" />
          <span aria-hidden="true" className="kr-siri-blob" />
          <span aria-hidden="true" className="kr-siri-orbit" />

          {/* Emitting pulse rings while hearing / speaking */}
          {(isListeningNow || orbState === 'SPEAKING') && (
            <>
              <span aria-hidden="true" className="kr-siri-ring" />
              <span aria-hidden="true" className="kr-siri-ring" style={{ animationDelay: '0.65s' }} />
              <span aria-hidden="true" className="kr-siri-ring" style={{ animationDelay: '1.3s' }} />
            </>
          )}

          {/* Glass core + state icon */}
          <span className="kr-siri-core h-full w-full flex items-center justify-center">
            <motion.span
              animate={{
                scale: isListeningNow || orbState === 'SPEAKING' ? [1, 1.14, 1] : 1,
              }}
              transition={{
                repeat: Infinity,
                duration: isListeningNow ? 0.8 : 2.6,
                ease: 'easeInOut',
              }}
              className="relative flex items-center justify-center"
            >
              {isListeningNow ? (
                <MicOff className="w-5 h-5 lg:w-6 lg:h-6 text-[#FDE047]" />
              ) : orbState === 'PROCESSING' ? (
                <Sparkles className="w-5 h-5 lg:w-6 lg:h-6 text-[#c7f17b]" />
              ) : orbState === 'FETCHING' ? (
                <MapPin className="w-5 h-5 lg:w-6 lg:h-6 text-[#C6F36B]" />
              ) : orbState === 'SPEAKING' ? (
                <Volume2 className="w-5 h-5 lg:w-6 lg:h-6 text-[#c7f17b]" />
              ) : (
                <Mic className="w-5 h-5 lg:w-6 lg:h-6 text-[#c7f17b]" />
              )}
            </motion.span>
          </span>
        </button>
      </div>

      {/* Frosted Glass Conversational Assistant Panel */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ y: 24, scale: 0.94 }}
            animate={{ y: 0, scale: 1 }}
            exit={{ y: 24, scale: 0.94 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="fixed bottom-32 right-3 lg:bottom-24 lg:right-6 z-50 w-[calc(100vw-1.5rem)] max-w-md rounded-3xl bg-[#103c2d]/95 backdrop-blur-xl text-[#f5f7f2] border border-[#c7f17b]/25 shadow-2xl p-4 sm:p-5 flex flex-col max-h-[74vh]"
          >
            {/* Header + Single-Tap Voice Language Toggle + Mute */}
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white">
                  {voiceLang === 'hi' ? 'कृषक वॉयस सहायक' : t('voice.title')}
                </h2>
                <p className="text-[11px] text-[#f5f7f2]/75">
                  {voiceLang === 'hi'
                    ? 'एक क्लिक में हिंदी में बात करें या सवाल लिखें'
                    : 'Single-click to talk in Hindi or English'}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const next = voiceLang === 'hi' ? 'en' : 'hi';
                    setVoiceLang(next);
                    if (isListeningNow) {
                      stopAllAudioAndMic();
                      window.setTimeout(() => startListening(next), 150);
                    }
                  }}
                  aria-label="Toggle voice language"
                  className="rounded-xl bg-white/15 hover:bg-white/25 px-2.5 py-1.5 text-[11px] font-bold text-[#c7f17b] min-h-[34px]"
                >
                  {voiceLang === 'hi' ? 'हिन्दी' : 'English'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextMuted = !muted;
                    setMuted(nextMuted);
                    if (nextMuted) stopSpeechOutput();
                  }}
                  aria-label={muted ? 'Unmute voice' : 'Mute voice'}
                  className="rounded-xl p-1.5 text-white/80 hover:text-white hover:bg-white/10 min-h-[34px] min-w-[34px] flex items-center justify-center"
                >
                  {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  aria-label="Close voice assistant"
                  onClick={() => {
                    stopAllAudioAndMic();
                    setOpen(false);
                  }}
                  className="rounded-xl p-1.5 text-white/75 hover:text-white hover:bg-white/10 min-h-[34px] min-w-[34px] flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Active Listening / Speaking Control Bar */}
            <div className="mt-3 rounded-2xl bg-white/10 border border-white/15 p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    unlockAudioElement();
                    if (isListeningNow) {
                      if (orbState === 'RECORDING') {
                        mediaRecorderRef.current?.stop();
                      } else {
                        recognitionRef.current?.stop();
                      }
                    } else if (orbState === 'SPEAKING') {
                      stopSpeechOutput();
                      setOrbState('IDLE');
                    } else {
                      startListening(voiceLang);
                    }
                  }}
                  className={`h-11 w-11 rounded-full flex items-center justify-center transition-colors shrink-0 ${
                    isListeningNow
                      ? 'bg-red-500 text-white'
                      : orbState === 'SPEAKING'
                      ? 'bg-[#c08b57] text-[#103c2d]'
                      : 'bg-[#c7f17b] text-[#103c2d] hover:bg-[#dcefc0]'
                  }`}
                  aria-label={
                    isListeningNow
                      ? 'Stop listening and send'
                      : orbState === 'SPEAKING'
                      ? 'Stop speaking'
                      : 'Start speaking'
                  }
                >
                  {orbState === 'RECORDING' ? (
                    <Square className="w-4 h-4 fill-current" />
                  ) : isListeningNow ? (
                    <MicOff className="w-5 h-5" />
                  ) : orbState === 'SPEAKING' ? (
                    <Square className="w-4 h-4 fill-current" />
                  ) : (
                    <Mic className="w-5 h-5" />
                  )}
                </button>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#c7f17b] truncate">
                    {orbState === 'RECORDING'
                      ? voiceLang === 'hi'
                        ? 'रिकॉर्ड हो रहा है... बोलकर रोकें'
                        : 'Recording... tap to send'
                      : orbState === 'LISTENING'
                      ? voiceLang === 'hi'
                        ? 'सुन रहा हूँ, हिंदी में बोलिए...'
                        : 'Listening, please speak...'
                      : orbState === 'PROCESSING'
                      ? voiceLang === 'hi'
                        ? 'सोच रहा हूँ...'
                        : 'Thinking...'
                      : orbState === 'FETCHING'
                      ? voiceLang === 'hi'
                        ? 'भूमि डेटा लाया जा रहा है…'
                        : 'Fetching land data…'
                      : orbState === 'SPEAKING'
                      ? voiceLang === 'hi'
                        ? 'कृषक बोल रहा है...'
                        : 'KRISHAK speaking...'
                      : orbState === 'ERROR'
                      ? voiceLang === 'hi'
                        ? 'जवाब नहीं मिला — दोबारा कोशिश करें'
                        : 'No reply — please try again'
                      : voiceLang === 'hi'
                      ? 'बोलने के लिए माइक दबाएं'
                      : 'Tap mic to speak'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setHandsFree((v) => !v)}
                    className="mt-0.5 text-[11px] text-white/75 hover:text-[#c7f17b] underline decoration-dotted"
                  >
                    {voiceLang === 'hi'
                      ? `लगातार बातचीत: ${handsFree ? 'चालू' : 'बंद'}`
                      : `Auto-listen: ${handsFree ? 'On' : 'Off'}`}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1 h-7 shrink-0" aria-hidden="true">
                {[0.4, 0.9, 0.6, 1, 0.5].map((h, idx) => (
                  <motion.span
                    key={idx}
                    animate={
                      isListeningNow || orbState === 'SPEAKING'
                        ? { scaleY: [0.35, h, 0.35] }
                        : { scaleY: 0.3 }
                    }
                    transition={{ repeat: Infinity, duration: 0.55, delay: idx * 0.08 }}
                    className="w-1 h-6 rounded-full bg-[#c7f17b] origin-center"
                  />
                ))}
              </div>
            </div>

            {/* Scrollable Hindi/English Conversation Thread */}
            {(messages.length > 0 || interimText) && (
              <div className="mt-3 flex-1 overflow-y-auto space-y-2 pr-1 max-h-48">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-[#16834a]/60 text-white ml-6'
                        : 'bg-white/10 text-[#f5f7f2] mr-4 flex items-start gap-2'
                    }`}
                  >
                    {msg.role === 'assistant' && (
                      <button
                        type="button"
                        onClick={() => {
                          unlockAudioElement();
                          void speakReply(msg.text, voiceLang);
                        }}
                        aria-label="Play reply audio"
                        className="shrink-0 mt-0.5 text-[#c7f17b] hover:text-white"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <span>{msg.text}</span>
                  </div>
                ))}
                {interimText && (
                  <div className="rounded-2xl px-3 py-2 text-xs bg-[#16834a]/35 text-white/85 ml-6 italic">
                    {interimText}...
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>
            )}

            {noticeMsg && (
              <div className="mt-2.5 rounded-xl bg-amber-400/15 border border-amber-300/35 px-3 py-2 text-[11px] text-amber-100">
                {noticeMsg}
                {canRetry && (
                  <button
                    type="button"
                    onClick={() => {
                      const q = lastQuestionRef.current;
                      if (q) {
                        unlockAudioElement();
                        void processTranscript(q);
                      }
                    }}
                    className="mt-2 block rounded-lg border border-amber-200/40 bg-amber-300/20 px-3 py-1.5 text-[11px] font-bold text-amber-50 hover:bg-amber-300/30"
                  >
                    {voiceLang === 'hi' ? 'फिर कोशिश करें' : 'Retry'}
                  </button>
                )}
              </div>
            )}

            {/* Typed / Quick Question Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                unlockAudioElement();
                const val = textInput;
                setTextInput('');
                void processTranscript(val);
              }}
              className="mt-3 flex items-center gap-2"
            >
              <input
                ref={inputRef}
                type="text"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder={
                  voiceLang === 'hi'
                    ? 'यहाँ हिंदी में पूछें, जैसे: आज मौसम कैसा है?'
                    : t('voice.placeholder')
                }
                aria-label={
                  voiceLang === 'hi'
                    ? 'यहाँ हिंदी में पूछें, जैसे: आज मौसम कैसा है?'
                    : t('voice.placeholder')
                }
                className="flex-1 rounded-xl bg-white/10 border border-white/20 px-3 py-2.5 text-xs text-white placeholder:text-white/55 focus:outline-none focus:ring-2 focus:ring-[#c7f17b]"
              />
              <button
                type="submit"
                className="rounded-xl bg-[#c7f17b] px-3.5 py-2.5 text-xs font-bold text-[#103c2d] hover:bg-[#dcefc0] min-h-[40px] flex items-center gap-1 shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                {voiceLang === 'hi' ? 'पूछें' : 'Send'}
              </button>
            </form>

            {/* Quick Conversation Starters */}
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {quickChips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => {
                    unlockAudioElement();
                    void processTranscript(chip);
                  }}
                  className="rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-[11px] font-medium text-[#f5f7f2] transition-colors text-left"
                >
                  {chip}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
