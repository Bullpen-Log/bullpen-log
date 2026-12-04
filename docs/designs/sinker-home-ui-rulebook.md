# Sinker mobile UI implementation prompt

Use this prompt for an approved Sinker route change. Identify the route, the action the user came to perform, the component that owns that action, and the screen they should return to. Take the two approved references below as fixed. Apply their spacing, hierarchy and interaction principles to the named route. Deliver a local simulator comparison through the real entry point.

**Reference boundary.** Preserve native Home, its artwork, and the Pitch entry reference at base `a0867acf54ab85d17bd078e046732ef8eeadd7b3`. This includes `app/pitch/edit.tsx`, `pitch/quick-step.tsx` and `pitch/quick-step-sheets.tsx`. The 26 pt entry card is intentional. A shared token, header, press wrapper or parent layout can change the rendered reference even when the reference files match. Check source *and* rendered crops. In this document native dimensions are logical points, font sizes are baseline sizes before user scaling, and timings are milliseconds.

## 1. Read the approved Home from top to bottom

| Measured in Sinker | What it accomplishes |
| --- | --- |
| The shared header occupies the top safe area plus 56 pt. The pager starts below it and supplies a zero top inset to its child. The wordmark or space switch sits on the left. Notifications, coach and menu keep their own targets. The coach control contracts below 360 pt or above 1.25 font scale. Home also supports a local 56 pt bar when the shared header is absent. | The user can identify their space and reach global actions while the day scrolls. Count the safe area once. A compact control retains its spoken name. |
| The body starts 12 pt below the bar. Side margins are 16 pt below 360 pt wide, 22 pt at 360–399 and 28 pt from 400. A centered readable-width container caps the line length. The scroll view allows the bottom tab inset plus 24 pt. | On a small phone the date rail and both actions retain room. On a wider phone the extra space separates the content from navigation. |
| The seven-day rail sets the date for everything below it. Conditional notices precede the three-cell check-in, pitch and training strip. The strip has an additional 11 pt side inset, 13 pt top margin, 20 pt corners, hairline border and a shallow shadow. A 27 pt completion mark sits above a label and a value or status. | Date, warnings and actual progress are legible before the user chooses an action. A check, caption and number carry completion through color changes. Loading history and an empty day have distinct captions. |
| Highlights begin 17 pt below the strip. A single featured card has a 21 pt outer radius, 20 pt inner radius, 178 pt minimum content height, a 23 pt bold title and 12 pt supporting text. An illustrated variant limits its copy to 55% of the width. At font scale 1.35 the artwork yields its space to the copy. Visible previous/next controls and an index accompany swipe navigation. | A user can scan one recommendation and act on it, including with a screen reader. The optional load value has a 35 pt numeric style and a textual zone so magnitude and meaning can be read together. |
| The pitch and training action tiles follow after 21 pt. They share a baseline, a 16 pt gap, a 182:169 aspect ratio and 22 pt corners. At font scale 1.45 they stack with a 2.15:1 aspect ratio. Labels sit 15 pt inside the sides and 16 pt above the bottom edge. A conditional note may follow. | The ball on home plate and the dumbbell identify the destinations before reading. Both pictures place the object above a dark, low-detail band. The short verb and optional caption stay legible in that band. |

Read the composition, responsive rules and artwork together. [Root pager](../../native/src/app/index.tsx) · [Pinned header](../../native/src/coach/fixed-header.tsx) · [HomeTab](../../native/src/home/tab.tsx) · [DailyOverview](../../native/src/home/daily-overview.tsx) · [HighlightCard](../../native/src/home/highlight-card.tsx) · [Pitch artwork](../../native/assets/home-actions/pitch-night.webp) · [Training artwork](../../native/assets/home-actions/training-night.webp)

