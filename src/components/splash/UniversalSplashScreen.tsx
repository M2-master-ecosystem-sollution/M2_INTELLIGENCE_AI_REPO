/**
 * M2 Master Software and Digital Solutions
 * Universal Splash Screen Engine — Full-bleed dark luminous wave Welcome / Splash Page
 * shown before each app's own Login Page.
 * Reuses a single engine across every M2 Ecosystem app while preserving distinct branding
 * and completely independent Login / Authentication systems.
 */

import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  Cpu,
  GraduationCap,
  HeartPulse,
  Sparkles,
  Wallet,
} from 'lucide-react';
import {
  ACTIVE_M2_SPLASH_ID,
  getM2AppSplashConfig,
  type M2AppSplashConfig,
  type M2AppSplashId,
  type M2SplashIconKey,
} from './m2SplashRegistry.js';

const INTELLIGENCE_HERO_IMAGE =
  '/assets/aistudio/file_0000000044249210b28198dc152a69f3_23354be4.jpg';

export interface UniversalSplashScreenProps {
  /** Select a preset M2 app identity from the registry. Defaults to ACTIVE_M2_SPLASH_ID. */
  appId?: M2AppSplashId;
  /** Optional custom config override for future M2 apps. */
  configOverride?: M2AppSplashConfig;
  /** True while the app is still checking the initial session in the background. */
  isCheckingSession?: boolean;
  /** Triggered when the user presses Enter Portal to open this app's own Login Page. */
  onEnterPortal: () => void;
}

function SplashGlyph({ iconKey }: { iconKey: M2SplashIconKey }) {
  const iconClass = 'w-11 h-11 text-white drop-shadow-[0_2px_10px_rgba(255,255,255,0.28)]';
  switch (iconKey) {
    case 'wallet':
      return <Wallet className={iconClass} strokeWidth={2.1} />;
    case 'graduation':
      return <GraduationCap className={iconClass} strokeWidth={2.1} />;
    case 'chart':
      return <BarChart3 className={iconClass} strokeWidth={2.1} />;
    case 'hospital':
      return <HeartPulse className={iconClass} strokeWidth={2.1} />;
    case 'hotel':
      return <Building2 className={iconClass} strokeWidth={2.1} />;
    case 'book':
      return <BookOpen className={iconClass} strokeWidth={2.1} />;
    case 'cpu':
      return <Cpu className={iconClass} strokeWidth={2.1} />;
    case 'm2_ai':
    default:
      return (
        <div className="relative flex items-center justify-center">
          <span className="text-[30px] font-black tracking-tight text-white leading-none drop-shadow-[0_2px_12px_rgba(255,255,255,0.35)]">
            M2
          </span>
          <Sparkles
            className="w-4 h-4 text-white/95 absolute -top-2.5 -right-3 drop-shadow-[0_0_8px_rgba(255,255,255,0.75)]"
            strokeWidth={2.2}
          />
        </div>
      );
  }
}

