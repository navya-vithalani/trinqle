# Trinqle v3 Studio JSON Schema & Authoring Guide

Copy-paste this entire file into any AI assistant alongside a description of the Studio you want to generate, then save the resulting JSON into `src/content/starter-studio.json` (or import it inside the app under **Profile -> Studio -> Import**).

Note: `src/content/starter-studio.json` ships as a valid minimal placeholder until you replace it. Replacing it is optional during Phase 1–2 and needed before releasing **v3.0.0** (Phase 3 onboarding).

---

## 1. Exact Top-Level JSON Shape

UTF-8 JSON. Only `format` and `formatVersion` are strictly required; all other top-level sections are optional.

```json
{
  "format": "trinqle-studio",
  "formatVersion": 2,
  "meta": {
    "name": "My Starter Studio",
    "description": "Short summary of what this Studio covers",
    "author": "Optional"
  },
  "settings": {
    "dayStartsAt": "03:00",
    "dayReview": { "from": "21:00", "to": "03:00", "alwaysOpen": false },
    "capture": { "videoMaxSeconds": 30 }
  },
  "aliases": {
    "mood": "state.mood.value",
    "energy": "state.energy.value",
    "sleepMinutes": "sleep.slept.minutes",
    "exercise": "exercise.exercise-time.minutes"
  },
  "libraries": [
    {
      "key": "people",
      "name": "People",
      "color": "lavender",
      "underline": "solid",
      "autoTag": true,
      "sinceOnEntryCreate": true,
      "sinceOnManagerCreate": true,
      "items": [
        { "name": "Alex", "aliases": ["Al"], "since": "2024-03-12" }
      ]
    }
  ],
  "jars": [
    {
      "key": "moments",
      "title": "Moments",
      "description": "Quick highlights, meals, and little wins worth remembering.",
      "icon": "Sparkles",
      "color": "amber",
      "layout": "tiles",
      "showWhen": {},
      "trinkets": [
        {
          "key": "moment",
          "title": "Moment",
          "icon": "Sparkles",
          "shape": "star",
          "repeats": true,
          "pinToCapture": true,
          "label": { "mode": "text" },
          "rating": { "mode": "scale", "display": "triangles" },
          "children": ["meal"],
          "suggestOnTag": true,
          "showWhen": {},
          "qubits": [
            {
              "key": "moment-when",
              "title": "When",
              "kind": "time",
              "level": "core",
              "inherit": true,
              "showInCalendar": false,
              "showOnCycle": false,
              "showWhen": {},
              "config": {
                "anchor": "startsOnDay"
              }
            }
          ]
        }
      ]
    }
  ],
  "presets": [
    {
      "id": "qotd",
      "jarKey": "reflection",
      "options": {}
    }
  ]
}
```

---

## 2. Allowed Tokens & Keys

### Keys (`key`)
- Allowed characters: letters, digits, `-`, `_` (`/^[A-Za-z0-9_-]{1,40}$/`).
- Maximum length: 40 characters.
- Double underscore (`__`) is **disallowed** inside `choice` qubit keys and their option keys because expanded option qubits use `choiceKey__optionKey` (up to 82 characters).
- Uniqueness:
  - `libraries[].key` must be unique among libraries.
  - `jars[].key` must be unique among jars.
  - `trinkets[].key` must be unique across all jars.
  - `qubits[].key` must be unique across the **entire file** (and option keys must be unique within their `choice` qubit).
- Keys are saved as `importKey` so re-importing in **Update** mode updates existing items in place without duplicating them.

### Colors (`color`)
Only these 12 theme-safe palette keys are allowed:
`rose`, `coral`, `amber`, `gold`, `sage`, `mint`, `teal`, `sky`, `cobalt`, `lavender`, `plum`, `slate`

### Underline Styles (`underline`, on libraries)
`solid`, `dotted`, `dashed`, `wavy`, `double`

