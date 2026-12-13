// The page of the author's study apps: what each is, and a link to it. The addresses are fixed
// here and checked by packages/core/test/hub.test.ts against the ones Az Kavanu links to.

import { TOURS } from './tours.js';

const APPS = [
  { id: 'shasRadar', url: 'https://shas-radar.vercel.app', color: '#2b3a55', icon: 'icons/shas-radar.png' },
  { id: 'otVaOt', url: 'https://ot-va-ot.vercel.app', color: '#1f6f5c', icon: 'icons/ot-va-ot.png' },
  { id: 'helechVaRuach', url: 'https://helech-va-ruach.vercel.app', color: '#9a4a1f', icon: 'icons/helech-va-ruach.png' },
  { id: 'azKavanu', url: 'https://kavanu-yahad.vercel.app', color: '#27408b', icon: 'icons/az-kavanu.png' },
  { id: 'kachMispar', url: 'https://kach-mispar.vercel.app/', color: '#0b2a4a', icon: 'icons/kach-mispar.png' },
];

const STRINGS = {
  he: {
    tourOpen: 'מה יש בפנים',
    tourClose: 'סגירה',
    tourPrev: 'הקודם',
    tourNext: 'הבא',
    tourStep: (n, total) => `${n} מתוך ${total}`,
    title: 'אפליקציות ללימוד ועיון',
    lead: 'כמה אפליקציות קטנות ללימוד ועיון בספרים ובנתונים, שנבנו כדי לעבוד יחד. כל אחת עומדת בפני עצמה, ואפשר לעבור מאחת לשנייה בלחיצה.',
    appsTitle: 'האפליקציות',
    howTitle: 'איך זה עובד',
    installTitle: 'התקנה בטלפון',
    installBody: 'כל האפליקציות נפתחות בדפדפן, ואפשר להתקין אותן על מסך הבית: ב-Chrome באנדרואיד דרך כפתור ״התקנה״ שבהגדרות של האפליקציה, ובאייפון דרך כפתור השיתוף ובחירה ב״הוסף למסך הבית״.',
    builtBy: 'נבנה על ידי joka-7',
    site: 'אתר',
    email: 'אימייל',
    open: 'פתח',
    points: [
      'כל אפליקציה שומרת את הנתונים שלך במכשיר שלך. אין חשבון ואין מנוי.',
      'בכל אפליקציה, בהגדרות, יש רשימה של האחרות, כך שאפשר לעבור מאחת לשנייה.',
      'אז קבענו מקשר לימים של הלוחות היומיים אל האפליקציה שמתאימה להם, ומחזיר אליו כשסיימת ללמוד.',
      'הטקסטים לקוחים מספריא, והרישיון של כל ספר מצוין לצידו.',
    ],
    apps: {
      shasRadar: ['ש״ס רדאר', 'חיפוש ולימוד בכל הש״ס והמשנה: מילים וביטויים עם הקשר מתכוונן, קריאת הדף עם רש״י ותוספות, ולוח הדף היומי.'],
      otVaOt: ['אות ואות', 'חיפוש ולימוד בתנ״ך: פסוקים לפי שם או ביטוי, פרשת השבוע עם תרגום ופרשנים.'],
      helechVaRuach: ['הלך ורוח', 'חיפוש ולימוד בספרי הלכה, מוסר, חסידות ומחשבת ישראל: מאות ספרים שאפשר לדפדף בהם לפי תקופה או מחבר, פרשנויות מתחת לכל סעיף, ולוחות הלימוד היומי (רמב״ם, קיצור שולחן ערוך, משנה ברורה ועוד).'],
      azKavanu: ['אז קבענו', 'מעקב ותזמון לימוד: קובעים מה ללמוד ומתי, מסמנים מה למדת, מקבלים תזכורות וחולקים התקדמות עם חברותא.'],
      kachMispar: ['קח מספר', 'מספרים על ישראל לפי יישוב: בחירות, מפקד 2022, אוכלוסייה, שמות וכלכלה במקום אחד. בוחרים נושא או מתחילים משאלה.'],
    },
  },
  en: {
    tourOpen: 'What’s inside',
    tourClose: 'Close',
    tourPrev: 'Previous',
    tourNext: 'Next',
    tourStep: (n, total) => `${n} of ${total}`,
    title: 'Study and reference apps',
    lead: 'A few small apps for studying and consulting books and data, built to work together. Each stands on its own, and you can move from one to another with a tap.',
    appsTitle: 'The apps',
    howTitle: 'How it works',
    installTitle: 'Installing on a phone',
    installBody: 'Every app opens in the browser and can be installed on the home screen: in Chrome on Android with the Install button in the app’s settings, on iPhone with the Share button and Add to Home Screen.',
    builtBy: 'Built by joka-7',
    site: 'Website',
    email: 'Email',
    open: 'Open',
    points: [
      'Each app keeps your data on your own device. There is no account and no subscription.',
      'In each app’s settings there is a list of the others, so you can move between them.',
      'Az Kavanu links the days of the daily cycles to the app that fits them, and brings you back when you have finished learning.',
      'The texts come from Sefaria, and each book’s license is shown beside it.',
    ],
    apps: {
      shasRadar: ['Shas Radar', 'Search and study the whole Talmud and the Mishnah: words and phrases with adjustable context, the page with Rashi and Tosafot, and the Daf Yomi calendar.'],
      otVaOt: ['Ot va-Ot', 'Search and study Tanakh: verses by name or phrase, the weekly portion with Targum and commentaries.'],
      helechVaRuach: ['Helech va-Ruach', 'Search and study books of halacha, mussar, Hasidut and Jewish thought: hundreds of books to browse by period or author, commentaries under each seif, and the daily study cycles (Rambam, Kitzur Shulchan Arukh, Mishnah Berurah and more).'],
      azKavanu: ['Az Kavanu', 'Study tracking and scheduling: decide what to learn and when, mark what you learned, get reminders and share progress with a study partner.'],
      kachMispar: ['KachMispar', 'Numbers about Israel, by locality: elections, the 2022 census, population, names and economy in one place. Pick a topic or start from a question.'],
    },
  },
  fr: {
    tourOpen: 'Voir l’intérieur',
    tourClose: 'Fermer',
    tourPrev: 'Précédent',
    tourNext: 'Suivant',
    tourStep: (n, total) => `${n} sur ${total}`,
    title: 'Applications d’étude et de consultation',
    lead: 'Quelques petites applications pour étudier et consulter des livres et des données, conçues pour fonctionner ensemble. Chacune est autonome, et on passe de l’une à l’autre d’un geste.',
    appsTitle: 'Les applications',
    howTitle: 'Comment ça marche',
    installTitle: 'Installer sur un téléphone',
    installBody: 'Chaque application s’ouvre dans le navigateur et peut être installée sur l’écran d’accueil : dans Chrome sur Android avec le bouton Installer des réglages de l’application, sur iPhone avec le bouton Partager puis Sur l’écran d’accueil.',
    builtBy: 'Créé par joka-7',
    site: 'Site',
    email: 'E-mail',
    open: 'Ouvrir',
    points: [
      'Chaque application garde vos données sur votre appareil. Pas de compte, pas d’abonnement.',
      'Dans les réglages de chaque application, une liste des autres permet de passer de l’une à l’autre.',
      'Az Kavanu relie les jours des cycles quotidiens à l’application qui leur convient, et vous ramène quand vous avez fini d’étudier.',
      'Les textes viennent de Sefaria, et la licence de chaque livre est indiquée à côté.',
    ],
    apps: {
      shasRadar: ['Shas Radar', 'Recherche et étude dans tout le Talmud et la Michna : mots et expressions avec contexte réglable, la page avec Rachi et Tossafot, et le calendrier du Daf Yomi.'],
      otVaOt: ['Ot va-Ot', 'Recherche et étude dans le Tanakh : versets par nom ou expression, la paracha de la semaine avec targoum et commentaires.'],
      helechVaRuach: ['Helech va-Ruach', 'Recherche et étude dans des livres de halakha, de moussar, de hassidout et de pensée juive : des centaines de livres à parcourir par époque ou par auteur, des commentaires sous chaque paragraphe, et les cycles d’étude quotidiens.'],
      azKavanu: ['Az Kavanu', 'Suivi et planification de l’étude : décidez quoi étudier et quand, cochez ce que vous avez étudié, recevez des rappels et partagez votre progression avec un partenaire d’étude.'],
      kachMispar: ['KachMispar', 'Des chiffres sur Israël, par localité : élections, recensement 2022, population, prénoms et économie au même endroit. Choisissez un sujet ou partez d’une question.'],
    },
  },
};

