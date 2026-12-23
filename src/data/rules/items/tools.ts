import { SRD_52_SOURCE } from '../source';
import type { OfficialItemEntry } from '../types';

type ToolSeed = [string,string,string,string,string,string,string];
const artisan: ToolSeed[] = [
 ['alchemists-supplies','Приладдя алхіміка','Alchemist’s Supplies','Інтелект','8 фунтів','50 зм','Визначити речовину (СК 15) або розпалити вогонь (СК 15).'],
 ['brewers-supplies','Приладдя броваря','Brewer’s Supplies','Інтелект','9 фунтів','20 зм','Виявити отруєний напій (СК 15) або визначити алкоголь (СК 10).'],
 ['calligraphers-supplies','Приладдя каліграфа','Calligrapher’s Supplies','Спритність','5 фунтів','10 зм','Написати текст із захистом від підробки (СК 15).'],
 ['carpenters-tools','Інструменти теслі','Carpenter’s Tools','Сила','6 фунтів','8 зм','Запечатати або відчинити двері чи контейнер (СК 20).'],
 ['cartographers-tools','Інструменти картографа','Cartographer’s Tools','Мудрість','6 фунтів','15 зм','Накреслити карту невеликої місцевості (СК 15).'],
 ['cobblers-tools','Інструменти шевця','Cobbler’s Tools','Спритність','5 фунтів','5 зм','Модифікувати взуття для Переваги на наступну перевірку Акробатики (СК 10).'],
 ['cooks-utensils','Кухарське приладдя','Cook’s Utensils','Мудрість','8 фунтів','1 зм','Поліпшити смак їжі (СК 10) або виявити зіпсовану чи отруєну їжу (СК 15).'],
 ['glassblowers-tools','Інструменти склодува','Glassblower’s Tools','Інтелект','5 фунтів','30 зм','Визначити, що містив скляний предмет протягом останніх 24 годин (СК 15).'],
 ['jewelers-tools','Інструменти ювеліра','Jeweler’s Tools','Інтелект','2 фунти','25 зм','Визначити вартість коштовного каменю (СК 15).'],
 ['leatherworkers-tools','Інструменти шкіряника','Leatherworker’s Tools','Спритність','5 фунтів','5 зм','Додати візерунок на шкіряний предмет (СК 10).'],
 ['masons-tools','Інструменти муляра','Mason’s Tools','Сила','8 фунтів','10 зм','Висікти символ або отвір у камені (СК 10).'],
 ['painters-supplies','Приладдя художника','Painter’s Supplies','Мудрість','5 фунтів','10 зм','Намалювати впізнаване зображення побаченого (СК 10).'],
 ['potters-tools','Інструменти гончаря','Potter’s Tools','Інтелект','3 фунти','10 зм','Визначити, що містив керамічний предмет протягом останніх 24 годин (СК 15).'],
 ['smiths-tools','Інструменти коваля','Smith’s Tools','Сила','8 фунтів','20 зм','Відчинити двері або контейнер силою (СК 20).'],
 ['tinkers-tools','Інструменти бляхаря','Tinker’s Tools','Спритність','10 фунтів','50 зм','Зібрати Крихітний предмет із брухту, що розпадеться через 1 хвилину (СК 20).'],
 ['weavers-tools','Інструменти ткача','Weaver’s Tools','Спритність','5 фунтів','1 зм','Залатати розрив в одязі або вишити Крихітний візерунок (СК 10).'],
 ['woodcarvers-tools','Інструменти різьбяра','Woodcarver’s Tools','Спритність','5 фунтів','1 зм','Вирізати візерунок у дереві (СК 10).'],
];
const other: ToolSeed[] = [
 ['disguise-kit','Набір для гриму','Disguise Kit','Харизма','3 фунти','25 зм','Нанести грим (СК 10).'],
 ['forgery-kit','Набір фальсифікатора','Forgery Kit','Спритність','5 фунтів','15 зм','Імітувати до десяти слів почерку (СК 15) або скопіювати воскову печатку (СК 20).'],
 ['gaming-set','Ігровий набір','Gaming Set','Мудрість','—','залежить від варіанта','Виявити шахрайство (СК 10) або виграти гру (СК 20).'],
 ['herbalism-kit','Набір травника','Herbalism Kit','Інтелект','3 фунти','5 зм','Розпізнати рослину (СК 10).'],
 ['musical-instrument','Музичний інструмент','Musical Instrument','Харизма','залежить від варіанта','залежить від варіанта','Зіграти відому мелодію (СК 10) або імпровізувати пісню (СК 15).'],
 ['navigators-tools','Інструменти навігатора','Navigator’s Tools','Мудрість','2 фунти','25 зм','Прокласти курс (СК 10) або визначити положення за зорями (СК 15).'],
 ['poisoners-kit','Набір отруйника','Poisoner’s Kit','Інтелект','2 фунти','50 зм','Виявити отруєний предмет (СК 10).'],
 ['thieves-tools','Злодійські інструменти','Thieves’ Tools','Спритність','1 фунт','25 зм','Відкрити замок (СК 15) або знешкодити пастку (СК 15).'],
];

const make = (seed: ToolSeed, toolType: string): OfficialItemEntry => {
 const [slug,nameUk,nameOriginal,ability,weight,cost,rule] = seed;
 return { entity:'item',slug,nameUk,nameOriginal,status:'official',source:SRD_52_SOURCE,itemType:'інструмент',category:'Інструменти',subcategory:toolType,
  rarity:'звичайний',magical:false,attunement:false,weight,cost,toolType,properties:[{id:`${slug}-use`,nameUk:'Використання',sourceText:rule,scanLine:{Характеристика:ability}}],
  ...(slug === 'gaming-set' ? { toolVariants: ['dice', 'dragonchess', 'playing-cards', 'three-dragon-ante'] } : {}),
 };
};

export const tools: OfficialItemEntry[] = [...artisan.map((seed)=>make(seed,'ремісничі')), ...other.map((seed)=>make(seed,'спеціальні'))];
