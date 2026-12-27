export type BodyId =
  | 'forkle'
  | 'julegenser'
  | 'badeshorts'
  | 'bikini'
  | 'dress'
  | 'kjole'
  | 'hverdag-mann'
  | 'hverdag-kvinne'
  | 'bleie';

export type HeadwearId =
  | 'hodetelefoner'
  | 'kokkelue'
  | 'svettebaand'
  | 'dresshatt'
  | 'svommebriller'
  | 'smokk'
  | 'solbriller';

export type ItemId = 'bibel' | 'stekespade' | 'spillkonsoll' | 'volleyball' | 'champagneglass';

/** The part lists, in picker order. Their names are in the pages' dictionaries. */
export const BODIES: { id: BodyId }[] = [
  { id: 'hverdag-mann' },
  { id: 'hverdag-kvinne' },
  { id: 'julegenser' },
  { id: 'forkle' },
  { id: 'dress' },
  { id: 'kjole' },
  { id: 'badeshorts' },
  { id: 'bikini' },
  { id: 'bleie' },
];

export const HEADWEAR: { id: HeadwearId }[] = [
  { id: 'hodetelefoner' },
  { id: 'kokkelue' },
  { id: 'svettebaand' },
  { id: 'dresshatt' },
  { id: 'svommebriller' },
  { id: 'smokk' },
  { id: 'solbriller' },
];

export const ITEMS: { id: ItemId }[] = [
  { id: 'bibel' },
  { id: 'stekespade' },
  { id: 'spillkonsoll' },
  { id: 'volleyball' },
  { id: 'champagneglass' },
];
