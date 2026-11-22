import { Inter, Lora, Open_Sans } from 'next/font/google';
import type { FontPreference } from '@/lib/types';

export const loraFont = Lora({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-lora',
  display: 'swap',
});

export const interFont = Inter({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
});

export const openSansFont = Open_Sans({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-open-sans',
  display: 'swap',
});

export const FONT_VARIABLE_CLASSES = `${loraFont.variable} ${interFont.variable} ${openSansFont.variable}`;

export const FONT_STACKS: Record<FontPreference, string> = {
  georgia: "Georgia, 'Times New Roman', serif",
  lora: 'var(--font-lora), Georgia, serif',
  inter: 'var(--font-inter), system-ui, sans-serif',
  open_sans: 'var(--font-open-sans), system-ui, sans-serif',
  arial: 'Arial, Helvetica, sans-serif',
};
