import catRaw from './white-cat/character.svg?raw'
import cookieRaw from './cookie-man/character.svg?raw'
import spiderRaw from './spider/character.svg?raw'
import dollRaw from './doll/character.svg?raw'
import mouseRaw from './mouse/character.svg?raw'
import unicornRaw from './unicorn/character.svg?raw'
import rabbitRaw from './rabbit/character.svg?raw'

const RAW_CHARACTER_SVGS: Record<string, string> = {
  'white-cat': catRaw,
  'cookie-man': cookieRaw,
  spider: spiderRaw,
  doll: dollRaw,
  mouse: mouseRaw,
  unicorn: unicornRaw,
  rabbit: rabbitRaw,
}

export function getRawCharacterSvg(characterId = 'white-cat'): string {
  return RAW_CHARACTER_SVGS[characterId] ?? catRaw
}
