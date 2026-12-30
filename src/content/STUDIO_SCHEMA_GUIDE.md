# Trinqle v3 Studio JSON Schema & Authoring Guide

Copy-paste this entire file into any AI assistant alongside a description of the Studio you want to generate, then save the resulting JSON into `src/content/starter-studio.json` or import it inside the app under **Profile -> Studio -> Import**.

---

## 1. Complete Valid Example

UTF-8 JSON. Only `format` and `formatVersion` are strictly required; all other top-level sections are optional.

```json
{
  "format": "trinqle-studio",
  "formatVersion": 2,
  "meta": {
    "name": "Example Studio",
    "description": "Balanced daily check-ins, moments, choices, and reflections.",
    "author": "Trinqle"
  },
  "settings": {
    "dayStartsAt": "03:00",
    "dayReview": {
      "from": "21:00",
      "to": "03:00",
      "alwaysOpen": false
    }
  },
  "aliases": {
    "mood": "check-in.mood.value",
    "sleepMinutes": "sleep.slept.minutes"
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
        { "name": "Alex", "aliases": ["Al"], "since": "2026-01" }
      ]
    },
    {
      "key": "places",
      "name": "Places",
      "color": "teal",
      "underline": "dotted",
      "autoTag": true,
      "items": [
        { "name": "Home" },
        { "name": "Cafe" }
      ]
    }
  ],
  "jars": [
    {
      "key": "daily",
      "title": "Daily Check-in",
      "description": "Short daily pulse logged once per day.",
      "icon": "SunMoon",
      "color": "rose",
      "layout": "form",
      "trinkets": [
        {
          "key": "check-in",
          "title": "Check-in",
          "icon": "HeartPulse",
          "shape": "circle",
          "repeats": false,
          "label": { "mode": "none" },
          "qubits": [
            {
              "key": "mood",
              "title": "Mood",
              "kind": "scale",
              "level": "core",
              "showInCalendar": true,
              "showOnCycle": true,
              "config": { "display": "triangles" }
            },
            {
              "key": "hydration",
              "title": "Water",
              "kind": "number",
              "level": "extra",
              "config": {
                "unit": "glasses",
                "min": 0,
                "max": 20,
                "step": 1,
                "aggregate": "sum",
                "zeroOnSavedDay": true,
                "tracking": { "mode": "compare", "op": "gte", "value": 8 }
              }
            }
          ]
        },
        {
          "key": "sleep",
          "title": "Sleep",
          "icon": "BedDouble",
          "shape": "diamond",
          "repeats": false,
          "label": { "mode": "none" },
          "qubits": [
            {
              "key": "slept",
              "title": "Slept",
              "kind": "time",
              "level": "core",
              "config": {
                "anchor": "endsOnDay",
                "tracking": { "mode": "duration", "op": "gte", "minutes": 450 }
              }
            },
            {
              "key": "sleep-quality",
              "title": "Sleep quality",
              "kind": "scale",
              "level": "extra",
              "config": { "display": "stars" }
            }
          ]
        }
      ]
    },
    {
      "key": "moments",
      "title": "Moments",
      "description": "Events, meals, and nested memories.",
      "icon": "Sparkles",
      "color": "amber",
      "layout": "tiles",
      "trinkets": [
        {
          "key": "moment",
          "title": "Moment",
          "icon": "Sparkles",
          "shape": "star",
          "repeats": true,
          "pinToCapture": true,
          "label": { "mode": "text" },
          "children": ["moment"],
          "qubits": [
            {
              "key": "moment-kind",
              "title": "Kind",
              "kind": "choice",
              "level": "core",
              "config": {
                "mode": "single",
                "display": "buttons",
                "options": [
                  { "key": "outing", "title": "Outing" },
                  { "key": "call", "title": "Call" },
                  { "key": "quiet", "title": "Quiet time" }
                ]
              }
            },
            {
              "key": "moment-place",
              "title": "Place",
              "kind": "library",
              "level": "extra",
              "showWhen": {
                "answer": { "qubitKey": "moment-kind__outing", "op": "truthy" }
              },
              "config": { "libraryKey": "places", "multi": false, "creatable": true }
            },
            {
              "key": "moment-with",
              "title": "With",
              "kind": "library",
              "level": "extra",
              "config": { "libraryKey": "people", "multi": true, "creatable": true }
            },
            {
              "key": "moment-note",
              "title": "Notes",
              "kind": "text",
              "level": "extra",
              "config": { "multiline": true, "tags": true }
            },
            {
              "key": "moment-media",
              "title": "Media",
              "kind": "media",
              "level": "extra",
              "config": { "allows": "both", "maxPhotos": 4, "maxSeconds": 30 }
            },
            {
              "key": "moment-voice",
              "title": "Voice",
              "kind": "voice",
              "level": "extra",
              "config": { "maxSeconds": 300 }
            },
            {
              "key": "moment-link",
              "title": "Reference",
              "kind": "link",
              "level": "extra",
              "config": {}
            },
            {
              "key": "moment-favorite",
              "title": "Save highlight?",
              "kind": "yesno",
              "level": "extra",
              "config": { "noOnSavedDay": true }
            }
          ]
        }
      ]
    },
    {
      "key": "reflection",
      "title": "Reflection",
      "icon": "Feather",
      "color": "lavender",
      "layout": "tiles",
      "trinkets": []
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

## 2. Keys, Tokens & Limits

### Keys (`key`)
- Allowed characters: letters, digits, `-`, `_` (`/^[A-Za-z0-9_-]{1,40}$/`).
- Double underscore (`__`) is **disallowed** inside `choice` qubit keys and their option keys because option references in `showWhen` use `choiceKey__optionKey`.
- Uniqueness:
  - `libraries[].key` unique among libraries.
  - `jars[].key` unique among jars.
  - `trinkets[].key` unique across all jars.
  - `qubits[].key` unique across the **entire file**; option keys unique within their `choice` qubit.
- Keys persist as `importKey` on jars, trinkets, qubits, choice options, and libraries (including items created inside the app), so exporting and re-importing in **Update** mode matches existing items instead of duplicating them.

### Colors (`color`)
Only these 12 theme-safe palette keys are allowed:
`rose`, `coral`, `amber`, `gold`, `sage`, `mint`, `teal`, `sky`, `cobalt`, `lavender`, `plum`, `slate`

### Underline Styles (`underline`, on libraries)
`solid`, `dotted`, `dashed`, `wavy`, `double`

### Icons (`icon`, on jars and trinkets)
Built-in Lucide icon names (unknown names fall back to `Circle`):
`Sparkles`, `Heart`, `Moon`, `Sun`, `SunMoon`, `Bed`, `BedDouble`, `AlarmClock`, `Clock`, `Activity`, `Dumbbell`, `Brain`, `Smile`, `Flame`, `Zap`, `Utensils`, `Apple`, `Coffee`, `Droplets`, `Bath`, `Pill`, `BookOpen`, `GraduationCap`, `Briefcase`, `Code`, `PenLine`, `Home`, `Users`, `MessageCircle`, `Music`, `Headphones`, `Palette`, `Camera`, `Gamepad2`, `Leaf`, `Flower2`, `CloudRain`, `Compass`, `Star`, `Shield`, `Check`, `ListChecks`, `MapPin`, `CalendarDays`, `CalendarCheck`, `Sprout`, `Footprints`, `Smartphone`, `Monitor`, `Target`, `Feather`, `HeartPulse`, `Circle`

### Trinket Shapes (`shape`, on trinkets)
Classic and organic silhouettes (e.g., `circle`, `square`, `triangle`, `star`, `hexagon`, `diamond`, `blob`, `squircle`, `scallop`, `shield`, `leaf`, `pebble`, `cloud`, etc.). Trinkets always inherit their jar's `color`.

### Character & Count Limits
- Jar title: 60 chars
- Jar description: 300 chars
- Trinket title: 100 chars
- Qubit title / choice option title: 60 chars
- Library name / item name: 60 chars
- Number unit label: 30 chars
- Short text / single-line field: 500 chars
- Long text / multiline field: 5000 chars
- `pinToCapture: true`: max **3** trinkets per Studio (Moments jars only)
- `choice` options: **2 to 50** active options per `choice` qubit
- Entry nesting depth: max **3** levels (self-nesting is allowed)

---

## 3. Jars & Trinkets

### Jar fields
- `layout`: `"tiles"` (**Moments jar**, default) or `"form"` (**Check-in jar**).
- `description` (optional string, max 300 chars).
- `showWhen` (optional; `answer` rules are disallowed on jars).

### Trinket fields
- `repeats` (boolean, default `true`): `false` allows at most one entry per logical day; `true` allows multiple entries per day.
- `pinToCapture` (boolean, optional): pins the trinket to the quick-capture radial menu. Max 3 across the Studio; **Moments jars (`layout: "tiles"`) only**.
- `label`:
  - `{ "mode": "none" }`
  - `{ "mode": "text" }`
  - `{ "mode": "library", "libraryKey": "<libraryKey>" }`
  - `"auto"` is reserved for built-in presets (such as `qotd`) and is rejected in Studio JSON files.
- `children`: array of `trinket.key` values suggested first in **Add inside**. A trinket **may list itself** for self-nesting (up to the 3-level nesting depth limit). References to Check-in jar trinkets are ignored with a warning on import.
- `suggestOnTag` (boolean, default `true`): enables tag-to-entry shortcuts when `label.mode === "library"`.
- `showWhen` (optional).

> Note: Built-in trinket ratings (`trinket.rating`) have been removed in v3.0.1. To rate an entry, add a `scale` qubit (for example, `"display": "stars"`).

---

## 4. Qubit Kinds & Configs

Common fields on every qubit:
- `key` (string, unique across the file)
- `title` (string, max 60 chars)
- `kind` (one of the 10 kinds below)
- `level`: `"core"` or `"extra"` (`"core"` blocks entry saving when visible and unfilled)
- `showInCalendar` (optional boolean)
- `showOnCycle` (optional boolean; useful for `scale`, `yesno`, `number`)
- `showWhen` (optional)

> Note: Automatic qubit inheritance (`inherit`) has been removed in v3.0.1.

### The 10 Qubit Kinds

1. **`yesno`**
   - `config`: `{ "noOnSavedDay"?: boolean (default true), "tracking"?: { "mode": "yesno", "want": "yes" | "no" } }`
2. **`choice`** (stored as a single `choice` qubit; answer value is `string[]` of option IDs)
   - `config`:
     ```json
     {
       "mode": "single" | "multi",
       "display": "buttons" | "dropdown",
       "unansweredOnSavedDay": "no" | "null",
       "options": [
         { "key": "opt-a", "title": "Option A" },
         { "key": "opt-b", "title": "Option B" }
       ]
     }
     ```
   - `display` defaults to `"buttons"` (compact wrapping chips). `"dropdown"` renders a searchable single/multi select without in-place option creation.
   - 2 to 50 options; unique option keys; no `__` in qubit key or option key; `tracking` is not allowed.
   - In `showWhen.answer`, depend on a choice option using `qubitKey: "<choiceKey>__<optionKey>"` with `"op": "truthy"` or `"eq": true` (or reference `"<choiceKey>"` directly with `"op": "in"`).
3. **`scale`** (stored 0..10 internally; fixed steps per display: `stars`=5, `triangles`=7, `slider`=10, `blocks`=10)
   - `config`: `{ "display": "stars" | "triangles" | "slider" | "blocks", "tracking"?: { "mode": "compare", "op": "gte" | "lte" | "eq", "value": number } }`
   - Do not use `"faces"` on scale qubits (faces are reserved for the Day Rating).
4. **`number`**
   - `config`: `{ "unit"?: string, "min"?: number, "max"?: number, "step"?: number, "aggregate"?: "sum" | "avg" | "last", "zeroOnSavedDay"?: boolean, "tracking"?: { "mode": "compare", "op": "gte" | "lte" | "eq", "value": number } }`
5. **`text`** (plain text, no Markdown)
   - `config`: `{ "multiline": boolean, "maxLength"?: number, "tags"?: boolean }`
6. **`time`**
   - `config`: `{ "anchor"?: "endsOnDay" | "startsOnDay" (default "endsOnDay"), "tracking"?: { "mode": "duration", "op": "gte" | "lte" | "eq", "minutes": number } | { "mode": "window", "start": "HH:mm", "end": "HH:mm", "toleranceMin": number } }`
   - Use `"endsOnDay"` for overnight sleep logged on wake-up day, and `"startsOnDay"` for daytime sessions.
7. **`library`**
   - `config`: `{ "libraryKey": string, "multi": boolean, "creatable": boolean }`
8. **`media`**
   - `config`: `{ "allows": "photo" | "video" | "both", "maxPhotos"?: number, "maxSeconds"?: number }` (max video duration: `30` seconds)
9. **`voice`**
   - `config`: `{ "maxSeconds"?: number }` (default `300` seconds)
10. **`link`**
    - `config`: `{}`

---

## 5. `showWhen` Rules (Optional on Jars, Trinkets, Qubits)

All conditions present in `showWhen` must hold:
- `weekdays`: array of `0..6` (`0` = Sunday .. `6` = Saturday)
- `monthDays`: array of `1..31`
- `chapterDay`: `{ "from": "start" | "end", "days": number[] }` (1-indexed, `1..45`)
- `yearDate`: `{ "month": 1..12, "day": 1..31 }`
- `date`: `"YYYY-MM-DD"`
- `cycleActive`: `boolean`
- `timeWindow`: `{ "from": "HH:mm", "to": "HH:mm" }` (follows logical day; only dims jars on live Home, never hides trinkets in Day Review or saved-day analysis)
- `answer`: `{ "qubitKey": string, "op": "eq" | "truthy" | "in", "value"?: unknown }` (disallowed on jars; must reference a qubit or `<choiceKey>__<optionKey>` in the **same trinket**)

---

## 6. `settings`, `aliases` & `presets`

### `settings`
- `dayStartsAt`: `"HH:mm"` (default `"03:00"`)
- `dayReview`: `{ "from": "HH:mm", "to": "HH:mm", "alwaysOpen": boolean }` (`to` may not cross `dayStartsAt`)

### `aliases`
Maps semantic names (`mood`, `happiness`, `energy`, `sleepMinutes`, `exercise`, `study`, `studyMinutes`, `water`, `bath`, `screenHours`) to `"<trinketKey>.<qubitKey>.<metric>"`, where `<metric>` is:
- `value` (`scale` or `number`)
- `done` (`yesno`)
- `minutes` (`time`)
- `written` (`text`)

### `presets` (all 6 supported IDs)
Each entry is `{ "id": "<presetId>", "jarKey": "<existingJarKey>", "options"?: { ... } }`:
- `qotd`: Question of the Day (`repeats: false`, auto-prompt label, optional theme tagging library)
- `gratitude`: Gratitude reflection trinket
- `sleep-log`: Sleep tracker (`time` duration + `Sleep quality` stars scale + optional dream notes)
- `mood-check-in`: Mood (`triangles`), Energy (`blocks`), Stress (`slider`)
- `photo-moment`: Repeating photo/video moment trinket
- `weekly-review`: Weekly review trinket (`showWhen.weekdays: [0]` + `Weekly rating` stars scale)

---

## 7. Add vs Update Import Behavior

When importing a Studio JSON file in **Profile -> Studio -> Import**:
- **Add mode:** Creates new jars, trinkets, qubits, and libraries from the file alongside what you already have. Useful for adding a template or pack into an existing Studio.
- **Update mode:** Matches existing items by their `key` / `importKey`:
  - Matched jars, trinkets, qubits, libraries, and choice options are **updated in place** with their IDs preserved (so history, charts, and insights stay connected).
  - Removed choice options in a matched `choice` qubit are **retired** (`retired: true`), never deleted, so historical answers remain readable.
  - Incompatible changes to a qubit's `kind`, `library`, or `unit` are rejected rather than corrupting past data.
  - Exported JSON includes persisted `importKey` values, so exporting your Studio, tweaking it, and re-importing in **Update** mode does not duplicate items.

---

## 8. Design Tips

- Keep it light: ~9 or fewer jars, ~8 or fewer qubits per trinket, at most 3 `pinToCapture` trinkets.
- Pair a small daily non-repeating backbone (e.g., Mood, Sleep) with repeating capture-friendly trinkets (e.g., Moment, Meal, Conversation).
- Once a qubit is created, changing its `kind`, `library`, or `unit` is blocked — retire it and create a new qubit instead.
- Never include personal data in files committed to a public repository.
