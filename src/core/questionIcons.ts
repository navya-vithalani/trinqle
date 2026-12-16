import type React from 'react'
import {
  Activity,
  AlarmClock,
  Apple,
  Bath,
  Bed,
  BedDouble,
  BookOpen,
  Brain,
  Briefcase,
  CalendarCheck,
  CalendarDays,
  Camera,
  Check,
  Circle,
  Clock,
  CloudRain,
  Code,
  Coffee,
  Compass,
  Droplets,
  Dumbbell,
  Feather,
  Flame,
  Flower2,
  Footprints,
  Gamepad2,
  GraduationCap,
  Headphones,
  Heart,
  HeartPulse,
  Home,
  Leaf,
  ListChecks,
  MapPin,
  MessageCircle,
  Monitor,
  Moon,
  Music,
  Palette,
  PenLine,
  Pill,
  Shield,
  Smartphone,
  Smile,
  Sparkles,
  Sprout,
  Star,
  Sun,
  SunMoon,
  Target,
  Users,
  Utensils,
  Zap,
} from 'lucide-react'

export interface QuestionIconOption {
  id: string
  label: string
  Component: React.ComponentType<{ size?: number; className?: string }>
}

export const QUESTION_ICON_OPTIONS: readonly QuestionIconOption[] = [
  { id: 'Sparkles', label: 'Sparkles', Component: Sparkles },
  { id: 'Heart', label: 'Heart', Component: Heart },
  { id: 'Moon', label: 'Moon', Component: Moon },
  { id: 'Sun', label: 'Sun', Component: Sun },
  { id: 'SunMoon', label: 'Day & Night', Component: SunMoon },
  { id: 'Bed', label: 'Sleep', Component: Bed },
  { id: 'BedDouble', label: 'Rest', Component: BedDouble },
  { id: 'AlarmClock', label: 'Alarm', Component: AlarmClock },
  { id: 'Clock', label: 'Time', Component: Clock },
  { id: 'Activity', label: 'Activity', Component: Activity },
  { id: 'Dumbbell', label: 'Workout', Component: Dumbbell },
  { id: 'Footprints', label: 'Steps', Component: Footprints },
  { id: 'Brain', label: 'Mind', Component: Brain },
  { id: 'Smile', label: 'Mood', Component: Smile },
  { id: 'Flame', label: 'Energy', Component: Flame },
  { id: 'Zap', label: 'Focus', Component: Zap },
  { id: 'Target', label: 'Target', Component: Target },
  { id: 'Feather', label: 'Calm', Component: Feather },
  { id: 'Utensils', label: 'Meals', Component: Utensils },
  { id: 'Apple', label: 'Nutrition', Component: Apple },
  { id: 'Coffee', label: 'Drink', Component: Coffee },
  { id: 'Droplets', label: 'Water', Component: Droplets },
  { id: 'Bath', label: 'Bath', Component: Bath },
  { id: 'Pill', label: 'Health', Component: Pill },
  { id: 'HeartPulse', label: 'Vitals', Component: HeartPulse },
  { id: 'BookOpen', label: 'Reading', Component: BookOpen },
  { id: 'GraduationCap', label: 'Study', Component: GraduationCap },
  { id: 'Briefcase', label: 'Work', Component: Briefcase },
  { id: 'Code', label: 'Coding', Component: Code },
  { id: 'PenLine', label: 'Writing', Component: PenLine },
  { id: 'MessageCircle', label: 'Conversation', Component: MessageCircle },
  { id: 'Home', label: 'Home', Component: Home },
  { id: 'MapPin', label: 'Places', Component: MapPin },
  { id: 'Users', label: 'Social', Component: Users },
  { id: 'Music', label: 'Music', Component: Music },
  { id: 'Headphones', label: 'Audio', Component: Headphones },
  { id: 'Palette', label: 'Art', Component: Palette },
  { id: 'Camera', label: 'Photo', Component: Camera },
  { id: 'Gamepad2', label: 'Play', Component: Gamepad2 },
  { id: 'Smartphone', label: 'Phone', Component: Smartphone },
  { id: 'Monitor', label: 'Screen', Component: Monitor },
  { id: 'Leaf', label: 'Nature', Component: Leaf },
  { id: 'Flower2', label: 'Craft', Component: Flower2 },
  { id: 'Sprout', label: 'Growth', Component: Sprout },
  { id: 'CloudRain', label: 'Weather', Component: CloudRain },
  { id: 'Compass', label: 'Explore', Component: Compass },
  { id: 'Star', label: 'Highlight', Component: Star },
  { id: 'Shield', label: 'Boundary', Component: Shield },
  { id: 'Check', label: 'Habit', Component: Check },
  { id: 'ListChecks', label: 'Checklist', Component: ListChecks },
  { id: 'CalendarDays', label: 'Calendar', Component: CalendarDays },
  { id: 'CalendarCheck', label: 'Weekly', Component: CalendarCheck },
  { id: 'Circle', label: 'Circle', Component: Circle },
] as const

const normalizeIconLookup = (key: string): string =>
  key.trim().toLowerCase().replace(/[-_\s]+/g, '')

const ICON_MAP = new Map<string, React.ComponentType<{ size?: number; className?: string }>>(
  QUESTION_ICON_OPTIONS.flatMap((opt) => [
    [opt.id, opt.Component],
    [opt.id.toLowerCase(), opt.Component],
    [normalizeIconLookup(opt.id), opt.Component],
  ])
)

export function getQuestionIconComponent(
  iconName?: string
): React.ComponentType<{ size?: number; className?: string }> | null {
  if (!iconName) return null
  return (
    ICON_MAP.get(iconName) ??
    ICON_MAP.get(iconName.toLowerCase()) ??
    ICON_MAP.get(normalizeIconLookup(iconName)) ??
    null
  )
}

export function resolveStudioIconComponent(
  iconName?: string
): React.ComponentType<{ size?: number; className?: string }> {
  return getQuestionIconComponent(iconName) ?? Circle
}