const IntelligencePortalSplash: React.FC<{
  config: M2AppSplashConfig;
  isCheckingSession?: boolean;
  onEnterPortal: () => void;
}> = ({ config, isCheckingSession = false, onEnterPortal }) => {
  const [heroImageFailed, setHeroImageFailed] = useState(false);
  const { theme } = config;

  return (
    <div
      id={`m2-splash-${config.id}`}
      style={{ background: theme.bgStyle }}
      className="min-h-screen w-screen relative overflow-hidden flex flex-col items-center justify-between select-none text-white"
    >
      {/* Ambient royal violet & electric blue depth glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_24%_28%,rgba(59,130,246,0.28)_0%,transparent_42%),radial-gradient(circle_at_72%_24%,rgba(168,85,247,0.32)_0%,transparent_44%),radial-gradient(ellipse_85%_40%_at_50%_100%,rgba(124,58,237,0.36)_0%,transparent_72%)]"
      />

      {/* Top brand lockup matching the M2 Intelligence AI header */}
      <motion.header
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-20 w-full max-w-[780px] mx-auto px-5 sm:px-8 pt-6 sm:pt-8 pb-2 flex items-center justify-center sm:justify-start gap-3.5 sm:gap-4"
      >
        <div
          role="img"
          aria-label={config.name}
          style={{
            background: theme.iconTileGradient,
            boxShadow: theme.iconGlowShadow,
          }}
          className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center border border-white/30 shrink-0"
        >
          <span className="text-[19px] sm:text-[21px] font-black tracking-tight text-white leading-none drop-shadow-[0_2px_10px_rgba(255,255,255,0.35)]">
            M2
          </span>
          <Sparkles
            className="w-3 h-3 text-white/95 absolute top-1.5 right-2 drop-shadow-[0_0_6px_rgba(255,255,255,0.8)]"
            strokeWidth={2.4}
          />
        </div>

        <div className="min-w-0 text-left">
          <div className="text-[20px] sm:text-[24px] font-bold tracking-tight leading-tight text-white whitespace-nowrap">
            {config.name}
          </div>
          <p className="text-[10.5px] sm:text-[11.5px] font-medium tracking-[0.14em] text-purple-100/85 uppercase mt-0.5 truncate">
            AI Research &amp; Development Platform
          </p>
        </div>
      </motion.header>

      {/* Center focal artwork from user's attached image, cleanly framed & edge-feathered */}
      <main className="relative z-10 w-full flex-1 flex flex-col items-center justify-center px-0 sm:px-6 -mt-2 sm:-mt-3">
        <motion.div
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="relative w-full max-w-[780px] mx-auto overflow-hidden"
          style={{ aspectRatio: '505 / 207' }}
        >
          {heroImageFailed ? (
            <div className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(circle_at_50%_50%,rgba(139,92,246,0.35)_0%,rgba(15,5,42,0.92)_70%)]">
              <div
                style={{
                  background: theme.iconTileGradient,
                  boxShadow: theme.iconGlowShadow,
                }}
                className="w-24 h-24 rounded-3xl flex items-center justify-center border border-white/25"
              >
                <SplashGlyph iconKey={config.iconKey} />
              </div>
            </div>
          ) : (
            <div
              className="absolute inset-0 overflow-hidden"
              style={{
                WebkitMaskImage:
                  'linear-gradient(to right, transparent 0%, black 7%, black 92%, transparent 100%)',
                maskImage:
                  'linear-gradient(to right, transparent 0%, black 7%, black 92%, transparent 100%)',
              }}
            >
              <img
                src={INTELLIGENCE_HERO_IMAGE}
                alt="M2 Intelligence AI researcher interacting with a holographic AI brain interface"
                referrerPolicy="no-referrer"
                onError={() => setHeroImageFailed(true)}
                className="absolute max-w-none select-none pointer-events-none"
                style={{
                  width: '103.8%',
                  height: 'auto',
                  left: '0%',
                  top: '-28.6%',
                }}
              />
            </div>
          )}

          {/* Soft vertical blend scrims so top & bottom dissolve seamlessly into the cosmic violet canvas */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[12%] bg-gradient-to-b from-[#17083d]/75 via-[#17083d]/25 to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[34%] bg-gradient-to-t from-[#0d0428] via-[#120636]/70 to-transparent"
          />
        </motion.div>

        {/* Crisp HTML Welcome copy overlapping the feathered lower edge of the portrait */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-20 -mt-5 sm:-mt-8 px-6 text-center max-w-xl w-full flex flex-col items-center"
        >
          <h1 className="font-bold tracking-tight leading-[1.12] text-balance drop-shadow-[0_6px_24px_rgba(7,2,23,0.9)]">
            <span className="block text-[30px] sm:text-[40px] text-white">
              Welcome to
            </span>
            <span
              style={{ color: theme.titleAccentColor }}
              className="block text-[34px] sm:text-[46px] mt-0.5 drop-shadow-[0_0_26px_rgba(216,180,254,0.45)]"
            >
              {config.name}
            </span>
          </h1>

          <p className="mt-3.5 text-[14px] sm:text-[16px] text-purple-50/90 leading-relaxed max-w-[440px] font-normal text-balance">
            {config.subtitle}
          </p>
        </motion.div>
      </main>

      {/* Bottom segmented progress bar, sweeping violet silk waves & Enter Portal button */}
      <div className="relative z-20 w-full flex flex-col items-center gap-6 pt-5 pb-9 sm:pb-12 px-6">
        {/* Sweeping luminous violet silk ribbons behind the Enter Portal button */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[170px] sm:h-[210px] overflow-hidden -z-10"
        >
          <svg
            viewBox="0 0 1440 240"
            preserveAspectRatio="none"
            className="w-full h-full"
          >
            <defs>
              <linearGradient id="m2-intel-wave-fill" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#9333ea" stopOpacity="0.28" />
                <stop offset="65%" stopColor="#4c1d95" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#1a063b" stopOpacity="0.72" />
              </linearGradient>
              <linearGradient id="m2-intel-wave-stroke-1" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#c084fc" stopOpacity="0.88" />
                <stop offset="32%" stopColor="#7e22ce" stopOpacity="0.45" />
                <stop offset="68%" stopColor="#e879f9" stopOpacity="0.55" />
                <stop offset="100%" stopColor="#d8b4fe" stopOpacity="0.92" />
              </linearGradient>
              <linearGradient id="m2-intel-wave-stroke-2" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#a855f7" stopOpacity="0.35" />
                <stop offset="50%" stopColor="#d8b4fe" stopOpacity="0.6" />
                <stop offset="100%" stopColor="#9333ea" stopOpacity="0.28" />
              </linearGradient>
            </defs>

            <path
              d="M0,78 C210,165 440,218 710,178 C980,138 1220,74 1440,52 L1440,240 L0,240 Z"
              fill="url(#m2-intel-wave-fill)"
            />
            <path
              d="M0,76 C220,170 460,218 720,178 C990,136 1230,72 1440,50"
              fill="none"
              stroke="url(#m2-intel-wave-stroke-1)"
              strokeWidth="3"
            />
            <path
              d="M0,122 C260,185 520,215 800,192 C1080,170 1290,118 1440,95"
              fill="none"
              stroke="url(#m2-intel-wave-stroke-2)"
              strokeWidth="1.8"
            />
          </svg>
        </div>

        {/* 4-segment violet progress indicator matching the attached design */}
        <div
          role="progressbar"
          aria-label={isCheckingSession ? 'Loading M2 Intelligence AI' : 'M2 Intelligence AI ready'}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={isCheckingSession ? 60 : 100}
          className="w-[min(320px,78vw)] h-2 rounded-full bg-white/14 overflow-hidden flex items-center gap-0.5 p-0.5 shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)]"
        >
          <motion.span
            initial={{ opacity: 0.55 }}
            animate={isCheckingSession ? { opacity: [0.65, 1, 0.65] } : { opacity: 1 }}
            transition={{ duration: 1.5, repeat: isCheckingSession ? Infinity : 0 }}
            className="h-full flex-1 rounded-l-full bg-gradient-to-r from-[#f0abfc] to-[#d946ef] shadow-[0_0_10px_rgba(240,171,252,0.75)]"
          />
          <motion.span
            initial={{ opacity: 0.4 }}
            animate={isCheckingSession ? { opacity: [0.45, 0.95, 0.45] } : { opacity: 0.95 }}
            transition={{ duration: 1.5, delay: 0.2, repeat: isCheckingSession ? Infinity : 0 }}
            className="h-full flex-1 bg-gradient-to-r from-[#d8b4fe] to-[#a855f7]"
          />
          <motion.span
            initial={{ opacity: 0.25 }}
            animate={isCheckingSession ? { opacity: [0.25, 0.65, 0.25] } : { opacity: 0.65 }}
            transition={{ duration: 1.5, delay: 0.4, repeat: isCheckingSession ? Infinity : 0 }}
            className="h-full flex-1 bg-gradient-to-r from-[#9333ea] to-[#7c3aed]"
          />
          <span className="h-full flex-1 rounded-r-full bg-white/18" />
        </div>

        {/* Glowing outlined Enter Portal button */}
        <motion.button
          id="m2-splash-enter-portal-btn"
          type="button"
          onClick={onEnterPortal}
          whileHover={{ scale: 1.035, y: -1 }}
          whileTap={{ scale: 0.975 }}
          style={{
            backgroundColor: theme.buttonBgColor,
            borderColor: theme.buttonBorderColor,
            boxShadow: `0 0 0 1px rgba(168, 85, 247, 0.42), 0 0 28px ${theme.buttonGlowColor}, 0 14px 32px rgba(7, 2, 23, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.18)`,
          }}
          className="inline-flex items-center justify-center gap-3 min-w-[230px] sm:min-w-[258px] px-9 py-3.5 rounded-full border-2 text-white text-[16px] sm:text-[17px] font-bold tracking-wide backdrop-blur-md cursor-pointer transition-all duration-200 hover:brightness-115 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0d0428] whitespace-nowrap"
        >
          <span>{config.ctaLabel}</span>
          <ArrowRight className="w-5 h-5" strokeWidth={2.5} aria-hidden="true" />
        </motion.button>
      </div>
    </div>
  );
};

export const UniversalSplashScreen: React.FC<UniversalSplashScreenProps> = ({
  appId = ACTIVE_M2_SPLASH_ID,
  configOverride,
  isCheckingSession = false,
  onEnterPortal,
}) => {
  const resolvedAppId: M2AppSplashId = appId;
  const config = configOverride ?? getM2AppSplashConfig(resolvedAppId);

  if (config.id === 'intelligence') {
    return (
      <IntelligencePortalSplash
        config={config}
        isCheckingSession={isCheckingSession}
        onEnterPortal={onEnterPortal}
      />
    );
  }

  const { theme } = config;
  const gradId = `m2-wave-${config.id}`;

  return (
    <div
      id={`m2-splash-${config.id}`}
      style={{ background: theme.bgStyle }}
      className="min-h-screen w-screen relative overflow-hidden flex flex-col items-center justify-between px-6 py-10 sm:py-14 select-none text-white"
    >
      {/* Center ambient radial aura behind the icon */}
      <div
        aria-hidden="true"
        style={{
          background: `radial-gradient(circle at 50% 42%, ${theme.centerGlowHex} 0%, transparent 48%)`,
        }}
        className="pointer-events-none absolute inset-0"
      />

      {/* Mid-screen sweeping luminous ribbon waves behind the icon */}
      <motion.svg
        aria-hidden="true"
        viewBox="0 0 1440 420"
        preserveAspectRatio="none"
        initial={{ opacity: 0.65, x: -16 }}
        animate={{ opacity: [0.68, 0.92, 0.68], x: [0, 12, 0] }}
        transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute left-0 right-0 top-[21%] w-[108%] -ml-[4%] h-[36vh] min-h-[220px]"
      >
        <defs>
          <linearGradient id={`${gradId}-mid-line`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={theme.waveSecondaryHex} stopOpacity="0.18" />
            <stop offset="30%" stopColor={theme.wavePrimaryHex} stopOpacity="0.88" />
            <stop offset="50%" stopColor="#ffffff" stopOpacity="0.72" />
            <stop offset="72%" stopColor={theme.wavePrimaryHex} stopOpacity="0.92" />
            <stop offset="100%" stopColor={theme.waveSecondaryHex} stopOpacity="0.15" />
          </linearGradient>
          <linearGradient id={`${gradId}-mid-fill`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={theme.wavePrimaryHex} stopOpacity="0.22" />
            <stop offset="100%" stopColor={theme.wavePrimaryHex} stopOpacity="0" />
          </linearGradient>
        </defs>

        <path
          d="M0,120 C240,290 480,295 720,190 C980,75 1200,90 1440,210 L1440,360 C1180,240 960,215 720,255 C460,300 220,300 0,175 Z"
          fill={`url(#${gradId}-mid-fill)`}
        />
        <path
          d="M0,122 C230,285 480,292 720,188 C980,76 1210,88 1440,206"
          fill="none"
          stroke={`url(#${gradId}-mid-line)`}
          strokeWidth="3.5"
        />
        <path
          d="M0,158 C260,265 495,260 720,208 C960,152 1200,150 1440,260"
          fill="none"
          stroke={theme.wavePrimaryHex}
          strokeOpacity="0.35"
          strokeWidth="1.8"
        />
        <path
          d="M0,98 C250,240 500,255 740,175 C980,95 1195,120 1440,178"
          fill="none"
          stroke={theme.waveSecondaryHex}
          strokeOpacity="0.28"
          strokeWidth="1.5"
        />
      </motion.svg>

      {/* Bottom sweeping aurora waves behind the Enter Portal button */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[34vh] min-h-[200px] overflow-hidden">
        <svg
          viewBox="0 0 1440 320"
          preserveAspectRatio="none"
          className="w-full h-full"
        >
          <defs>
            <linearGradient id={`${gradId}-bot-fill-1`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={theme.wavePrimaryHex} stopOpacity="0.3" />
              <stop offset="55%" stopColor={theme.bottomWaveFillHex} stopOpacity="0.45" />
              <stop offset="100%" stopColor={theme.bottomWaveFillHex} stopOpacity="0.68" />
            </linearGradient>
            <linearGradient id={`${gradId}-bot-fill-2`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={theme.waveSecondaryHex} stopOpacity="0.2" />
              <stop offset="100%" stopColor={theme.bottomWaveFillHex} stopOpacity="0.4" />
            </linearGradient>
            <linearGradient id={`${gradId}-bot-stroke`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={theme.waveSecondaryHex} stopOpacity="0.25" />
              <stop offset="50%" stopColor={theme.wavePrimaryHex} stopOpacity="0.72" />
              <stop offset="100%" stopColor={theme.waveSecondaryHex} stopOpacity="0.2" />
            </linearGradient>
          </defs>

          <path
            d="M0,128 C260,35 540,210 860,150 C1120,100 1310,45 1440,86 L1440,320 L0,320 Z"
            fill={`url(#${gradId}-bot-fill-2)`}
          />
          <path
            d="M0,175 C290,72 560,248 910,172 C1150,120 1320,84 1440,118 L1440,320 L0,320 Z"
            fill={`url(#${gradId}-bot-fill-1)`}
          />
          <path
            d="M0,128 C260,35 540,210 860,150 C1120,100 1310,45 1440,86"
            fill="none"
            stroke={`url(#${gradId}-bot-stroke)`}
            strokeWidth="2.4"
          />
          <path
            d="M0,175 C290,72 560,248 910,172 C1150,120 1320,84 1440,118"
            fill="none"
            stroke={theme.wavePrimaryHex}
            strokeOpacity="0.4"
            strokeWidth="1.4"
          />
        </svg>
      </div>

      {/* Top breathing spacer */}
      <div className="relative z-10 h-6 shrink-0" />

      {/* Centered Hero Identity: Squircle Icon + Welcome Heading + Concise Subtitle */}
      <motion.main
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 flex flex-col items-center text-center max-w-md w-full my-auto"
      >
        <motion.div
          initial={{ scale: 0.82, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="relative mb-8"
        >
          <motion.div
            aria-hidden="true"
            animate={{ scale: [1, 1.14, 1], opacity: [0.42, 0.68, 0.42] }}
            transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
            style={{ backgroundColor: theme.centerGlowHex }}
            className="absolute -inset-3 rounded-[30px] blur-2xl pointer-events-none"
          />
          <div
            role="img"
            aria-label={config.name}
            style={{
              background: theme.iconTileGradient,
              boxShadow: theme.iconGlowShadow,
            }}
            className="relative w-[92px] h-[92px] sm:w-[100px] sm:h-[100px] rounded-[26px] flex items-center justify-center border border-white/25"
          >
            <SplashGlyph iconKey={config.iconKey} />
          </div>
        </motion.div>

        <h1 className="text-[31px] sm:text-[38px] font-bold tracking-tight leading-[1.15] text-white drop-shadow-[0_4px_20px_rgba(2,12,27,0.55)]">
          <span>Welcome to </span>
          <span style={{ color: theme.titleAccentColor }}>{config.name}</span>
        </h1>

        <p className="mt-4 text-[14px] sm:text-[15px] text-slate-200/80 leading-relaxed max-w-[330px] sm:max-w-[370px] font-normal">
          {config.subtitle}
        </p>
      </motion.main>

      {/* Bottom accent bar + Enter Portal Button */}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.48, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 w-full flex flex-col items-center gap-5 pt-6 pb-2 sm:pb-4"
      >
        <div
          aria-hidden="true"
          className="w-[min(220px,62vw)] h-[3px] rounded-full bg-white/18 overflow-hidden"
        >
          <motion.div
            initial={{ x: '-40%', opacity: 0.65 }}
            animate={{ x: '40%', opacity: 1 }}
            transition={{ duration: 2.8, repeat: Infinity, repeatType: 'reverse', ease: 'easeInOut' }}
            style={{ backgroundColor: theme.wavePrimaryHex }}
            className="w-full h-full rounded-full opacity-80"
          />
        </div>

        <motion.button
          id="m2-splash-enter-portal-btn"
          type="button"
          onClick={onEnterPortal}
          whileHover={{ scale: 1.035, y: -1 }}
          whileTap={{ scale: 0.975 }}
          style={{
            backgroundColor: theme.buttonBgColor,
            borderColor: theme.buttonBorderColor,
            boxShadow: `0 10px 28px rgba(2, 12, 27, 0.6), 0 0 22px ${theme.buttonGlowColor}, inset 0 1px 0 rgba(255, 255, 255, 0.14)`,
          }}
          className="px-9 py-3 rounded-xl border text-white text-[13.5px] font-semibold tracking-wide backdrop-blur-md cursor-pointer transition-colors duration-200 hover:brightness-115"
        >
          {config.ctaLabel}
        </motion.button>
      </motion.div>
    </div>
  );
};
