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

export const BODIES: { id: BodyId; label: string }[] = [
  { id: 'hverdag-mann', label: 'Hverdagsklær (mann)' },
  { id: 'hverdag-kvinne', label: 'Hverdagsklær (kvinne)' },
  { id: 'julegenser', label: 'Julegenser' },
  { id: 'forkle', label: 'Forkle' },
  { id: 'dress', label: 'Dress' },
  { id: 'kjole', label: 'Festkjole' },
  { id: 'badeshorts', label: 'Badeshorts' },
  { id: 'bikini', label: 'Bikini' },
  { id: 'bleie', label: 'Bleie' },
];

export const HEADWEAR: { id: HeadwearId; label: string }[] = [
  { id: 'hodetelefoner', label: 'Hodetelefoner' },
  { id: 'kokkelue', label: 'Kokkelue' },
  { id: 'svettebaand', label: 'Svettebånd' },
  { id: 'dresshatt', label: 'Hatt' },
  { id: 'svommebriller', label: 'Svømmebriller' },
  { id: 'smokk', label: 'Smokk' },
  { id: 'solbriller', label: 'Solbriller' },
];

export const ITEMS: { id: ItemId; label: string }[] = [
  { id: 'bibel', label: 'Bibel' },
  { id: 'stekespade', label: 'Stekespade' },
  { id: 'spillkonsoll', label: 'Spillkonsoll' },
  { id: 'volleyball', label: 'Volleyball' },
  { id: 'champagneglass', label: 'Champagneglass' },
];