### Icons (`icon`, on jars and trinkets)
Lucide icon names (unknown names fall back to `Circle`):
`Sparkles`, `Heart`, `Moon`, `Sun`, `SunMoon`, `Bed`, `BedDouble`, `AlarmClock`, `Clock`, `Activity`, `Dumbbell`, `Brain`, `Smile`, `Flame`, `Zap`, `Utensils`, `Apple`, `Coffee`, `Droplets`, `Bath`, `Pill`, `BookOpen`, `GraduationCap`, `Briefcase`, `Code`, `PenLine`, `Home`, `Users`, `MessageCircle`, `Music`, `Headphones`, `Palette`, `Camera`, `Gamepad2`, `Leaf`, `Flower2`, `CloudRain`, `Compass`, `Star`, `Shield`, `Check`, `ListChecks`, `MapPin`, `CalendarDays`, `CalendarCheck`, `Sprout`, `Footprints`, `Smartphone`, `Monitor`, `Target`, `Feather`, `HeartPulse`, `Circle`

### Trinket Shapes (`shape`, on trinkets)
16+ shapes are supported (including classic and organic/irregular forms such as `circle`, `square`, `triangle`, `star`, `hexagon`, `diamond`, `blob`, `squircle`, `scallop`, `shield`, `leaf`, `pebble`, `cloud`, etc.). If omitted in a Studio import file, a stable shape is derived from `trinket.id` at render time. Jars always follow the active theme shape. Note: trinkets inherit their jar's `color`; any `color` field on a trinket in a format 1 file is ignored with a warning and omitted on format 2 export.

### Jar Options (`layout`, `description`)
- `layout`: `"tiles"` (**Moments jar**, default) or `"form"` (**Check-in jar**). Format 1 `defaultView` (`"icons" | "form"`) is accepted (`"icons"` maps to `"tiles"`).
- `description` (string, optional, max 300 chars): short subtitle shown at the top when opening the Jar.

---

## 3. Trinket Options

- `repeats` (boolean, default `true`): `false` = at most one entry per logical day (e.g. Sleep, Mood, Bath); `true` = multiple entries per day (e.g. Moment, Meal, Exercise).
- `pinToCapture` (boolean, optional): pins this trinket to the quick-capture radial menu. **At most 3 trinkets** in the whole Studio may set `pinToCapture: true`. Allowed **only** in Moments jars (`layout: "tiles"`); setting `pinToCapture: true` in a Check-in jar fails validation.
- `label`:
  - `{ "mode": "none" }`
  - `{ "mode": "text" }`
  - `{ "mode": "library", "libraryKey": "<libraryKey>" }`
  - Note: `"auto"` is reserved for built-in presets (like `qotd`) and is forbidden in Studio JSON files.
- `rating`:
  - `{ "mode": "none" }`
  - `{ "mode": "scale", "display": "stars" | "slider" | "blocks" | "triangles" }`
- `children`: array of `trinket.key` values suggested first in "Add inside" (a trinket may never list itself; Check-in jar trinkets referenced here are dropped on import with a warning).
- `suggestOnTag` (boolean, default `true`): only relevant when `label.mode === "library"`; enables tag-to-entry shortcuts (e.g. "Add Meal: Puff").

---

## 4. Qubit Kinds & Configs

- `level`: `"core"` or `"extra"` (`"core"` fields block entry saving when visible and unfilled; `"extra"` fields stay optional).
- `inherit`: boolean (default `true` for `time` and `library` qubits; `false` opts out).
- `showInCalendar`: boolean (optional).
- `showOnCycle`: boolean (optional, for `scale`, `yesno`, `number`).

Allowed `kind` values and `config` shapes:

1. `yesno`
   - `config`: `{ "noOnSavedDay"?: boolean (default true), "tracking"?: { "mode": "yesno", "want": "yes" | "no" } }`
2. `scale` (stored 0..10 internally; divisions are fixed by display: `stars`=5, `triangles`=7, `slider`=10, `blocks`=10)
   - `config`: `{ "display": "stars" | "slider" | "blocks" | "triangles", "tracking"?: { "mode": "compare", "op": "gte" | "lte" | "eq", "value": number } }`
