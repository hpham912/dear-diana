import type { EngineStateSnapshot } from '../game/engine';
import { COPY } from './translations';

// Intro cinematic overlay: wife narration subtitles (EN/VI toggle),
// fade-to-black transitions, DEAR DIANA title reveal, Skip button.
// Scene/camera work lives in game/intro.ts; this is only the text layer.
interface IntroOverlayProps {
  intro: NonNullable<EngineStateSnapshot['intro']>;
  onSkip: () => void;
  language: 'en' | 'vi';
  narrationEnabled: boolean;
  subtitlesEnabled: boolean;
  onLanguageChange: (language: 'en' | 'vi') => void;
}

export function IntroOverlay({
  intro,
  onSkip,
  language,
  narrationEnabled,
  subtitlesEnabled,
  onLanguageChange,
}: IntroOverlayProps) {
  const sceneCopy = COPY.introScenes[intro.sceneIndex] ?? COPY.introScenes[0];

  return (
    <div className="pointer-events-none absolute inset-0 z-40">
      {/* Letterbox bars for the cinematic feel. */}
      <div className="absolute inset-x-0 top-0 h-[7vh] bg-black" />
      <div className="absolute inset-x-0 bottom-0 h-[7vh] bg-black" />
      {/* Fade transitions between scenes. */}
      <div
        className="absolute inset-0 bg-black transition-opacity duration-100"
        style={{ opacity: intro.fadeOpacity }}
      />

      {/* Title reveal over the final walk into fog. */}
      {intro.titleOpacity > 0 && (
        <div
          className="absolute inset-x-0 top-[30%] text-center"
          style={{ opacity: intro.titleOpacity }}
        >
          <h1 className="text-5xl font-black tracking-[0.28em] text-stone-100 drop-shadow-[0_4px_18px_rgba(0,0,0,0.95)] md:text-6xl">
            {COPY.introTitle}
          </h1>
        </div>
      )}

      {/* Narration subtitle (Options: narration + subtitles toggles). */}
      {narrationEnabled && subtitlesEnabled && (
      <div className="absolute inset-x-0 bottom-[9vh] flex justify-center px-6">
        <p className="max-w-2xl rounded-md bg-black/55 px-4 py-2.5 text-center text-[15px] leading-relaxed font-medium text-amber-50 italic backdrop-blur-[2px] md:text-base">
          {language === 'vi' ? sceneCopy.vi : sceneCopy.en}
        </p>
      </div>
      )}

      {/* Language toggle + Skip (top corners, inside safe areas). */}
      <div className="pointer-events-auto absolute top-[8.5vh] right-[max(1rem,env(safe-area-inset-right))] flex items-center gap-2">
        <button
          type="button"
          onClick={() => onLanguageChange(language === 'vi' ? 'en' : 'vi')}
          className="rounded-full border border-stone-500/50 bg-black/55 px-3 py-1.5 text-[11px] font-bold tracking-widest text-stone-100 backdrop-blur-sm"
        >
          {language === 'vi' ? 'EN' : 'Tiếng Việt'}
        </button>
        <button
          type="button"
          onClick={onSkip}
          className="rounded-full border border-amber-500/50 bg-black/55 px-4 py-1.5 text-[11px] font-black tracking-widest text-amber-100 uppercase backdrop-blur-sm active:bg-amber-900/70"
        >
          {COPY.introSkip} ▸▸
        </button>
      </div>
    </div>
  );
}