**How Home makes depth readable.** The completion strip has a two-stop wash from the upper left toward 78% across the lower edge, with `c.link` at 13% fading to clear. The completed mark uses a separate radial light centered at 29%, 12%, plus a dark check. The illustrated tiles use a dark base, the authored image, a fine inset rim and then live text. The pitch title is `#f2f7ff` at 13/700 and its caption is `#b9d2ea` at 11. The dark band belongs to the image. Preserve this composition at the approved crop. [Completion and tile layers](../../native/src/home/daily-overview.tsx)

## 2. Follow the actual Home → 투구 기록하기 route

```text
Root pager → HomeTab(today) → DailyOverview → illustrated pitch action
  Future day                         → disabled
  Past day                           → Records(selected date, pitch)
  Today, completed or route gated    → Records(today, pitch)
  Today, setup required and allowed  → /setup/pitch
  Today, eligible and unrecorded     → /pitch/<today>?fromHome=1
                                        ↓ day screen resolves entry
                                      QuickStepEntry
                                      종류 → 투구 수 → 팔의 피로 → Save
                                        ↓ confirmed success
                                      toast → /today
```

The day screen waits for navigation to settle, a resolved “today,” month logs, and a measurement result or failure. It opens entry once for an eligible empty day. A measurement prefill can start the user at count. An existing log discovered after navigation leads to the day view. A future date prevents new entry. The completion strip also leads to the pitch action for today. The *load highlight* has a separate release check and can open pitch analysis when a load exists. Use the illustrated tile when reproducing the reference. [Home destinations](../../native/src/home/tab.tsx) · [Date-dependent actions](../../native/src/home/daily-overview.tsx) · [Day and direct-entry branches](../../native/src/app/pitch/%5Bdate%5D.tsx)

The day screen mounts `QuickStepEntry` directly, with its default three-step presentation. Direct Home cancellation returns to `/today` after the existing discard handling. The Records entry has its own return path and saved-row focus. The separate `/pitch/edit` route accepts edit IDs, drill or measurement context, imported videos, or a type/count prefill. Its `compact=1` option can select a one-sheet form. An edit starts at the final step, a typed prefill can start at count, and rest conversion starts at type. Preserve these callers separately. [Alternate entry route](../../native/src/app/pitch/edit.tsx) · [Initial step and validation](../../native/src/pitch/entry-model.ts)

### The three-step input reference

| Step | Visible hierarchy and interaction to preserve |
| --- | --- |
| **1 · 종류 / Session type** | Cancel, centered title, date, then three selectable step tabs. The active step card uses `c.card`, `c.floatHero`, a **26 pt radius**, 20 pt padding, 16 pt internal gaps and a 28 pt heading. Type options wrap, have a minimum 140 × 104 pt area, and expose a radio role and selection. Rest has its own eligibility and confirmation when switching would discard inputs. |
| **2 · 투구 수 / Pitch count** | A 52 pt editable number sits between 56 × 56 pt decrement/increment targets. Quick increments have at least 72 × 44 pt targets. Direct input and increments update the same count. Next validates an integer from 1 through 500. Keep measured pitches and their details accessible when present. |
| **3 · 팔의 피로 / Arm fatigue** | Show the chosen type/count for context. The 1–10 radio options wrap with a minimum 52 × 52 pt target. Provide the verbal interpretation, selected state and guide. Keep optional video, notes and speed controls secondary. Save revalidates the full entry. |

Across steps, keep the 44 pt step tabs and the date pill’s 40 pt minimum. A keyboard-aware scroll area contains the fields. The footer stays outside that scroll area, with 16 pt sides, 10 pt top and bottom inset plus 12 pt. Previous has a 48 pt minimum height. A native sliding page sheet opens details with a title, Done and safe-area padding. Closing it returns accessibility focus to the opener. Preserve drafts, attachment limits, validation announcements, duplicate-submit guards, and the verification or retry path when save status is uncertain. Use this exact plain input surface for the reference. [Form, footer and input handlers](../../native/src/pitch/quick-step.tsx) · [Native detail sheets](../../native/src/pitch/quick-step-sheets.tsx)

## 3. Public Toss evidence informing the design

