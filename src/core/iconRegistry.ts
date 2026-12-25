export type IconGuideArea =
  | 'navigation'
  | 'journaling'
  | 'home_charts'
  | 'chapters_storybook'
  | 'cycle'
  | 'settings_security'

export type IconSymbolName =
  | 'Home'
  | 'LayoutDashboard'
  | 'Sparkles'
  | 'BookOpen'
  | 'User'
  | 'X'
  | 'Maximize2'
  | 'Star'
  | 'TrendingUp'
  | 'BarChart2'
  | 'ChevronLeft'
  | 'ChevronRight'
  | 'RefreshCw'
  | 'Edit2'
  | 'Plus'
  | 'Trash2'
  | 'GripVertical'
  | 'MoreHorizontal'
  | 'Calendar'
  | 'Download'
  | 'Upload'
  | 'Settings'
  | 'Eye'
  | 'Delete'
  | 'Droplet'
  | 'Info'
  | 'FolderKanban'
  | 'ChevronUp'
  | 'ChevronDown'
  | 'XCircle'
  | 'Smile'
  | 'Minus'
  | 'GitMerge'
  | 'Compass'
  | 'Undo2'
  | 'Redo2'
  | 'Layers'
  | 'Mic'
  | 'Check'
  | 'RotateCcw'
  | 'ArrowUp'
  | 'ArrowDown'
  | 'Link2'
  | 'ExternalLink'
  | 'Clock'
  | 'LayoutGrid'
  | 'List'
  | 'Archive'
  | 'GitBranch'
  | 'Bookmark'
  | 'Image'
  | 'Camera'
  | 'FileText'
  | 'Type'

export interface IconRegistryEntry {
  id: string
  area: IconGuideArea
  iconName: IconSymbolName
  label: string
  activeLabel?: string
  meaning: string
  where: string
  details: string
}

export const ICON_GUIDE_AREAS: ReadonlyArray<{
  id: IconGuideArea
  title: string
  description: string
}> = [
  {
    id: 'navigation',
    title: 'Navigation & Windows',
    description: 'Bottom bar tabs, dismissal buttons, and modal controls.',
  },
  {
    id: 'journaling',
    title: 'Nightly Journaling & Forms',
    description: 'Buttons on Tonight’s Form, Reading View, QOTD, and the Form Editor.',
  },
  {
    id: 'home_charts',
    title: 'Home, Charts & Insights',
    description: 'Expand, star, pin to Home, chart types, and quick Explore links.',
  },
  {
    id: 'chapters_storybook',
    title: 'Chapters & Storybook',
    description: 'Flip pages, reorder or curate pages in the builder, and export keepsakes.',
  },
  {
    id: 'cycle',
    title: 'Cycle Calendar',
    description: 'Period logging, cycle date editing, and phase history inspect controls.',
  },
  {
    id: 'settings_security',
    title: 'Security & Privacy',
    description: 'PIN lock screen keypad controls and secret visibility toggles.',
  },
] as const

