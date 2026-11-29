import catSvg from './white-cat/character.svg'
import cookieSvg from './cookie-man/character.svg'
import spiderSvg from './spider/character.svg'
import dollSvg from './doll/character.svg'
import mouseSvg from './mouse/character.svg'
import unicornSvg from './unicorn/character.svg'
import unicornSideSvg from './unicorn/side.svg'
import rabbitSvg from './rabbit/character.svg'
import rabbitSideSvg from './rabbit/side.svg'

export type CharacterPatternType =
  | 'paws'
  | 'sprinkles'
  | 'webs'
  | 'lace'
  | 'dots'
  | 'stars'
  | 'clouds'

export interface CharacterStageTheme {
  bgColor: string
  borderColor: string
  borderStyle: 'solid' | 'dashed' | 'dotted' | 'double'
  patternColor: string
  patternType: CharacterPatternType
}

export interface CharacterItem {
  id: string
  name: string
  svg: string
  sideSvg?: string
  hasMultiView?: boolean
  description: string
  limbs?: number
  featuredMonth?: number // 1..12
  stageTheme: CharacterStageTheme
}

export const CHARACTERS: CharacterItem[] = [
  {
    id: 'white-cat',
    name: 'White fluffy cat',
    svg: catSvg,
    description: 'Soft white cat that stretches and watches',
    limbs: 2,
    featuredMonth: 2,
    stageTheme: {
      bgColor: 'rgba(244, 114, 182, 0.08)',
      borderColor: 'rgba(236, 72, 153, 0.35)',
      borderStyle: 'solid',
      patternColor: 'rgba(236, 72, 153, 0.2)',
      patternType: 'paws',
    },
  },
  {
    id: 'cookie-man',
    name: 'Ginger cookie man',
    svg: cookieSvg,
    description: 'Sweet baked cookie man with stubby arms and legs',
    limbs: 4,
    featuredMonth: 12,
    stageTheme: {
      bgColor: 'rgba(245, 158, 11, 0.1)',
      borderColor: 'rgba(217, 119, 6, 0.42)',
      borderStyle: 'dashed',
      patternColor: 'rgba(217, 119, 6, 0.22)',
      patternType: 'sprinkles',
    },
  },
  {
    id: 'spider',
    name: 'Jumpy spider',
    svg: spiderSvg,
    description: 'An eight-legged curious jumping spider that loves watching you write',
    limbs: 8,
    featuredMonth: 10,
    stageTheme: {
      bgColor: 'rgba(139, 92, 246, 0.09)',
      borderColor: 'rgba(124, 58, 237, 0.38)',
      borderStyle: 'solid',
      patternColor: 'rgba(124, 58, 237, 0.18)',
      patternType: 'webs',
    },
  },
  {
    id: 'doll',
    name: 'Porcelain doll',
    svg: dollSvg,
    description: 'Victorian porcelain doll with delicate dress and articulated joints',
    limbs: 4,
    featuredMonth: 1,
    stageTheme: {
      bgColor: 'rgba(251, 113, 133, 0.09)',
      borderColor: 'rgba(225, 29, 72, 0.32)',
      borderStyle: 'double',
      patternColor: 'rgba(225, 29, 72, 0.18)',
      patternType: 'lace',
    },
  },
  {
    id: 'mouse',
    name: 'Tiny mouse',
    svg: mouseSvg,
    description: 'Chubby field mouse with large translucent ears and curious whiskers',
    limbs: 4,
    featuredMonth: 3,
    stageTheme: {
      bgColor: 'rgba(234, 179, 8, 0.09)',
      borderColor: 'rgba(202, 138, 4, 0.36)',
      borderStyle: 'dotted',
      patternColor: 'rgba(202, 138, 4, 0.22)',
      patternType: 'dots',
    },
  },
  {
    id: 'unicorn',
    name: 'Starlight unicorn',
    svg: unicornSvg,
    sideSvg: unicornSideSvg,
    hasMultiView: true,
    description: 'Celestial unicorn with glowing horn and multi-view galloping gait',
    limbs: 4,
    featuredMonth: 11,
    stageTheme: {
      bgColor: 'rgba(56, 189, 248, 0.1)',
      borderColor: 'rgba(14, 165, 233, 0.38)',
      borderStyle: 'solid',
      patternColor: 'rgba(14, 165, 233, 0.24)',
      patternType: 'stars',
    },
  },
  {
    id: 'rabbit',
    name: 'Fluffy rabbit',
    svg: rabbitSvg,
    sideSvg: rabbitSideSvg,
    hasMultiView: true,
    description: 'Soft bunny with twitching ears and multi-view hopping arc',
    limbs: 4,
    featuredMonth: 4,
    stageTheme: {
      bgColor: 'rgba(16, 185, 129, 0.09)',
      borderColor: 'rgba(5, 150, 105, 0.36)',
      borderStyle: 'solid',
      patternColor: 'rgba(5, 150, 105, 0.2)',
      patternType: 'clouds',
    },
  },
]

export function getAllCharacters(): CharacterItem[] {
  return CHARACTERS
}

export function getCharacter(id = 'white-cat'): CharacterItem {
  return CHARACTERS.find((c) => c.id === id) || CHARACTERS[0]
}

export function getCharacterOfTheMonth(): CharacterItem {
  const currentMonth = new Date().getMonth() + 1
  const match = CHARACTERS.find((c) => c.featuredMonth === currentMonth)
  return match || CHARACTERS[0]
}
