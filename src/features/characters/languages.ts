import type { ContentId } from './domain';

// SRD 5.2.1, Creating a Character: Standard and Rare Languages tables.
export const STANDARD_LANGUAGES: readonly { id: ContentId; nameUk: string }[] = [
  { id: 'option:language-common-sign', nameUk: 'Спільна жестова' },
  { id: 'option:language-draconic', nameUk: 'Драконяча' },
  { id: 'option:language-dwarvish', nameUk: 'Дворфійська' },
  { id: 'option:language-elvish', nameUk: 'Ельфійська' },
  { id: 'option:language-giant', nameUk: 'Велетенська' },
  { id: 'option:language-gnomish', nameUk: 'Гномська' },
  { id: 'option:language-goblin', nameUk: 'Гоблінська' },
  { id: 'option:language-halfling', nameUk: 'Напіврослицька' },
  { id: 'option:language-orc', nameUk: 'Орча' },
];

export const RARE_LANGUAGES: readonly { id: ContentId; nameUk: string }[] = [
  { id: 'option:language-abyssal', nameUk: 'Безодня' },
  { id: 'option:language-celestial', nameUk: 'Небесна' },
  { id: 'option:language-deep-speech', nameUk: 'Глибинна мова' },
  { id: 'option:language-druidic', nameUk: 'Друїдична' },
  { id: 'option:language-infernal', nameUk: 'Пекельна' },
  { id: 'option:language-primordial', nameUk: 'Первинна' },
  { id: 'option:language-sylvan', nameUk: 'Сильванська' },
  { id: 'option:language-undercommon', nameUk: 'Підспільна' },
];
