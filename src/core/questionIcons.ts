import type React from 'react'
import {
  Activity,
  AlarmClock,
  Apple,
  Bed,
  BookOpen,
  Brain,
  Briefcase,
  Camera,
  Check,
  Clock,
  CloudRain,
  Coffee,
  Compass,
  Droplets,
  Dumbbell,
  Flame,
  Gamepad2,
  GraduationCap,
  Headphones,
  Heart,
  Home,
  Leaf,
  Moon,
  Music,
  Palette,
  Pill,
  Shield,
  Smile,
  Sparkles,
  Star,
  Sun,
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
  { id: 'Bed', label: 'Sleep', Component: Bed },
  { id: 'AlarmClock', label: 'Alarm', Component: AlarmClock },
  { id: 'Clock', label: 'Time', Component: Clock },
  { id: 'Activity', label: 'Activity', Component: Activity },
  { id: 'Dumbbell', label: 'Workout', Component: Dumbbell },
  { id: 'Brain', label: 'Mind', Component: Brain },
  { id: 'Smile', label: 'Mood', Component: Smile },
  { id: 'Flame', label: 'Energy', Component: Flame },
  { id: 'Zap', label: 'Focus', Component: Zap },
  { id: 'Utensils', label: 'Meals', Component: Utensils },
  { id: 'Apple', label: 'Nutrition', Component: Apple },
  { id: 'Coffee', label: 'Drink', Component: Coffee },
  { id: 'Droplets', label: 'Water', Component: Droplets },
  { id: 'Pill', label: 'Health', Component: Pill },
  { id: 'BookOpen', label: 'Reading', Component: BookOpen },
  { id: 'GraduationCap', label: 'Study', Component: GraduationCap },
  { id: 'Briefcase', label: 'Work', Component: Briefcase },
  { id: 'Home', label: 'Home', Component: Home },
  { id: 'Users', label: 'Social', Component: Users },
  { id: 'Music', label: 'Music', Component: Music },
  { id: 'Headphones', label: 'Audio', Component: Headphones },
  { id: 'Palette', label: 'Art', Component: Palette },
  { id: 'Camera', label: 'Photo', Component: Camera },
  { id: 'Gamepad2', label: 'Play', Component: Gamepad2 },
  { id: 'Leaf', label: 'Nature', Component: Leaf },
  { id: 'CloudRain', label: 'Weather', Component: CloudRain },
  { id: 'Compass', label: 'Explore', Component: Compass },
  { id: 'Star', label: 'Highlight', Component: Star },
  { id: 'Shield', label: 'Boundary', Component: Shield },
  { id: 'Check', label: 'Habit', Component: Check },
] as const

const ICON_MAP = new Map<string, React.ComponentType<{ size?: number; className?: string }>>(
  QUESTION_ICON_OPTIONS.flatMap((opt) => [
    [opt.id, opt.Component],
    [opt.id.toLowerCase(), opt.Component],
  ])
)

export function getQuestionIconComponent(
  iconName?: string
): React.ComponentType<{ size?: number; className?: string }> | null {
  if (!iconName) return null
  return ICON_MAP.get(iconName) ?? ICON_MAP.get(iconName.toLowerCase()) ?? null
}
