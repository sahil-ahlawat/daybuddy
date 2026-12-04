# Visual implementation specification
Primary references: 01-premium-gold.png for finish; 113300/113309 empty; 113322 new task; 113400 populated; 113229/113246 settings. The concept 02 is only inspiration for lotus/wellness, not its navigation, forest scene or green accent. All screenshots have device frames or system bars; implement only app content. Use native safe area/status bar; no fake iOS status bar. Dark theme reference has dark screen behind white status bar in simulator; correct this to matching dark status bar background with light icons. No fixed device-specific coordinates.

## Tokens (design decisions)
| Token | Dark | Light |
|---|---|---|
| background | #10100E | #FAF7F0 |
| surface | #1C1B16 | #FFFFFF |
| surfaceRaised | #242219 | #F2EDE2 |
| quoteStart | #34301E | #FFF6DD |
| quoteEnd | #191D17 | #F4E9CD |
| text | #F5F2EA | #25231D |
| secondary | #C0BBAE | #5E584A |
| muted | #A8A294 | #716A5C |
| border | #3B372C | #DED5C3 |
| gold | #E2B963 | #9A6B1E |
| buttonGradient | #F5D88A → #D4A64D | #F4D58A → #D4A64D |
| buttonText | #1C160B | #1C160B |
| selectedBg | #322919 | #FFF1D2 |
| doneBg | #8DAD99 | #CFE4D4 |
| doneFg | #192C21 | #214B33 |
| error | #FFB4A9 | #9F2925 |
Verify 4.5:1 normal text, 3:1 large text/control boundaries, adjust tokens if necessary. Do not use low contrast gold text on cream. Use 4/8/12/16/20/24/32 spacing. Corners 20–24 card, 16 fields, 28–32 pills, 28 sheet top. Subtle thin border, no expensive blur/shadow effects. One accent gold, green only completion. Avoid gold gradients on all controls; button and quote card only.

## Home layout
- Safe area root, ScrollView with flex:1 and fixed footer sibling. Horizontal padding 20 (16 small screen), maximum content width ~560 centered on wide screens. Top 16–20. Greeting 28–32 bold, flexible wrap, date 14–16 below at 6 gap; gear circle 48 on right with accessibility label Settings. No header clipped on 320dp or dynamic text. Do not fake status bar clock. Quote card margin top 24; internal padding 20; min height ~180 but dynamic to fit quote. Subtle gradient and `quote-lotus-dark.png` / `quote-lotus-light.png` absolute right, pointerEvents none and opacity <=.7; keep text readable. Sparkles icon in 40 circle; headline 23–26 bold, 2 lines; quote text 16 italic (allow wrapping), source 12–13. No unverified scripture wording; display exact JSON. No maxLines on quote or source if text can be long.
- Plan header margin top 24, title 21–23 semibold, count pill 12–14. Empty card 20 radius with centered calendar icon in 56 circle, 18 bold title and 14–15 helper; vertical padding 24–32, no giant forced height. The add button stays reachable in normal scroll, not under ad. Task cards 12 gap, 16 padding, min height 72, title 16 semibold, clock/repeat meta 13; completion check target >=48, glyph 22–24. Completed title muted but readable. Support long titles wrap, time and repeat wrap, no horizontal overflow. Button 54–58 high, plus icon 20, text 16–17 bold, margin top 20. Footer adaptive banner after body, bottom safe area, no simulated ad in production. If user has no ad or modal open, no fixed wasted ad area.

## Sheets
Use RN Modal animationType slide with dim scrim and full-width bottom panel (max width 560), top corners 28, drag-handle decorative, header 22–24 bold. Safe area bottom plus 16 padding, scroll when needed, maxHeight relative to available screen (not hard-coded), keyboard avoiding. Android back closes sheet, not app. Use accessibilityViewIsModal, focus first heading or input, restore focus, explicit dismiss. Task editor label uppercase 12 weight 600, native input 16, min height 52; time row accessible. Repeat chips min 44 high, flow wrap at 8 gap, gold outline and selected tint, seven day chips with clear full-day accessible labels. Cancel secondary, Add task primary, responsive stacked if necessary. Edit shows Delete task as destructive secondary action with confirmation. Settings sheet scrolls: theme 3 rows with sun/moon/device icon, selected check; wake toggle/time; status; manage recurring; Privacy Policy; privacy choices if needed; footer. Sheet body 20 horizontal. No ad under sheet. Native time picker uses locale display (12/24 hr). Text scaling enabled, VoiceOver/TalkBack labels and checked/selected state, touch target >=48 Android / >=44 iOS, no color-only state, reduced motion. Use accessible dark/light native picker/status/navigation bar where supported.

## Asset paths
`assets/brand/icon.png` opaque 1024, use both platforms; `adaptive-foreground.png` transparent 1024, `adaptive-background.png` 1024 or backgroundColor #14130F, `adaptive-monochrome.png` alpha silhouette; `splash-dark.png` / `splash-light.png` transparent 640, use expo-splash-screen config imageWidth 180, background matching theme. Native Android 12+ splash centers icon, not full-bleed scenic illustration. No fake loading UI. `notification-icon.png` white transparent 96. `logo.svg` editable mark, `logo.png` transparent, `quote-lotus-*.png` decorative asset. No third-party image or font license needed; native system fonts. PNG assets included at correct paths. Do not bundle original design-reference images or store drafts into runtime imports.
