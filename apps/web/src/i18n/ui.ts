/**
 * Interface strings. Content (titles, descriptions, labels of categories)
 * is translated in the back panel; this file only holds the fixed UI copy.
 */
import {LANGS, type Lang} from '@portfolio/content/client';

const en = {
  langName: 'English',
  skip: 'Skip to content',
  /** Read after a link that leaves the site and opens in a new tab. */
  newTab: 'opens in a new tab',
  nav: {home: 'Home', photos: 'Photos', galleries: 'Galleries', prints: 'Prints', about: 'About', label: 'Main', menu: 'Menu'},
  language: 'Language',
  switchTo: 'Polski',
  switchToLabel: 'Przełącz na polski',
  dataSaver: {
    label: 'Data saver',
    on: 'Data saver is on: smaller images are loaded',
    off: 'Data saver is off: full-quality images are loaded',
    hint: 'Loads smaller images. Good for mobile data plans.',
  },
  home: {viewPhotos: 'View photos', viewGalleries: 'Browse galleries', heroAlt: 'Featured photograph'},
  photos: {
    title: 'Photos',
    intro: 'Browse the archive by subject, place, colour and year. Filters can be combined freely.',
    favorites: 'Favourites',
    all: 'All photos',
    show: 'Show',
    filters: 'Filters',
    type: 'Type',
    country: 'Country',
    color: 'Colour',
    year: 'Year',
    tags: 'Tags',
    any: 'Any',
    colorOnly: 'Colour',
    bw: 'Black & white',
    sort: 'Sort',
    sorts: {newest: 'Newest first', oldest: 'Oldest first', 'year-desc': 'Year, newest', 'year-asc': 'Year, oldest', title: 'Title A–Z'},
    clear: 'Clear filters',
    remove: 'Remove filter',
    results: (n: number) => (n === 1 ? '1 photo' : `${n} photos`),
    none: 'No photos match these filters.',
    noneHint: 'Try removing a filter or two.',
    pagination: 'Pages',
    open: 'Open photo',
    details: 'Photo details',
    active: 'Active filters',
    skipFilters: 'Skip filters, go to photos',
    selected: (n: number) => `${n} selected`,
    clearOne: 'Clear',
    prevPage: 'Previous page',
    nextPage: 'Next page',
    page: (n: number) => `Page ${n}`,
    noscript: 'Filtering needs JavaScript. Without it you can still browse the galleries.',
  },
  photo: {
    back: 'All photos',
    location: 'Location',
    year: 'Year',
    type: 'Type',
    tags: 'Tags',
    camera: 'Camera',
    lens: 'Lens',
    settings: 'Settings',
    credit: 'Photo',
    license: 'Licence',
    source: 'Source',
    prev: 'Previous photo',
    next: 'Next photo',
    inGalleries: 'In galleries',
    print: 'Available as a print',
    favourite: 'A favourite',
    viewer: 'Photo viewer',
    close: 'Close',
    fullscreen: 'Full screen',
    exitFullscreen: 'Exit full screen',
    position: (i: number, n: number) => `Photo ${i} of ${n}`,
  },
  galleries: {
    title: 'Galleries',
    intro: 'Curated sets by place and theme.',
    count: (n: number) => (n === 1 ? '1 photo' : `${n} photos`),
    back: 'All galleries',
    explore: 'Open in Photos with filters',
  },
  prints: {
    title: 'Prints',
    intro: 'Fine-art prints are in preparation.',
    body: 'A small selection of photographs will be available as signed prints soon. In the meantime, please contact me directly to order a print.',
    available: 'These photographs are available as prints.',
    ask: 'Sizes, paper and prices on request.',
  },
  about: {
    title: 'About',
    bio: 'Bio',
    contact: 'Contact',
    email: 'Email',
    copyright: 'Copyright',
    /** The site's terms of use; `name` is the photographer. */
    rights: (name: string) => [
      `All photographs on this site are © ${name}. All rights reserved.`,
      'They may not be used, copied, published or altered in any form, commercially or non-commercially, without written permission, and may not be used to train or develop artificial-intelligence systems.',
    ],
    licensing: 'To license a photograph or order a print, please get in touch.',
  },
  notFound: {title: 'Page not found', body: 'The page you are looking for does not exist or has moved.', home: 'Back to home'},
  footer: {rights: 'All rights reserved.', ownWork: 'All photographs are my own.'},
};

type Dict = typeof en;