const LOCALES = Object.keys(STRINGS);
const STORAGE_KEY = 'hub:locale';

function startLocale() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored && LOCALES.includes(stored)) return stored;
  } catch {
    /* no stored choice */
  }
  const asked = (navigator.language || 'he').slice(0, 2);
  return LOCALES.includes(asked) ? asked : 'he';
}

// The app's logo, or its first letter on the app's color where there is no logo file.
function logo(app, name) {
  if (app.icon) {
    const image = document.createElement('img');
    image.className = 'logo';
    image.src = app.icon;
    image.alt = '';
    image.width = 40;
    image.height = 40;
    return image;
  }
  const mark = document.createElement('span');
  mark.className = 'logo logo-letter';
  mark.textContent = [...name][0] ?? '';
  mark.setAttribute('aria-hidden', 'true');
  return mark;
}

// The screens of one app, one at a time, in a dialog.
const tour = document.getElementById('tour');
let shown = { app: null, index: 0 };

function showSlide(locale) {
  const text = STRINGS[locale];
  const { folder, slides } = TOURS[shown.app.id];
  const image = document.getElementById('tour-image');
  const slide = slides[shown.index];
  const icon = document.getElementById('tour-icon');
  // A screen that cannot be shown (the groups need a Google sign-in) has an icon in place of a screenshot.
  image.hidden = Boolean(slide.icon);
  icon.toggleAttribute('hidden', !slide.icon);
  if (slide.icon) document.getElementById('tour-icon-path').setAttribute('d', slide.icon);
  else {
    // A screenshot in the page's language where there is one; otherwise the one taken in Hebrew.
    const plain = `tour/${folder}/${shown.index + 1}.webp`;
    image.onerror = () => {
      image.onerror = null;
      image.src = plain;
    };
    image.src = `tour/${folder}/${locale}/${shown.index + 1}.webp`;
  }
  document.getElementById('tour-caption').textContent = slide[locale];
  document.getElementById('tour-step').textContent = text.tourStep(shown.index + 1, slides.length);
  document.getElementById('tour-prev').disabled = shown.index === 0;
  document.getElementById('tour-next').disabled = shown.index === slides.length - 1;
}