3. `number`
   - `config`: `{ "unit"?: string, "min"?: number, "max"?: number, "step"?: number, "aggregate"?: "sum" | "avg" | "last", "zeroOnSavedDay"?: boolean, "tracking"?: { "mode": "compare", "op": "gte" | "lte" | "eq", "value": number } }`
4. `text` (plain text only, no Markdown)
   - `config`: `{ "multiline": boolean, "maxLength"?: number, "tags"?: boolean }`
5. `time`
   - `config`: `{ "anchor"?: "endsOnDay" | "startsOnDay" (default "endsOnDay"), "tracking"?: { "mode": "duration", "op": "gte" | "lte" | "eq", "minutes": number } | { "mode": "window", "start": "HH:mm", "end": "HH:mm", "toleranceMin": number } }`
   - Use `"anchor": "endsOnDay"` for overnight sleep logged on the morning you wake up, and `"anchor": "startsOnDay"` for daytime events. Format 1 fields (`mode`, `accepts`, `snapMinutes`) are ignored with a warning on import.
6. `library`
   - `config`: `{ "libraryKey": string, "multi": boolean, "creatable": boolean }`
7. `media`
   - `config`: `{ "allows": "photo" | "video" | "both", "maxPhotos"?: number, "maxSeconds"?: number }` (video max allowed: `30`)
8. `voice`
   - `config`: `{ "maxSeconds"?: number }` (default `300`)
9. `link`
   - `config`: `{}`
10. `choice` (import/export convenience kind; expands to grouped `yesno` qubits in the DB)
   - `config`: `{ "mode": "single" | "multi", "options": [{ "key": string, "title": string }] }` (2 to 8 options; unique option keys; no `__` in qubit or option key; `tracking` is not allowed). Expands to `importKey` values `<choiceKey>__<optionKey>`. In `showWhen.answer`, a qubit on the same trinket can depend on a choice option via `qubitKey: "<choiceKey>__<optionKey>"` with `truthy` or `eq: true`.

---

## 5. `showWhen` Rules (Optional on Jars, Trinkets, Qubits)

All conditions present in `showWhen` must hold:
- `weekdays`: array of `0..6` (`0` = Sunday .. `6` = Saturday)
- `monthDays`: array of `1..31`
- `chapterDay`: `{ "from": "start" | "end", "days": number[] }` (1-indexed)
- `yearDate`: `{ "month": 1..12, "day": 1..31 }`
- `date`: `"YYYY-MM-DD"`
- `cycleActive`: `boolean`
- `timeWindow`: `{ "from": "HH:mm", "to": "HH:mm" }` (follows logical day; only greys out jars on live Home; never hides trinkets in Day Review or saved-day analysis)
- `answer`: `{ "qubitKey": string, "op": "eq" | "truthy" | "in", "value"?: unknown }` (**disallowed on jars**; must reference a `qubitKey` in the **same trinket**)

---

## 6. `aliases` & `presets`

- `aliases`: maps semantic names (`mood`, `happiness`, `energy`, `sleepMinutes`, `exercise`, `study`, `studyMinutes`, `water`, `bath`, `screenHours`) to `"<trinketKey>.<qubitKey>.<metric>"`, where `<metric>` is:
  - `value` (for `scale` or `number`)
  - `done` (for `yesno`)
  - `minutes` (for `time`)
  - `written` (for `text`)
- `presets`: currently only `{ "id": "qotd", "jarKey": "<existingJarKey>", "options"?: { "themes"?: string[] } }`.

---

## 7. Design Tips for Good Trends

- Recommended scale: ~9 or fewer jars, ~8 or fewer qubits per trinket, at most 3 `pinToCapture` trinkets.
- For rich Insights, include a small daily non-repeating backbone (e.g., Mood, Energy, Sleep) alongside repeating capture-friendly trinkets (e.g., Moment, Meal, Conversation, Exercise).
- Remember: **once a qubit is created, changing its `kind`, `library`, or `unit` later is blocked** (you have to retire it and create a new one).
- Never include personal data if committing starter files to a public repository.
