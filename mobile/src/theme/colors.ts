import { createContext, useContext } from 'react';

export type Palette = {
  label: string;
  secondaryLabel: string;
  separator: string;
  background: string;
  groupedBackground: string;
  surface: string;
  destructive: string;
  destructiveBackground: string;
  success: string;
  successBackground: string;
  /** Chữ/biểu tượng đặt trên nền `brand.primary` (hoặc nền `label`). */
  onBrand: string;
};

export type BrandPalette = {
  primary: string;
  secondary: string;
  accent: string;
  sparkle: string;
};

export const lightColors: Palette = {
  label: '#141A3C',
  secondaryLabel: '#6B6F85',
  separator: '#E7E4EE',
  background: '#FBF8F6',
  groupedBackground: '#F3F1F6',
  surface: '#FFFFFF',
  destructive: '#C93434',
  destructiveBackground: '#FFF0F0',
  success: '#26734D',
  successBackground: '#EDF8F1',
  onBrand: '#FFFFFF',
};

/** Nền navy rất tối thay vì đen tuyền, giữ chất ấm của bản sáng; chữ chính đảo thành gần trắng. */
export const darkColors: Palette = {
  label: '#F1EFF7',
  secondaryLabel: '#A4A7BA',
  separator: '#2C3045',
  background: '#0E1022',
  groupedBackground: '#14172B',
  surface: '#1A1E34',
  destructive: '#FF7070',
  destructiveBackground: '#3A1B22',
  success: '#62C793',
  successBackground: '#13301F',
  onBrand: '#141A3C',
};

/** Fitsy: navy chủ đạo, tím nhấn, hồng cho dấu lấp lánh của logo. */
export const lightBrand: BrandPalette = {
  primary: '#141A3C',
  secondary: '#EFEAFF',
  accent: '#6E4BF2',
  sparkle: '#FF5A6E',
};

/** Bản tối: nút chính sáng màu (navy không đọc được trên nền tối), tím nhấn sáng hơn. */
export const darkBrand: BrandPalette = {
  primary: '#F1EFF7',
  secondary: '#2A2552',
  accent: '#9C84FF',
  sparkle: '#FF6B7A',
};

export type ResolvedScheme = 'light' | 'dark';

export type ThemeValue = { scheme: ResolvedScheme; colors: Palette; brand: BrandPalette };

export const ThemeContext = createContext<ThemeValue>({ scheme: 'light', colors: lightColors, brand: lightBrand });

/** Bảng màu theo chế độ sáng/tối hiện tại. Gọi trong component để đổi màu ngay khi người dùng đổi chế độ. */
export function useColors(): Palette {
  return useContext(ThemeContext).colors;
}

export function useBrandColors(): BrandPalette {
  return useContext(ThemeContext).brand;
}

export function useResolvedScheme(): ResolvedScheme {
  return useContext(ThemeContext).scheme;
}