export const ICON_REGISTRY = {
  // Navigation & Windows
  nav_home: {
    id: 'nav_home',
    area: 'navigation',
    iconName: 'Home',
    label: 'Home tab',
    meaning: 'Switches to your Home screen with active chapter, Tonight’s form, and companion.',
    where: 'Bottom navigation bar (center icon)',
    details: 'Your daily landing space. The icon adapts visually to match your active Trinqle theme.',
  },
  nav_archive: {
    id: 'nav_archive',
    area: 'navigation',
    iconName: 'BookOpen',
    label: 'Archive tab',
    meaning: 'Browse closed chapter Storybooks, search past entries, and revisit Great & Tough days.',
    where: 'Bottom navigation bar',
    details: 'Opens the tabless Archive shelf so you can flip through finished Storybooks or search history.',
  },
  nav_dashboard: {
    id: 'nav_dashboard',
    area: 'navigation',
    iconName: 'LayoutDashboard',
    label: 'Dashboard tab',
    meaning: 'View live charts, heatmaps, time distributions, and chapter trends.',
    where: 'Bottom navigation bar',
    details: 'Displays auto-generated charts from your journal parts, filterable by timeframe and chart type.',
  },
  nav_insights: {
    id: 'nav_insights',
    area: 'navigation',
    iconName: 'Sparkles',
    label: 'Insights tab',
    meaning: 'Review statistical patterns, correlations, and target achievements discovered on-device.',
    where: 'Bottom navigation bar',
    details: 'Generates and stores local findings without sending any writing or metrics off your device.',
  },
  nav_profile: {
    id: 'nav_profile',
    area: 'navigation',
    iconName: 'User',
    label: 'Profile tab',
    meaning: 'Manage your name, Form Editor, themes, companion, Backups, and App Settings.',
    where: 'Bottom navigation bar',
    details: 'Top right inside Profile also holds the Settings gear for day-change time, modules, and PIN lock.',
  },
  modal_close: {
    id: 'modal_close',
    area: 'navigation',
    iconName: 'X',
    label: 'Close',
    meaning: 'Closes the current dialog, picker, or preview sheet without discarding saved data.',
    where: 'Top-right corner of popups and sheets',
    details: 'Returns cleanly to the underlying screen.',
  },
  dismiss_banner: {
    id: 'dismiss_banner',
    area: 'navigation',
    iconName: 'X',
    label: 'Dismiss notice',
    meaning: 'Hides a temporary reminder card such as Sunday Insights or backup nudge.',
    where: 'Top-right corner of notification banners',
    details: 'Only dismisses the temporary card; it does not delete underlying logs or reminders.',
  },
  back_arrow: {
    id: 'back_arrow',
    area: 'navigation',
    iconName: 'ChevronLeft',
    label: 'Back',
    meaning: 'Steps back from a full-screen subpage.',
    where: 'Top-left header of Cycle or full-screen views',
    details: 'Preserves your active tab context when returning.',
  },
  companion_restore: {
    id: 'companion_restore',
    area: 'navigation',
    iconName: 'ChevronRight',
    label: 'Show capture button',
    meaning: 'Brings the docked floating capture character back onto the screen.',
    where: 'Docked edge tab after swiping the floating capture button off-screen',
    details: 'Tap the small arrow tab along any screen edge to unhide the quick capture character.',
  },

  // Journaling & Forms
  form_add_to_reflections: {
    id: 'form_add_to_reflections',
    area: 'journaling',
    iconName: 'BookOpen',
    label: 'Add to reflections',
    activeLabel: 'Added to reflections',
    meaning: 'Saves a text journal answer as a curated Reflection block for your Chapter Storybook.',
    where: 'Text fields inside Nightly Form & Reading View',
    details: 'Tap once to include that text snippet in your chapter’s Reflections section; tap again to remove.',
  },
  day_highlight_to_book: {
    id: 'day_highlight_to_book',
    area: 'journaling',
    iconName: 'BookOpen',
    label: 'Add highlight to book',
    activeLabel: 'Added to book',
    meaning: 'Curates this day’s Highlights entry for the Highlights pages of your Chapter Storybook.',
    where: 'Home Day Preview & Reading View header',
    details: 'Highlighted days flow onto Storybook Highlights pages in chronological order.',
  },
  qotd_reroll: {
    id: 'qotd_reroll',
    area: 'journaling',
    iconName: 'RefreshCw',
    label: 'Re-roll question',
    meaning: 'Swaps today’s Question of the Day prompt for another prompt from your enabled themes.',
    where: 'Question of the Day card on Home',
    details: 'Available before saving an answer for that logical day.',
  },
  qotd_edit: {
    id: 'qotd_edit',
    area: 'journaling',
    iconName: 'Edit2',
    label: 'Edit QOTD answer',
    meaning: 'Re-opens a saved Question of the Day response so you can revise it.',
    where: 'Saved Question of the Day card on Home',
    details: 'Edits save locally to the current day entry without altering past days.',
  },
  qotd_add_to_book: {
    id: 'qotd_add_to_book',
    area: 'journaling',
    iconName: 'BookOpen',
    label: 'Add to book',
    activeLabel: 'Added to book',
    meaning: 'Includes this QOTD prompt and answer in your active Chapter Storybook.',
    where: 'Saved Question of the Day card on Home',
    details: 'Selected QOTDs also count toward your QOTD section theme summary.',
  },
  cycle_quick_log: {
    id: 'cycle_quick_log',
    area: 'journaling',
    iconName: 'Droplet',
    label: 'Log cycle or period',
    meaning: 'Opens the quick period flow & symptoms drawer directly from tonight’s journal form.',
    where: 'Nightly Form top header (when Cycle Tracking is enabled)',
    details: 'Lets you record period start/end or daily flow without leaving your evening check-in.',
  },
  day_rating_clear: {
    id: 'day_rating_clear',
    area: 'journaling',
    iconName: 'XCircle',
    label: 'Clear day rating',
    meaning: 'Clears the selected day rating face.',
    where: 'Day Header step inside Nightly Form',
    details: 'Resets the rating if you want to leave a neutral or unrated entry.',
  },
  rating_face_pick: {
    id: 'rating_face_pick',
    area: 'journaling',
    iconName: 'Smile',
    label: 'Rate day',
    meaning: 'Sets your overall feeling rating (Great, Good, Okay, Low, Awful) or clears an active selection.',
    where: 'Day Header & Scale Face widgets',
    details: 'Also drives Great vs Tough day collections in Archive and Best/Worst spreads.',
  },
  voice_dictate: {
    id: 'voice_dictate',
    area: 'journaling',
    iconName: 'Mic',
    label: 'Dictate with voice',
    meaning: 'Records speech and inserts the transcribed text into the field without saving audio.',
    where: 'Text fields, Day Highlights, and Question of the Day dialog',
    details: 'Uses your chosen offline Whisper model or opt-in Groq transcription in Settings.',
  },
  camera_flip: {
    id: 'camera_flip',
    area: 'journaling',
    iconName: 'RefreshCw',
    label: 'Flip camera',
    meaning: 'Switches between back camera and front selfie mode in the camera screen.',
    where: 'Interactive camera screen top-right control (or double-tap viewfinder)',
    details: 'Double-tapping the live preview or pressing this button toggles selfie mode.',
  },
  form_manage_libraries: {
    id: 'form_manage_libraries',
    area: 'journaling',
    iconName: 'FolderKanban',
    label: 'Manage libraries',
    meaning: 'Opens reusable tag/word libraries linked to picker parts.',
    where: 'Part configuration sheet in the Form Editor',
    details: 'Add, rename, or retire reusable tags across multiple questions.',
  },
  studio_jar_type_info: {
    id: 'studio_jar_type_info',
    area: 'journaling',
    iconName: 'Info',
    label: 'Explain Moments vs Check-in jars',
    meaning: 'Toggles a compact explanation comparing Moments tile jars and Check-in stacked form jars.',
    where: 'Studio Jar editor header controls',
    details: 'Clarifies when to use repeating tile jars versus once-a-day check-in forms.',
  },
  form_import_pack: {
    id: 'form_import_pack',
    area: 'journaling',
    iconName: 'Upload',
    label: 'Import form pack',
    meaning: 'Imports a Form Pack JSON schema into the Form Editor.',
    where: 'Form Editor top toolbar',
    details: 'Validates against formatVersion 2 before updating future days without rewriting locked history.',
  },
  form_export_pack: {
    id: 'form_export_pack',
    area: 'journaling',
    iconName: 'Download',
    label: 'Export form pack',
    meaning: 'Downloads your current form structure as a portable Form Pack JSON file.',
    where: 'Form Editor top toolbar',
    details: 'Share or back up your custom sections, questions, and libraries.',
  },
  form_add_section: {
    id: 'form_add_section',
    area: 'journaling',
    iconName: 'Plus',
    label: 'Add section',
    meaning: 'Creates a new form section tab or adds a new question/part.',
    where: 'Form Editor section tabs & question boxes',
    details: 'Also used for Confirm (+) / Cancel (X) inline section creation controls.',
  },
  form_cancel_action: {
    id: 'form_cancel_action',
    area: 'journaling',
    iconName: 'X',
    label: 'Cancel',
    meaning: 'Cancels adding a new section or closing a sheet.',
    where: 'Form Editor inline add bar',
    details: 'Discards the unsaved section name.',
  },
  form_drag_reorder: {
    id: 'form_drag_reorder',
    area: 'journaling',
    iconName: 'GripVertical',
    label: 'Drag to reorder',
    meaning: 'Hold and drag to rearrange sections, questions, or parts in order.',
    where: 'Form Editor question & part cards',
    details: 'Updates display order for tonight’s form cleanly.',
  },
  form_undo: {
    id: 'form_undo',
    area: 'journaling',
    iconName: 'Undo2',
    label: 'Undo edit',
    meaning: 'Steps backward one change in your Form Editor draft.',
    where: 'Form Editor top toolbar',
    details: 'Works up to 50 draft edits until you save or exit.',
  },
  form_redo: {
    id: 'form_redo',
    area: 'journaling',
    iconName: 'Redo2',
    label: 'Redo edit',
    meaning: 'Restores the last undone change in your Form Editor draft.',
    where: 'Form Editor top toolbar',
    details: 'Re-applies edits undone during this editing session.',
  },
  form_question_icon: {
    id: 'form_question_icon',
    area: 'journaling',
    iconName: 'Sparkles',
    label: 'Question icon',
    meaning: 'Chooses the icon badge shown on the question header during nightly check-in.',
    where: 'Question settings sheet in the Form Editor',
    details: 'Tap to browse and pick from the built-in Lucide icon gallery.',
  },
  trinket_shape: {
    id: 'trinket_shape',
    area: 'journaling',
    iconName: 'Sparkles',
    label: 'Trinket shape',
    meaning: 'Selects an explicit icon silhouette (circle, square, triangle, star, hexagon, diamond, or blob) for a trinket.',
    where: 'Trinket settings tray in Studio',
    details: 'Each trinket keeps its chosen shape independently of the active theme jar shape.',
  },
  studio_color_picker: {
    id: 'studio_color_picker',
    area: 'journaling',
    iconName: 'ChevronDown',
    label: 'Choose colour swatch',
    meaning: 'Opens the visual swatch selector to pick an independent colour for a Jar, Trinket, or Library.',
    where: 'Jar modal, Trinket tray header, and Library settings in Studio',
    details: 'Displays compact visual swatches below the trigger without overriding other Studio items.',
  },
  form_question_options: {
    id: 'form_question_options',
    area: 'journaling',
    iconName: 'MoreHorizontal',
    label: 'Question options',
    meaning: 'Opens scheduling rules (Show When), repeats toggle, and label settings for a question.',
    where: 'Question card top-right in the Form Editor',
    details: 'Configure conditional display rules without affecting older chapters.',
  },
  form_delete_item: {
    id: 'form_delete_item',
    area: 'journaling',
    iconName: 'Trash2',
    label: 'Delete',
    meaning: 'Retires or removes a custom section, question, or part.',
    where: 'Form Editor question or part sheet',
    details: 'Existing journal answers remain readable inside Reading View even after a part is retired.',
  },

  // Home, Charts & Insights
  home_expand_card: {
    id: 'home_expand_card',
    area: 'home_charts',
    iconName: 'ChevronDown',
    label: 'Expand section',
    activeLabel: 'Collapse section',
    meaning: 'Unfolds or collapses Home widgets like Chapter Heatmap, Pinned Charts, or Monthly Calendar.',
    where: 'Home cards',
    details: 'Keeps Home calm and scrollable while giving full month calendars or charts when expanded.',
  },
  home_carousel_slide: {
    id: 'home_carousel_slide',
    area: 'home_charts',
    iconName: 'ChevronRight',
    label: 'Switch carousel dot',
    meaning: 'Jumps directly between the chapter heatmap, pinned charts, or chapter & cycle banners.',
    where: 'Dot indicators beneath Home carousels',
    details: 'Works alongside horizontal swiping on touchscreens.',
  },
  home_prev_month: {
    id: 'home_prev_month',
    area: 'home_charts',
    iconName: 'ChevronLeft',
    label: 'Previous month',
    meaning: 'Moves the Monthly Calendar back by one month.',
    where: 'Monthly Calendar card on Home',
    details: 'Tap any filled day dot afterward to inspect that day in Reading View.',
  },
  home_next_month: {
    id: 'home_next_month',
    area: 'home_charts',
    iconName: 'ChevronRight',
    label: 'Next month',
    meaning: 'Moves the Monthly Calendar forward by one month.',
    where: 'Monthly Calendar card on Home',
    details: 'Disabled past the current calendar horizon when unneeded.',
  },
  calendar_manage_layers: {
    id: 'calendar_manage_layers',
    area: 'home_charts',
    iconName: 'Layers',
    label: 'Manage calendar parts',
    meaning: 'Opens a quick picker to add or remove form parts shown on the Monthly Calendar.',
    where: 'Monthly Calendar card on Home (left of layer chips)',
    details: 'You can also press and hold any part chip on the calendar to hide it quickly.',
  },
  chart_expand: {
    id: 'chart_expand',
    area: 'home_charts',
    iconName: 'Maximize2',
    label: 'Expand chart',
    activeLabel: 'Collapse chart',
    meaning: 'Opens a detailed modal or taller chart canvas with full inspection controls.',
    where: 'Dashboard & Storybook chart cards',
    details: 'Tap points inside the expanded view to inspect exact daily values.',
  },
  chart_line_mode: {
    id: 'chart_line_mode',
    area: 'home_charts',
    iconName: 'TrendingUp',
    label: 'Line chart view',
    meaning: 'Switches a chart between smoothed trend line and individual bar columns.',
    where: 'Chart card toolbar (Dashboard & Explore)',
    details: 'Useful for spotting streaks vs day-to-day spikes.',
  },
  chart_bar_mode: {
    id: 'chart_bar_mode',
    area: 'home_charts',
    iconName: 'BarChart2',
    label: 'Bar chart view',
    meaning: 'Displays daily entries or distributions as vertical bars.',
    where: 'Chart card toolbar (Dashboard & Explore)',
    details: 'Highlights missing days and comparative magnitudes cleanly.',
  },
  chart_star: {
    id: 'chart_star',
    area: 'home_charts',
    iconName: 'Star',
    label: 'Star chart',
    activeLabel: 'Unstar chart',
    meaning: 'Marks a chart as a favorite or records your 1-5 rating for an Insight.',
    where: 'Chart cards & Insights cards',
    details: 'Starred charts float to the top of your Dashboard library.',
  },
  chart_pin_home: {
    id: 'chart_pin_home',
    area: 'home_charts',
    iconName: 'Home',
    label: 'Pin to Home',
    activeLabel: 'Remove from Home',
    meaning: 'Pins or removes a Dashboard chart on your Home screen carousel (up to 5).',
    where: 'Chart card action row on Dashboard',
    details: 'Keep the charts you check most right below Tonight’s Form.',
  },
  chart_add_to_book: {
    id: 'chart_add_to_book',
    area: 'home_charts',
    iconName: 'BookOpen',
    label: 'Add to book',
    activeLabel: 'Added to book',
    meaning: 'Includes a Dashboard chart, Explore chart, or Insight in your active Chapter Storybook.',
    where: 'Chart cards, Explore screen, and Insights cards',
    details: 'Selected charts render cleanly together on Storybook Chart pages.',
  },
  insight_discard: {
    id: 'insight_discard',
    area: 'home_charts',
    iconName: 'Trash2',
    label: 'Discard insight',
    meaning: 'Hides a generated insight you do not want surfaced in your active insights feed.',
    where: 'Insights cards',
    details: 'You can filter for Discarded insights later in the Insights status dropdown.',
  },
  insight_restore: {
    id: 'insight_restore',
    area: 'home_charts',
    iconName: 'RotateCcw',
    label: 'Restore insight',
    meaning: 'Moves a discarded insight back to the active feed.',
    where: 'Insights Discarded view',
    details: 'Allows reviewing previously hidden insights anytime.',
  },
  archive_clear_search: {
    id: 'archive_clear_search',
    area: 'home_charts',
    iconName: 'X',
    label: 'Clear search',
    meaning: 'Empties the current Archive search query to reveal your Storybook and day carousels again.',
    where: 'Archive search bar',
    details: 'Appears automatically when search text is present.',
  },

  // Chapters & Storybook
  book_prev_page: {
    id: 'book_prev_page',
    area: 'chapters_storybook',
    iconName: 'ChevronLeft',
    label: 'Previous page',
    meaning: 'Turns backward by one page (portrait) or spread (landscape) in the Storybook viewer.',
    where: 'Storybook Viewer left edge & bottom bar',
    details: 'Also supports keyboard Left Arrow and edge tapping.',
  },
  book_next_page: {
    id: 'book_next_page',
    area: 'chapters_storybook',
    iconName: 'ChevronRight',
    label: 'Next page',
    meaning: 'Turns forward by one page (portrait) or spread (landscape) in the Storybook viewer.',
    where: 'Storybook Viewer right edge & bottom bar',
    details: 'Also supports keyboard Right Arrow and horizontal swipe.',
  },
  book_prev_spread: {
    id: 'book_prev_spread',
    area: 'chapters_storybook',
    iconName: 'ChevronLeft',
    label: 'Prev spread',
    meaning: 'Steps backward by one Storybook spread on the bottom navigation bar.',
    where: 'Storybook Viewer bottom controls bar',
    details: 'Works alongside the scrubber slider and left edge navigation.',
  },
  book_next_spread: {
    id: 'book_next_spread',
    area: 'chapters_storybook',
    iconName: 'ChevronRight',
    label: 'Next spread',
    meaning: 'Steps forward by one Storybook spread on the bottom navigation bar.',
    where: 'Storybook Viewer bottom controls bar',
    details: 'Works alongside the scrubber slider and right edge navigation.',
  },
  photo_prev: {
    id: 'photo_prev',
    area: 'chapters_storybook',
    iconName: 'ChevronLeft',
    label: 'Previous photo',
    meaning: 'Moves to the previous photo in the full-screen Photo Viewer.',
    where: 'Full-screen Archive Photo Viewer controls',
    details: 'Also supports horizontal swipe and the Left Arrow key.',
  },
  photo_next: {
    id: 'photo_next',
    area: 'chapters_storybook',
    iconName: 'ChevronRight',
    label: 'Next photo',
    meaning: 'Moves to the next photo in the full-screen Photo Viewer.',
    where: 'Full-screen Archive Photo Viewer controls',
    details: 'Also supports horizontal swipe and the Right Arrow key.',
  },
  number_decrement: {
    id: 'number_decrement',
    area: 'journaling',
    iconName: 'Minus',
    label: 'Decrease value',
    meaning: 'Decrements a numeric field by one step.',
    where: 'Number widgets inside Nightly Form',
    details: 'Pairs with direct numeric typing and increment step buttons.',
  },
  number_increment: {
    id: 'number_increment',
    area: 'journaling',
    iconName: 'Plus',
    label: 'Increase value',
    meaning: 'Increments a numeric field by one step.',
    where: 'Number widgets inside Nightly Form',
    details: 'Pairs with direct numeric typing and decrement step buttons.',
  },
  tag_remove: {
    id: 'tag_remove',
    area: 'journaling',
    iconName: 'X',
    label: 'Remove tag',
    meaning: 'Removes a selected tag pill or resets a time range picker entry.',
    where: 'Tag pickers & Time range controls',
    details: 'Immediate removal without deleting tags from your shared library.',
  },
  sticker_select: {
    id: 'sticker_select',
    area: 'journaling',
    iconName: 'Smile',
    label: 'Select day sticker',
    meaning: 'Assigns an illustrated sticker to represent tonight’s mood or memory.',
    where: 'Day Header sticker picker modal',
    details: 'Displayed on Home, Month calendar, Day strip, and Reading View.',
  },
  data_health_rescan: {
    id: 'data_health_rescan',
    area: 'settings_security',
    iconName: 'RefreshCw',
    label: 'Re-scan database',
    meaning: 'Re-runs the local integrity verification across all chapters, answers, and links.',
    where: 'Data Health modal (Profile -> Backup & Data Export)',
    details: 'Reports broken links or orphaned items cleanly without altering valid entries.',
  },
  library_merge_item: {
    id: 'library_merge_item',
    area: 'journaling',
    iconName: 'GitMerge',
    label: 'Merge tag item',
    meaning: 'Combines two tag library items cleanly across past form entries.',
    where: 'Library Manager row actions (Form Editor)',
    details: 'Preserves historical check-ins while unifying duplicate tags under one name.',
  },
  home_explore_open: {
    id: 'home_explore_open',
    area: 'home_charts',
    iconName: 'Compass',
    label: 'Open Explore',
    meaning: 'Opens the freeform Explore chart lab to plot any custom metric combination.',
    where: 'Floating button on Dashboard & Insights',
    details: 'Compare factors, lag days, and time ranges and save favorites to Dashboard or Storybook.',
  },
  book_fullscreen: {
    id: 'book_fullscreen',
    area: 'chapters_storybook',
    iconName: 'Maximize2',
    label: 'Fullscreen view',
    activeLabel: 'Exit fullscreen',
    meaning: 'Expands the Storybook viewer to fill the display for distraction-free reading.',
    where: 'Storybook Viewer top bar',
    details: 'Great for reading 2-page spreads in landscape.',
  },
  book_export: {
    id: 'book_export',
    area: 'chapters_storybook',
    iconName: 'Download',
    label: 'Export storybook',
    meaning: 'Opens Storybook export choices: Offline animated HTML, Print/PDF sheets, or Chapter ZIP.',
    where: 'Storybook Viewer top bar',
    details: 'HTML exports work completely offline in any browser with the Daily Forms carousel.',
  },
  builder_reorder: {
    id: 'builder_reorder',
    area: 'chapters_storybook',
    iconName: 'GripVertical',
    label: 'Drag to reorder page',
    meaning: 'Hold and drag inside the Table of Contents editor to reorder your Storybook sections.',
    where: 'Storybook Builder (Step 1 Table of Contents)',
    details: 'Changes update the Contents index numbers on your Storybook Overview page automatically.',
  },
  builder_remove_page: {
    id: 'builder_remove_page',
    area: 'chapters_storybook',
    iconName: 'Trash2',
    label: 'Remove from Storybook',
    meaning: 'Removes a section from your book Table of Contents or removes a curated pick/photo/reflection.',
    where: 'Storybook Builder TOC rows, pick preview chips, & Reflections',
    details: 'Removed TOC sections can always be restored from "+ Add removed sections".',
  },
  builder_move_step: {
    id: 'builder_move_step',
    area: 'chapters_storybook',
    iconName: 'ChevronLeft',
    label: 'Move page position',
    meaning: 'Nudges the active Storybook section earlier or later in the book.',
    where: 'Storybook Builder (Step 2 header controls)',
    details: 'Pairs with long-press tab dragging to reorder pages on mobile or desktop.',
  },
  pick_toggle_include: {
    id: 'pick_toggle_include',
    area: 'chapters_storybook',
    iconName: 'BookOpen',
    label: 'Include in book',
    activeLabel: 'Remove from book',
    meaning: 'Selects or unselects a highlight, QOTD, chart, insight, or photo inside the picker modal.',
    where: 'Storybook item/photo picker modal',
    details: 'Automatically keeps per-section book limits tidy.',
  },

  // Cycle Calendar
  cycle_edit_dates: {
    id: 'cycle_edit_dates',
    area: 'cycle',
    iconName: 'Edit2',
    label: 'Edit current cycle dates',
    meaning: 'Opens quick start/end date adjustments for your active menstrual cycle.',
    where: 'Cycle Screen header (current cycle only)',
    details: 'Restricted to the active cycle so older historical logs stay trustworthy.',
  },
  cycle_past_range: {
    id: 'cycle_past_range',
    area: 'cycle',
    iconName: 'Calendar',
    label: 'Past periods view',
    meaning: 'Opens the historical multi-cycle period range and length overview.',
    where: 'Cycle Screen summary bar',
    details: 'Helps spot typical cycle and bleeding lengths over time.',
  },
  cycle_info_details: {
    id: 'cycle_info_details',
    area: 'cycle',
    iconName: 'Info',
    label: 'Cycle details',
    meaning: 'Shows cycle phase calculation details and privacy notice.',
    where: 'Cycle Screen',
    details: 'Clarifies how phase predictions are estimates for personal reflection only.',
  },

  // Security & Settings
  pin_toggle_visibility: {
    id: 'pin_toggle_visibility',
    area: 'settings_security',
    iconName: 'Eye',
    label: 'Show answer',
    activeLabel: 'Hide answer',
    meaning: 'Toggles visibility of your typed PIN recovery answer.',
    where: 'PIN Lock recovery screen & Privacy Settings',
    details: 'Masked by default for privacy.',
  },
  pin_delete_digit: {
    id: 'pin_delete_digit',
    area: 'settings_security',
    iconName: 'Delete',
    label: 'Delete digit',
    meaning: 'Removes the last entered PIN digit on the lock screen keypad.',
    where: 'PIN Lock Screen keypad',
    details: 'Pairs cleanly with Backspace on hardware keyboards.',
  },
  pin_clear_digits: {
    id: 'pin_clear_digits',
    area: 'settings_security',
    iconName: 'X',
    label: 'Clear PIN',
    meaning: 'Clears all currently entered PIN digits to re-type from the start.',
    where: 'PIN Lock Screen keypad',
    details: 'Quick reset without triggering an unlock attempt.',
  },
  studio_move_up: {
    id: 'studio_move_up',
    area: 'journaling',
    iconName: 'ArrowUp',
    label: 'Move up',
    meaning: 'Moves a jar, trinket, or qubit earlier in order.',
    where: 'Studio editor',
    details: 'Updates display order without altering past data.',
  },
  studio_move_down: {
    id: 'studio_move_down',
    area: 'journaling',
    iconName: 'ArrowDown',
    label: 'Move down',
    meaning: 'Moves a jar, trinket, or qubit later in order.',
    where: 'Studio editor',
    details: 'Updates display order without altering past data.',
  },
  studio_retire: {
    id: 'studio_retire',
    area: 'journaling',
    iconName: 'Archive',
    label: 'Retire',
    meaning: 'Retires a jar, trinket, qubit, or item from today onward while keeping past history intact.',
    where: 'Studio editor & Library manager',
    details: 'Retired items remain readable on past days and can be restored anytime.',
  },
  studio_restore: {
    id: 'studio_restore',
    area: 'journaling',
    iconName: 'RotateCcw',
    label: 'Restore',
    meaning: 'Restores a retired jar, trinket, qubit, or library item.',
    where: 'Studio Retired tab',
    details: 'Clears validTo / retired so the item appears in active views again.',
  },
  studio_edit_item: {
    id: 'studio_edit_item',
    area: 'journaling',
    iconName: 'Edit2',
    label: 'Edit',
    meaning: 'Opens settings for a jar, trinket, qubit, or library item.',
    where: 'Studio editor',
    details: 'Edits apply in place without altering historical answers.',
  },
  entry_star: {
    id: 'entry_star',
    area: 'journaling',
    iconName: 'Bookmark',
    label: 'Bookmark entry',
    activeLabel: 'Remove bookmark',
    meaning: 'Bookmarks an entry as a highlight of its day without conflicting with star ratings.',
    where: 'Entry modal & Day Review',
    details: 'Bookmarked entries feed the day highlight sentence.',
  },
  entry_delete: {
    id: 'entry_delete',
    area: 'journaling',
    iconName: 'Trash2',
    label: 'Delete entry',
    meaning: 'Soft-deletes this entry and any nested children.',
    where: 'Entry screen',
    details: 'Returns any filed capture with no remaining links back to Inbox.',
  },
  entry_unlink: {
    id: 'entry_unlink',
    area: 'journaling',
    iconName: 'X',
    label: 'Unlink entry',
    meaning: 'Removes a related-entry cross-reference without deleting either entry.',
    where: 'Entry screen Related entries section',
    details: 'Updates search links immediately.',
  },
  jar_prev: {
    id: 'jar_prev',
    area: 'navigation',
    iconName: 'ChevronLeft',
    label: 'Previous jar',
    meaning: 'Switches to the previous jar.',
    where: 'Jar screen header',
    details: 'Available in both Icons and Form views.',
  },
  jar_next: {
    id: 'jar_next',
    area: 'navigation',
    iconName: 'ChevronRight',
    label: 'Next jar',
    meaning: 'Switches to the next jar.',
    where: 'Jar screen header',
    details: 'Available in both Icons and Form views.',
  },
  jar_toggle_view: {
    id: 'jar_toggle_view',
    area: 'journaling',
    iconName: 'LayoutGrid',
    label: 'Switch jar view',
    activeLabel: 'Switch to icons view',
    meaning: 'Toggles between Icons view and Form view for the current visit.',
    where: 'Jar screen header',
    details: 'Defaults to the jar setting configured in Studio.',
  },
  time_clear: {
    id: 'time_clear',
    area: 'journaling',
    iconName: 'X',
    label: 'Clear time field',
    meaning: 'Clears the time value or one field of a time entry.',
    where: 'Time widget',
    details: 'Leaving a field empty never invents a zero.',
  },
  link_open: {
    id: 'link_open',
    area: 'journaling',
    iconName: 'ExternalLink',
    label: 'Open link',
    meaning: 'Opens the entered URL in the browser.',
    where: 'Link qubit widget',
    details: 'Links are never fetched or previewed automatically.',
  },
  entry_nest: {
    id: 'entry_nest',
    area: 'journaling',
    iconName: 'GitBranch',
    label: 'Add sub-entry',
    meaning: 'Creates a nested child entry inside the current entry (up to 3 levels).',
    where: 'Trinket entry footer',
    details: 'Sub-entries save together when the parent entry is saved.',
  },
  entry_link: {
    id: 'entry_link',
    area: 'journaling',
    iconName: 'Link2',
    label: 'Link entry',
    meaning: 'Links the current entry to another existing entry without nesting.',
    where: 'Trinket entry footer',
    details: 'Cross-links support search and organization without altering analytics.',
  },
  media_camera: {
    id: 'media_camera',
    area: 'journaling',
    iconName: 'Camera',
    label: 'Capture media',
    meaning: 'Captures a photo or short clip live for a media qubit.',
    where: 'Media qubit sheet',
    details: 'Respects photo-only or video-only qubit restrictions.',
  },
  media_gallery: {
    id: 'media_gallery',
    area: 'journaling',
    iconName: 'Image',
    label: 'Pick from gallery',
    meaning: 'Scrolls saved or device gallery media to attach to this entry.',
    where: 'Media qubit sheet',
    details: 'Respects photo-only or video-only qubit restrictions.',
  },
  capture_type: {
    id: 'capture_type',
    area: 'journaling',
    iconName: 'Type',
    label: 'Quick capture text',
    meaning: 'Opens quick text note capture from the companion radial menu.',
    where: 'Companion quick capture menu',
    details: 'Part of the radial capture controls around the companion button.',
  },
  capture_voice: {
    id: 'capture_voice',
    area: 'journaling',
    iconName: 'Mic',
    label: 'Quick capture voice',
    meaning: 'Opens quick voice capture from the companion radial menu.',
    where: 'Companion quick capture menu',
    details: 'Uses on-device speech when enabled in Settings.',
  },
  capture_media: {
    id: 'capture_media',
    area: 'journaling',
    iconName: 'Camera',
    label: 'Quick capture media',
    meaning: 'Opens quick camera capture from the companion radial menu.',
    where: 'Companion quick capture menu',
    details: 'Supports photo snap and 30s video hold.',
  },
  studio_gallery: {
    id: 'studio_gallery',
    area: 'navigation',
    iconName: 'LayoutGrid',
    label: 'Studio gallery',
    meaning: 'Opens preset jars and trinkets you can import into your Studio.',
    where: 'Studio header',
    details: 'Includes optional templates like Question of the Day.',
  },
  studio_save: {
    id: 'studio_save',
    area: 'navigation',
    iconName: 'Check',
    label: 'Save studio changes',
    meaning: 'Reviews pending Studio edits and saves them to your device.',
    where: 'Studio Edit Mode header',
    details: 'Disabled until you have at least one staged draft change.',
  },
} as const satisfies Record<string, IconRegistryEntry>

export type IconRegistryId = keyof typeof ICON_REGISTRY

export function getIconMeta(id: IconRegistryId): IconRegistryEntry {
  return ICON_REGISTRY[id]
}

export function getIconAriaLabel(
  id: IconRegistryId,
  options?: { active?: boolean; subject?: string }
): string {
  const entry: IconRegistryEntry = ICON_REGISTRY[id]
  const base = options?.active && entry.activeLabel ? entry.activeLabel : entry.label
  return options?.subject ? `${base} ${options.subject}` : base
}

export function getIconRegistryList(): IconRegistryEntry[] {
  return Object.values(ICON_REGISTRY)
}

export function listIconsByArea(area: IconGuideArea): IconRegistryEntry[] {
  return Object.values(ICON_REGISTRY).filter((entry) => entry.area === area)
}
