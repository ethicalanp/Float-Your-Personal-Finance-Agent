# Mobile Milestone 1 UX Audit

**Device / Emulator**: `emulator-5554` (`Pixel_6`, Android SDK 35, physical `1080x2400` @ `420dpi`)
**Checks**: Static layout & token inspection across all screens, `adb shell cmd uimode night yes|no`, `adb shell settings put system font_scale` (`1.0`, `1.3`, `2.0`), `adb shell wm size` (`720x1280` small screen), and `scripts/mobile_screenshots.cmd`.

## Summary Counts
- **P0 (Critical)**: 2
- **P1 (High)**: 4
- **P2 (Polish)**: 4

*(Per audit scope, issues are documented only and not fixed in this pass.)*

---

## P0 — Critical

1. **WaterlineHero missing milestone buoys** (`apps/mobile/components/WaterlineHero.tsx`)
   - **Brief vs Current**: The design brief specifies health score and net worth behind an animated water level **with milestone buoys** (and static when reduce-motion is enabled). `WaterlineHero` currently renders the animated `waterLayer`, score, net worth, and privacy veil toggle, but has no milestone buoy markers.
2. **Accent `#e4572e` contrast with `#ffffff` text** (`packages/ui-tokens/src/index.ts`)
   - **Finding**: `#e4572e` on `#ffffff` has a ~3.55:1 contrast ratio. It meets WCAG AA for large/bold text (≥ 3.0:1) but fails 4.5:1 for small text/labels (`Send` button in `chat.tsx`, `FL` avatar in `home.tsx`, active chips in `profile.tsx`, `Skip` link in `onboarding.tsx`).

---

## P1 — High

3. **2.0x Font Scale & Small Screen (`720x1280`) clipping/wrapping** (`(tabs)/_layout.tsx`, `home.tsx`)
   - `home.tsx` `styles.header` uses a non-wrapping `flexDirection: "row"`; at `font_scale=2.0` or long Malayalam greetings, text can crowd the `Bell` and `FL` `48dp` buttons.
   - `(tabs)/_layout.tsx` sets `tabBarStyle.minHeight: 64` and `centerBuoy` `marginTop: -12`. At `font_scale=2.0`, tab labels can wrap/clip; the protruding center Float.ai button should also verify hit-slop inside the tab bar bounds.
4. **SafeAreaView edges & Android IME keyboard overlap** (`_layout.tsx`, `chat.tsx`, auth screens)
   - Screens use `<SafeAreaView>` without explicit `edges` (`edges={["top"]}` on tab screens vs `["top", "bottom"]` on stack screens), risking double bottom inset on tabs or tight gesture-bar clearance.
   - `chat.tsx` `KeyboardAvoidingView` on Android SDK 35 edge-to-edge can overlap the composer or latest message if `keyboardVerticalOffset` is not tuned for status bar + top bar height.
5. **Malayalam (`Noto Sans Malayalam`) & long-label overflow** (`home.tsx`, `i18n.ts`)
   - `home.tsx` `dueRow` lacks `flexShrink: 1` on the commitment name, so long Malayalam/Manglish titles at `1.3x`/`2.0x` can push the `tabular-nums` INR amount toward the right edge.
   - Bundled `Noto Sans Malayalam` weights are loaded in `_layout.tsx` but not explicitly referenced in `Text` styles.
6. **Masked API errors in Home & Borrow empty states** (`home.tsx`, `borrow.tsx`)
   - `home.tsx` (`Promise.all([...].catch(() => null))`) and `borrow.tsx` (`borrow.assess().catch(() => null)`) swallow 500/503 responses, showing empty states instead of an inline error/503 banner with Retry.

---

## P2 — Polish

7. **Text placeholders for header icons** (`home.tsx`): `Bell` and `FL` buttons render literal text `"Bell"` / `"FL"` rather than vector icons / user initials.
8. **Float.ai center buoy visual hierarchy** (`(tabs)/_layout.tsx`): `FloatMascot` `size="sm"` (`28px`) inside the `48x48` circle has generous inner padding; slightly larger icon/elevation would strengthen the center anchor.
9. **Milestone 2 placeholder copy** (`plan.tsx`, `protect.tsx`, `borrow.tsx`): Stub cards display `"arrives in Milestone 2"` copy instead of hiding unbuilt actions.
10. **BottomSheetModal height cap at `font_scale=2.0`** (`BottomSheetModal.tsx`): Adding `maxHeight: "85%"` + `ScrollView` ensures long "Why this answer?" explanations stay scrollable on `720x1280` screens.
