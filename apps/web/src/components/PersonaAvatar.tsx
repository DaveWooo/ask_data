import React from 'react';
import type { PersonaVariant } from '@/types/askdata';

const PALETTES: Record<
  PersonaVariant,
  { bg: string; shirt: string; hair: string; skin: string; accent: string }
> = {
  funnel: { bg: '#E8F2FC', shirt: '#E9DFD3', hair: '#2D241E', skin: '#F4D2BE', accent: '#0E70C0' },
  roi: { bg: '#EAF4F0', shirt: '#2E3A59', hair: '#1E242B', skin: '#F0CAB4', accent: '#0E8A63' },
  finance: { bg: '#F2EFEA', shirt: '#7A8C78', hair: '#2C241E', skin: '#F5D6C3', accent: '#475569' },
  market: { bg: '#EEF2FF', shirt: '#3B4252', hair: '#231D1A', skin: '#F3D0BC', accent: '#4F46E5' },
  ops: { bg: '#EBF5FB', shirt: '#1E4068', hair: '#1E2226', skin: '#EBC2AA', accent: '#0284C7' },
  growth: { bg: '#F3EFFA', shirt: '#D9DCE6', hair: '#2B211B', skin: '#F6D8C7', accent: '#7C3AED' },
  exec: { bg: '#EDF2F7', shirt: '#1F2937', hair: '#1C1B1A', skin: '#F2CEB8', accent: '#0E70C0' },
  alert: { bg: '#FEF3E7', shirt: '#3D5A80', hair: '#3B3F46', skin: '#DFAF92', accent: '#D97706' },
  quality: { bg: '#EAF6F6', shirt: '#6C8EAD', hair: '#28201B', skin: '#F4D4C2', accent: '#0D9488' },
};

export function PersonaAvatar({ variant, size = 44 }: { variant: PersonaVariant; size?: number }) {
  const p = PALETTES[variant] || PALETTES.funnel;
  const isShort = ['roi', 'ops', 'exec', 'alert'].includes(variant);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 56 56"
      style={{ background: p.bg, borderRadius: size <= 28 ? 8 : 12, flexShrink: 0 }}
      aria-hidden="true"
    >
      <ellipse cx="28" cy="54" rx="18" ry="15" fill={p.shirt} />
      {isShort ? (
        <>
          <path d="M24 37h8l-4 7z" fill="#FFFFFF" />
          <path d="M27.3 39h1.4l.8 7h-3z" fill={p.accent} />
        </>
      ) : (
        <path d="M22 37l6 7 6-7" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
      )}
      <rect x="24.5" y="31" width="7" height="8" rx="3" fill={p.skin} />
      {isShort ? (
        <path d="M16 24c0-9 5-13 12-13s12 4 12 13c0-3-2-7-6-8-4 2-10 2-14 0-2 2-4 5-4 8z" fill={p.hair} />
      ) : (
        <path d="M14 34c0-14 4-23 14-23s14 9 14 23c0 3-1 5-2 6H16c-1-1-2-3-2-6z" fill={p.hair} />
      )}
      <ellipse cx="28" cy="24" rx="9" ry="10.5" fill={p.skin} />
      {isShort ? (
        <path d="M18.5 21c1-6 4.5-9 9.5-9 4.5 0 8 2.5 9.5 8-3-3-7-4-11-3-3 .8-6 2-8 4z" fill={p.hair} />
      ) : (
        <path d="M19 22c2-7 6-9 9-9 4 0 8 2 9 9-2.5-3.5-5.5-5-9-5s-6.5 1.5-9 5z" fill={p.hair} />
      )}
      <circle cx="24.5" cy="24.5" r="1.2" fill="#2A2420" />
      <circle cx="31.5" cy="24.5" r="1.2" fill="#2A2420" />
      <path d="M25.2 29.3c1.6 1.2 4 1.2 5.6 0" fill="none" stroke="#B77965" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

export function WelcomeHeroArt() {
  return (
    <svg width="92" height="56" viewBox="0 0 96 58" fill="none" style={{ flexShrink: 0 }} aria-hidden="true">
      <rect x="16" y="10" width="48" height="36" rx="8" fill="var(--card)" stroke="var(--border)" strokeWidth="1.5" />
      <path d="M25 36l9-9 7 6 12-13" stroke="var(--primary)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="53" cy="20" r="2.8" fill="var(--primary)" />
      <rect x="57" y="4" width="29" height="20" rx="6" fill="var(--surface)" stroke="var(--border)" strokeWidth="1.2" />
      <path d="M64 11h14M64 16h9" stroke="var(--fg-muted)" strokeWidth="1.6" strokeLinecap="round" opacity="0.65" />
      <circle cx="9" cy="24" r="2.5" fill="var(--primary)" opacity="0.35" />
      <circle cx="80" cy="40" r="3" fill="var(--success)" opacity="0.35" />
    </svg>
  );
}