const pl: Dict = {
  langName: 'Polski',
  skip: 'Przejdź do treści',
  newTab: 'otwiera się w nowej karcie',
  nav: {home: 'Start', photos: 'Zdjęcia', galleries: 'Galerie', prints: 'Wydruki', about: 'O mnie', label: 'Główna', menu: 'Menu'},
  language: 'Język',
  switchTo: 'English',
  switchToLabel: 'Switch to English',
  dataSaver: {
    label: 'Oszczędzanie danych',
    on: 'Oszczędzanie danych włączone: ładowane są mniejsze obrazy',
    off: 'Oszczędzanie danych wyłączone: ładowane są obrazy w pełnej jakości',
    hint: 'Ładuje mniejsze obrazy. Przydatne przy limitowanym internecie mobilnym.',
  },
  home: {viewPhotos: 'Zobacz zdjęcia', viewGalleries: 'Przeglądaj galerie', heroAlt: 'Wyróżnione zdjęcie'},
  photos: {
    title: 'Zdjęcia',
    intro: 'Przeglądaj archiwum według tematu, miejsca, koloru i roku. Filtry można dowolnie łączyć.',
    favorites: 'Ulubione',
    all: 'Wszystkie zdjęcia',
    show: 'Pokaż',
    filters: 'Filtry',
    type: 'Rodzaj',
    country: 'Kraj',
    color: 'Kolor',
    year: 'Rok',
    tags: 'Tagi',
    any: 'Dowolny',
    colorOnly: 'Kolorowe',
    bw: 'Czarno-białe',
    sort: 'Sortowanie',
    sorts: {newest: 'Od najnowszych', oldest: 'Od najstarszych', 'year-desc': 'Rok, od najnowszych', 'year-asc': 'Rok, od najstarszych', title: 'Tytuł A–Z'},
    clear: 'Wyczyść filtry',
    remove: 'Usuń filtr',
    results: (n: number) => {
      if (n === 1) return '1 zdjęcie';
      const d = n % 10;
      const h = n % 100;
      return d >= 2 && d <= 4 && !(h >= 12 && h <= 14) ? `${n} zdjęcia` : `${n} zdjęć`;
    },
    none: 'Żadne zdjęcie nie pasuje do tych filtrów.',
    noneHint: 'Spróbuj usunąć jeden lub dwa filtry.',
    pagination: 'Strony',
    open: 'Otwórz zdjęcie',
    details: 'Szczegóły zdjęcia',
    active: 'Aktywne filtry',
    skipFilters: 'Pomiń filtry, przejdź do zdjęć',
    selected: (n: number) => {
      const d = n % 10;
      const h = n % 100;
      if (n === 1) return '1 wybrany';
      return d >= 2 && d <= 4 && !(h >= 12 && h <= 14) ? `${n} wybrane` : `${n} wybranych`;
    },
    clearOne: 'Wyczyść',
    prevPage: 'Poprzednia strona',
    nextPage: 'Następna strona',
    page: (n: number) => `Strona ${n}`,
    noscript: 'Filtrowanie wymaga JavaScriptu. Bez niego nadal możesz przeglądać galerie.',
  },
  photo: {
    back: 'Wszystkie zdjęcia',
    location: 'Miejsce',
    year: 'Rok',
    type: 'Rodzaj',
    tags: 'Tagi',
    camera: 'Aparat',
    lens: 'Obiektyw',
    settings: 'Ustawienia',
    credit: 'Zdjęcie',
    license: 'Licencja',
    source: 'Źródło',
    prev: 'Poprzednie zdjęcie',
    next: 'Następne zdjęcie',
    inGalleries: 'W galeriach',
    print: 'Dostępne jako wydruk',
    favourite: 'Ulubione',
    viewer: 'Przeglądarka zdjęć',
    close: 'Zamknij',
    fullscreen: 'Pełny ekran',
    exitFullscreen: 'Zamknij pełny ekran',
    position: (i: number, n: number) => `Zdjęcie ${i} z ${n}`,
  },
  galleries: {
    title: 'Galerie',
    intro: 'Wybrane zestawy według miejsc i tematów.',
    count: (n: number) => pl.photos.results(n),
    back: 'Wszystkie galerie',
    explore: 'Otwórz w Zdjęciach z filtrami',
  },
  prints: {
    title: 'Wydruki',
    intro: 'Wydruki kolekcjonerskie są w przygotowaniu.',
    body: 'Niewielki wybór zdjęć będzie wkrótce dostępny jako sygnowane odbitki. Tymczasem, aby zamówić odbitkę, proszę o bezpośredni kontakt.',
    available: 'Te zdjęcia są dostępne jako wydruki.',
    ask: 'Formaty, papier i ceny na zapytanie.',
  },
  about: {
    title: 'O mnie',
    bio: 'Bio',
    contact: 'Kontakt',
    email: 'E-mail',
    copyright: 'Prawa autorskie',
    rights: (name: string) => [
      `Wszystkie zdjęcia na tej stronie są chronione prawem autorskim: © ${name}. Wszelkie prawa zastrzeżone.`,
      'Nie mogą być wykorzystywane, kopiowane, publikowane ani modyfikowane w żadnej formie, komercyjnie ani niekomercyjnie, bez pisemnej zgody, ani używane do trenowania lub rozwijania systemów sztucznej inteligencji.',
    ],
    licensing: 'W sprawie licencji na zdjęcie lub zamówienia wydruku proszę o kontakt.',
  },
  notFound: {title: 'Nie znaleziono strony', body: 'Strona, której szukasz, nie istnieje lub została przeniesiona.', home: 'Wróć na stronę główną'},
  footer: {rights: 'Wszelkie prawa zastrzeżone.', ownWork: 'Wszystkie zdjęcia są mojego autorstwa.'},
};

const dicts: Record<Lang, Dict> = {en, pl};
export type UI = Dict;

export function ui(lang: Lang): Dict {
  return dicts[lang];
}

export function isLang(value: string | undefined): value is Lang {
  return LANGS.includes(value as Lang);
}

/** Builds a localised path: href('pl', '/photos/') → '/pl/photos/'. */
export function href(lang: Lang, path = '/'): string {
  return `/${lang}${path.startsWith('/') ? path : `/${path}`}`;
}

/** The same page in the other language. */
export function swapLang(pathname: string, to: Lang): string {
  return pathname.replace(/^\/(en|pl)(?=\/|$)/, `/${to}`);
}

export const OG_LOCALE: Record<Lang, string> = {en: 'en_GB', pl: 'pl_PL'};
export const langPaths = () => LANGS.map((lang) => ({params: {lang}}));