function labelTour(locale) {
  const text = STRINGS[locale];
  document.getElementById('tour-close').textContent = text.tourClose;
  document.getElementById('tour-prev').textContent = text.tourPrev;
  document.getElementById('tour-next').textContent = text.tourNext;
  if (shown.app) {
    document.getElementById('tour-title').textContent = text.apps[shown.app.id][0];
    showSlide(locale);
  }
}

function tourButton(app, name, text) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'tour-open';
  button.textContent = `${text.tourOpen}: ${name}`;
  button.addEventListener('click', () => {
    shown = { app, index: 0 };
    labelTour(current);
    tour.showModal();
  });
  return button;
}

function step(delta) {
  const last = TOURS[shown.app.id].slides.length - 1;
  shown.index = Math.min(last, Math.max(0, shown.index + delta));
  showSlide(current);
}

document.getElementById('tour-prev').addEventListener('click', () => step(-1));
document.getElementById('tour-next').addEventListener('click', () => step(1));
document.getElementById('tour-close').addEventListener('click', () => tour.close());
tour.addEventListener('close', () => {
  shown = { app: null, index: 0 };
});
// A click on the dimmed area outside the dialog closes it.
tour.addEventListener('click', (event) => {
  if (event.target === tour) tour.close();
});
tour.addEventListener('keydown', (event) => {
  const forward = document.documentElement.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
  const back = document.documentElement.dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
  if (event.key === forward) step(1);
  else if (event.key === back) step(-1);
});

function render(locale) {
  const text = STRINGS[locale];
  document.documentElement.lang = locale;
  document.documentElement.dir = locale === 'he' ? 'rtl' : 'ltr';
  document.title = `${text.title} — joka-7`;
  for (const node of document.querySelectorAll('[data-i18n]')) {
    node.textContent = text[node.dataset.i18n];
  }
  for (const button of document.querySelectorAll('#lang button')) {
    button.setAttribute('aria-pressed', String(button.dataset.lang === locale));
  }
  const cards = document.getElementById('cards');
  cards.replaceChildren(
    ...APPS.map((app) => {
      const [name, description] = text.apps[app.id];
      const item = document.createElement('li');
      item.className = 'card';
      item.style.setProperty('--app', app.color);
      const title = document.createElement('h3');
      title.textContent = name;
      title.prepend(logo(app, name));
      const about = document.createElement('p');
      about.textContent = description;
      const link = document.createElement('a');
      link.className = 'open';
      link.href = app.url;
      link.rel = 'noopener noreferrer';
      link.textContent = `${text.open} ${name}`;
      item.append(title, about);
      if (TOURS[app.id]) item.append(tourButton(app, name, text));
      item.append(link);
      return item;
    }),
  );
  labelTour(locale);
  document.getElementById('points').replaceChildren(
    ...text.points.map((point) => {
      const item = document.createElement('li');
      item.textContent = point;
      return item;
    }),
  );
}

let current = startLocale();
render(current);
document.getElementById('lang').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button || button.dataset.lang === current) return;
  current = button.dataset.lang;
  try {
    localStorage.setItem(STORAGE_KEY, current);
  } catch {
    /* the choice holds until the page is reloaded */
  }
  render(current);
});