**Type.** TDS Mobile pairs font size with line height for each reading role. Its examples include 22/31 for a title, 17/25.5 for regular body text and 15/22.5 for smaller body text. It explains how device text-size preferences affect that scale. This is a precedent for choosing a reading role and testing enlarged text. Sinker’s measured sizes appear below. [TDS Mobile typography, hierarchy and scaling](https://tossmini-docs.toss.im/tds-mobile/foundation/typography/)

**Actions.** TDS Button distinguishes filled and weak emphasis. Loading keeps the control’s width stable, and loading and disabled can be expressed together. BottomCTA.Single documents one reachable action, safe-area padding and optional placement above the keyboard. These are public examples of preserving an action’s location while its availability or the viewport changes. [TDS Mobile Button, variants and loading](https://tossmini-docs.toss.im/tds-mobile/components/button/) · [TDS Mobile BottomCTA.Single, keyboard and insets](https://tossmini-docs.toss.im/tds-mobile/components/BottomCTA/Single/)

**Rows.** TDS ListRow gives the leading visual, central content and trailing accessory distinct roles. Its examples use one to three lines of central text and a trailing value, switch or separately labeled icon button. Allocate flexible space to the title and description before choosing the accessory. [TDS Mobile ListRow, contents and trailing region](https://tossmini-docs.toss.im/tds-mobile/components/ListRow/list-row-components/)

**Waiting and touch feedback.** Toss’s interaction team describes showing real product results during loan screening. More people stayed to see results, while the reported downstream loan execution metric showed no improvement. The team also describes refining a pressed state and receiving positive internal feedback. Progress can explain a wait. Immediate touch feedback can acknowledge a tap. Use each only for the state the app can establish. [Toss interaction case studies, loan screening and touch effects](https://toss.tech/article/interaction)

## 4. Sinker implementation decisions

### Choose type and surfaces by what the user needs to do

Use `TYPE.title` (34/800) for a page title where the shell calls for one, `hero` (30/800) for the leading item, `section` (20/700) for a group and `card` (17/600) for an item name. Use `body` (15/22) for brief descriptions, `reading` (17/25) for sustained prose and `sub` (13/19) for secondary information. Full and compact action labels are 17/23 and 15/21 at weight 600. Use tabular figures where values change in place. Let Korean words wrap. Give large text a new line or stack the accessory before shortening a required action. [Sinker typography and layout tokens](../../native/src/lib/design-tokens.ts)

Start with a `c.page` background, `c.card` for a meaningful group, and `c.chip` for a small subordinate control. In navy these are `#0b1220`, `#141d2b` and `#1e293b`. Use `c.ink` for primary text, `c.muted` for supporting text and `c.link` for an interactive label. Pair `c.action` with `c.onAction` for the primary button. Use paired warning and danger colors on the intended background. Standard geometry is 16 pt side margins, 20 pt card padding, 16 pt between cards and 24 pt between sections. Standard radii are 20 for a card, 16 for an inset, 12 for controls and 28 for sheets. Use 48 pt primary and 44 pt compact/icon minimum targets. Let height grow with content. [Palette, spacing and controls](../../native/src/lib/design-tokens.ts)

### Apply light only to the named card faces

Use the shared opt-in renderer `HomeCardLight` from `~/shell/home-card-light`. Its contract is `{ c: Palette, radius?: number }`. Insert it as the first child inside an approved opaque card. Pass the active palette and the actual face radius (default 20). Keep the existing parent, hit target, radio or button role, callback and shadow. The renderer fills the face absolutely, clips its own layers, ignores touches and hides its descendants from accessibility. Leave the outer shadow free to extend beyond the clipped face. [Renderer](../../native/src/shell/home-card-light.tsx)

| Layer, back to front | Implementation |
| --- | --- |
| Host | Opaque `c.card`. Use `c.float` for a normal group and `c.floatHero` for the principal card where specified. |
| Directional wash | Linear gradient from **(0%, 0%) to (78%, 100%)**. At offset 0 use `c.link` at 0.13 in standard light/navy and 0.10 in standard pure dark. **Increase Contrast caps the peak at 0.06 in all three themes.** At 50% use 0.04, at 100% use 0. The upper-left face catches light and the lower-right face resolves to the base card. |
| Static inset rim | In navy/dark use a 1 pt top highlight at 15%, a left highlight at 8%, and a bottom black edge at 30%. In light use a 1 pt white top at 70% and dark bottom at 10%. Match the corner path. Keep the rim static through press, selection and scrolling. |
| Information | Place labels, state icons, values, focus and controls above the wash. Reserve plain backgrounds for inputs, charts, video and user photos. For future approved illustrated navigation, place copy over a quiet area. If the art requires a scrim, localize it behind the copy and measure the brightest underlying crop. A busy image can instead use a separate opaque caption. |

Use the composited face for contrast tests. At the upper stop, mix each sRGB channel of `c.link` over `c.card` using the peak alpha, then compute relative luminance and text contrast. Each of `ink`, `muted` and `link` must reach **4.5:1** on each of six palettes (light, dark, navy × default/Increase Contrast). Also inspect the actual text region, rim, warning backgrounds and press state. The palette check covers uniform colors and the top stop. Artwork and translucent text need separate inspection. [Peak function](../../native/src/lib/design-tokens.ts) · [Compositing regression](../../scripts/native-palette-selftest.mts)

### Keep state and motion attached to their causes

| State or event | Required behavior |
| --- | --- |
| Tap, scroll or nested action | Give a single tap to its owner. A card-level press acknowledges navigation. A child CTA opens its own destination once. Scrolling or cancelling clears the press. Shared `Press` waits 60 ms before showing feedback and holds feedback for 100 ms after an accepted tap. A card transitions to scale 0.985 over 180 ms with cubic Bézier (0.2, 0, 0, 1). Reduced Motion resolves the press state immediately. |
| Selected, locked or disabled | Expose selected/checked state and a visible cue such as a check or border. Preserve selection haptics only for a new selection. Retain the existing lock explanation or disabled semantics for that route. Let pressed opacity multiply the owner’s opacity. Test the parent when its child is disabled, including taps on the visible disabled control. |
| Busy, success or failure | Keep the button in place, announce busy/disabled, show progress and block repeated activation. `ActionButton` stops propagation on activation. Keep stale content identifiable, preserve entered values on error and offer the existing retry. Announce success only after confirmation. |
| Destructive action | Keep the named object and consequence in the confirmation, retain Cancel and destructive semantics. Test cancel and dismissal with a fixture. For a visual preview stop before the write. |
| Date and completion | The date rail uses 165 ms to bring the selected week into place. A new completion for today animates for 500 ms. Returning to an already completed day, opening history and enabling Reduced Motion show the final completion state immediately. |
| Highlight and entry | Home highlights advance after 3,000 ms and can fade in over 230 ms. Holding, backgrounding, loss of focus, a screen reader or Reduced Motion pauses auto-advance. Manual navigation stays available. Quick-step uses a directional 14 pt entry and 220 ms layout/entry transition, with a 200 ms rest entry. Keep the sheet’s platform transition. For new work, specify a reduced-motion path that exposes the final content and focus immediately. |

[Press](../../native/src/shell/press.tsx) · [ActionButton](../../native/src/shell/action-button.tsx) · [Week date rail](../../native/src/shell/week-date-rail.tsx) · [Completion](../../native/src/home/daily-overview.tsx) · [Highlights](../../native/src/home/highlight-card.tsx) · [Quick-step](../../native/src/pitch/quick-step.tsx)

## 5. Map the rule to the route

| Route or consumer | Scope and behavior to check |
| --- | --- |
| [Home](../../native/src/home/tab.tsx) and [Pitch entry](../../native/src/pitch/quick-step.tsx) | Immutable references. Compare source and representative rendered states. Keep the original two-stop Home light, assets and 26 pt input card. |
| [Pitch tab](../../native/src/pitch/tab.tsx) | Light the active 3D analysis and video comparison cards. Keep the analysis hero’s stronger shadow and the compare card’s normal shadow. Open compare with its original `new=1` and `src=pitch` context. Keep locked tools and measurement controls distinct. |
| [Training tab](../../native/src/training/tab.tsx) | Light Today’s training hero and the arm-care and mechanics shortcuts. Hero body and CTA have distinct handlers. Shortcuts keep tap, long press, screen-reader alternate action and lock cover. Stack when room runs out. Keep library rows plain. |
| [Records](../../native/src/records/tab.tsx) | Light the selected-day/search result list container. Suppress the wash while a returned-to row flashes. Keep calendar markers, selected date, search, statistics, filters and per-row actions readable on their own surfaces. |
| [DUGOUT tab inside Sinker](../../native/src/dugout/home-tab.tsx) | Light the available personal activity card. Preserve the region/data gate and the existing ticket or web destination. Keep venue, post and media rows plain. Verify the [standalone DUGOUT shell](../../native/src/dugout/app/index.tsx) separately when a shared control changes. |
| Coach, Nutrition, organization, account and settings | Use shared type and spacing for headings, readable lists and forms. Keep messages, notices, warnings, permissions, membership and destructive account actions distinguishable. Trace each shared component to its other consumers. |
| Compare, capture, video library, charts and detailed input | Let the photo, video frame, plotted data or field own its pixels. Place controls on a separate legible surface. Preserve gesture handling, focus, playback controls, selected states and existing overlays. |
| Embedded check-in and shared web UI | Scope app-only treatments to the Sinker app theme lock and the intended component selectors. Exercise check-in with keyboard and back/next, its error path, normal desktop web and standalone DUGOUT. Inspect local CSS and variants that can override shared styles. [App-specific CSS](../../app/globals.css) · [Check-in](../../components/checkin-flow/flow.tsx) · [Shared web controls](../../components/ui.tsx) |

## 6. Acceptance checklist and reference evidence

- [ ] Compare protected source and artwork against the pinned base. Compare the same Home menu, completion strip and illustrated tile crops at the same size, palette, date, account state and carousel position. Also check the header and status bar with the shared shell active.
- [ ] Open Home, actuate the illustrated **투구 기록하기** tile, select a type, tap **+10**, choose fatigue and capture each step including the final Save control. Check Previous, cancel/discard, keyboard reachability and sheet dismissal. Exercise save, unknown outcome, retry and duplicate taps separately with an isolated test double.
- [ ] Sample each approved lit face on a detail-free area toward the upper left and again near the lower right. Inspect the corner radius and outer shadow. Run the palette test and verify all 18 lit-face text combinations. Inspect warning text, selected controls and destructive confirmations in context.
- [ ] Exercise representative screens at narrow phone width (320 pt), default and enlarged text (including 200%), navy and light, Increase Contrast and Reduced Motion. Check accessible names, reading order, every actionable target and return focus. Verify that controls can be reached with the keyboard open and without a gesture-only action.
- [ ] Test enabled, disabled, busy, selected, locked, stale, empty and error states where the route supplies them. Activate the label, leading visual, child control and parent separately. Check callback count and destination. Verify canceled drags and repeated taps.
- [ ] Run `npm run native-home:test`, `npm run native-pitch-entry:test` and `npm run native-palette:test`. Include affected-route checks. Record device, dimensions, palette, text scale, route, state and which interactions actually ran. Identify any physical-device or assistive-technology checks still open.

**Reported local preview baseline.** The supplied iPhone 17 captures used a 402 × 874 pt navy viewport. Pitch sampled `#1f3041` at (32, 211) and `#141d2b` at (176, 315). Training sampled `#213344` at (30, 196), Records `#203243` at (29, 393) and DUGOUT `#203142` at (45, 203). Each of those three faces also reached `#141d2b` at its lower end. Use these as comparisons for the same framing. The original/final Home menu face, status card and action artwork crops had zero mean RGB difference. The preview operator reached Save from Home with +10 pitches and captured all three steps. The run stopped before submitting the record.
