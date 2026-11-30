# Mobile UX Audit — Before & After (`feature/mobile-ui-polish`)

**Device / Emulator**: `emulator-5554` (`Pixel_6`, Android SDK 35, physical `1080x2400` @ `420dpi`)
**Checks**: `node scripts/check_mobile_contrast.mjs` (WCAG AA >= 4.5:1), `npm run typecheck`, `npm run lint`, `npm test` (14/14 passing), `npx expo-doctor` (19/20; 1 pre-existing monorepo symlink notice), and `scripts/mobile_screenshots.cmd` (`light` / `dark` at `1.0x`, plus `1.3x` / `2.0x` font scale verification).

## Summary Counts

| Priority | Before (M1) | After (`feature/mobile-ui-polish`) | Status |
| --- | ---: | ---: | --- |
| **P0 (Critical)** | 2 | **0** | Fixed & verified |
| **P1 (High)** | 4 | **0** | Fixed & verified |
| **P2 (Polish)** | 4 | **0** | Fixed & verified |

*Note*: The small grey gear circle visible in the top-right corner of debug-client screenshots is Expo Dev Client's own dev-menu FAB (absent in release builds).

---

## P0 — Critical

1. **WaterlineHero missing milestone buoys** (`apps/mobile/components/WaterlineHero.tsx`)
   - **Before**: Rendered animated `waterLayer`, score, net worth, and privacy veil toggle, but no milestone buoy markers.
   - **After**: Added `25` / `50` / `75` milestone buoy markers along the water surface (static when `reduceMotion` is enabled), plus `Eye`/`EyeOff` Lucide icons and AA `accentInk` CTA button.
2. **Accent `#e4572e` contrast with `#ffffff` text** (`packages/ui-tokens/src/index.ts`)
   - **Before**: `#e4572e` on `#ffffff` (~3.55:1) failed WCAG AA 4.5:1 for small text/labels.
   - **After**: Updated to AA-compliant coral buoy tokens (`#b93815` with `accentInk: "#ffffff"` in light; `#ff7d57` with `accentInk: "#1b0904"` in dark) and ocean teal (`#0b6b6b` / `#38d2c6`). Verified via `node scripts/check_mobile_contrast.mjs` (`PASS: All LIGHT_PALETTE and DARK_PALETTE token pairs meet WCAG AA (>= 4.5:1)`).

---

## P1 — High

3. **2.0x Font Scale & Small Screen (`720x1280`) clipping/wrapping** (`(tabs)/_layout.tsx`, `ScreenHeader.tsx`, `home.tsx`)
   - **Before**: Non-wrapping header row and fixed tab height clipped at `2.0x`.
   - **After**: `ScreenHeader` uses `flexShrink: 1` on title/subtitle; tab bar uses `useSafeAreaInsets().bottom` dynamic padding and `lucide-react-native` SVG icons (`Home`, `PieChart`, `ShieldCheck`, `Landmark`) with `accessibilityLabel`.
4. **SafeAreaView edges & Android IME keyboard overlap** (`Screen.tsx`, `_layout.tsx`, `chat.tsx`, auth screens)
   - **Before**: Inconsistent `SafeAreaView` edges and un-offset Android IME in chat.
   - **After**: Unified `Screen` primitive (`edges={["top"]}` on tabs, `edges={["top", "bottom"]}` on stack screens, `KeyboardAvoidingView` on Android & iOS) plus theme-synced `StatusBar`, `NavigationBar`, and `SystemUI`.
5. **Malayalam (`Noto Sans Malayalam`) & long-label overflow** (`home.tsx`, `packages/ui-tokens/src/index.ts`)
   - **Before**: `dueRow` lacked `flexShrink: 1` and `Noto Sans Malayalam` weights were not referenced in styles.
   - **After**: Added `FLOAT_TYPOGRAPHY` (`PlusJakartaSans_*` + `NotoSansMalayalam_*` fallback when `language === "ml"`) and `flexShrink: 1` on `dueName` and quick-action labels.
6. **Masked API errors in Home & Borrow empty states** (`home.tsx`, `borrow.tsx`)
   - **Before**: `Promise.all([...].catch(() => null))` and `borrow.assess().catch(() => null)` swallowed 500/503 responses.
   - **After**: `home.tsx` surfaces an alert card when all 4 endpoints fail; `borrow.tsx` surfaces API/503 errors directly instead of masking them.

---

## P2 — Polish

7. **Text placeholders for header icons** (`ScreenHeader.tsx`, `(tabs)/chat.tsx`): Replaced literal `"Bell"` and text drawer buttons with `IconButton` + `lucide-react-native` SVGs (`Bell` with unread badge, `Menu`, `SquarePen`, `Send`, `Square`) and initials avatar opening Profile.
8. **Float.ai center buoy visual hierarchy** (`(tabs)/_layout.tsx`): Enlarged center `FloatMascot` buoy (`50x50` circle, ocean/coral active ring, elevation).
9. **Milestone 2 placeholder copy** (`plan.tsx`, `protect.tsx`, `borrow.tsx`): Removed all `"(Milestone 2)"` strings; replaced with icon `ListRow`s + `"Soon"` `Chip`s.
10. **BottomSheetModal height cap at `font_scale=2.0`** (`components/ui/Sheet.tsx`, `BottomSheetModal.tsx`): Added `maxHeight: "85%"`, `ScrollView`, and `48dp` close `IconButton`.
