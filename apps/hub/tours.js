// The screens shown for each app on the page of the apps: a screenshot and a line on what it shows.
// A screenshot is tour/<folder>/<n>.webp, taken from the app itself at phone width. KachMispar has
// none here: it is not built from this repository.

export const TOURS = {
  shasRadar: {
    folder: 'shas-radar',
    slides: [
      {
        he: 'חיפוש בגמרא ובמשנה: מילים ברצף או מופרדות. כל תוצאה מראה את מקומה ומה מסביבה, עם קישור לספריא.',
        en: 'Search the Talmud and the Mishnah for words together or apart. Each result shows where it is and what surrounds it, with a link to Sefaria.',
        fr: 'Cherchez dans le Talmud et la Mishna des mots ensemble ou séparés. Chaque résultat montre où il se trouve et son contexte, avec un lien vers Sefaria.',
      },
      {
        he: 'לימוד לפי דף: עם ניקוד או בלי, הדפוס המקורי, שמירה, הורדה וסימון כנלמד.',
        en: 'Study a page at a time: with or without vowels, the original print, saving, downloading and marking as learned.',
        fr: 'Étudiez page par page : avec ou sans voyelles, imprimé d’origine, enregistrement, téléchargement et marquage comme étudié.',
      },
      {
        he: 'לוח שנה: הדף היומי והמשנה היומית של כל יום, לפי תאריך עברי או לועזי, ופתיחה ישר בקורא.',
        en: 'A calendar of each day’s Daf Yomi and Mishnah Yomit, by Hebrew or civil date, opening straight in the reader.',
        fr: 'Un calendrier du Daf Yomi et de la Mishna du jour, en date hébraïque ou civile, qui s’ouvre directement dans le lecteur.',
      },
      {
        he: 'הגדרות: שפה, כמה דפים לשמור, התקנה על מסך הבית והאפליקציות האחרות.',
        en: 'Settings: language, how many pages to keep, installing on the home screen and the other apps.',
        fr: 'Réglages : langue, nombre de pages à conserver, installation sur l’écran d’accueil et autres applications.',
      },
    ],
  },
  otVaOt: {
    folder: 'ot-va-ot',
    slides: [
      {
        he: 'חיפוש בתנ״ך לפי שמות ואותיות: הקלידו שם או כמה, ומצאו את הפסוקים שבהם הם מופיעים יחד.',
        en: 'Search Tanakh by names and letters: type one or more, and find the verses where they appear together.',
        fr: 'Cherchez dans le Tanakh par noms et lettres : tapez-en un ou plusieurs et trouvez les versets où ils apparaissent ensemble.',
      },
      {
        he: 'לימוד לפי פרק, עם הפירושים לצד הטקסט, שמירה, הורדה וסימון כנלמד.',
        en: 'Study a chapter at a time, with the commentaries beside the text, saving, downloading and marking as learned.',
        fr: 'Étudiez chapitre par chapitre, avec les commentaires à côté du texte, enregistrement, téléchargement et marquage comme étudié.',
      },
      {
        he: 'פרשת השבוע: קריאה לכל יום, מקרא ותרגום, עם סימון מה שנקרא.',
        en: 'The weekly portion: the reading of each day, Scripture and translation, with what you read marked.',
        fr: 'La parasha de la semaine : la lecture de chaque jour, texte et traduction, avec ce que vous avez lu marqué.',
      },
      {
        he: 'הגדרות: שפה, כמה פרקים לשמור, התקנה והאפליקציות האחרות.',
        en: 'Settings: language, how many chapters to keep, installing and the other apps.',
        fr: 'Réglages : langue, nombre de chapitres à conserver, installation et autres applications.',
      },
    ],
  },
  helechVaRuach: {
    folder: 'helech-va-ruach',
    slides: [
      {
        he: 'חיפוש בספרי הלכה, מוסר, מחשבה וחסידות: מילים בקרבה זו לזו, עם ההקשר ומקור הספר.',
        en: 'Search books of halakha, mussar, thought and Hasidut: words near each other, with context and the book’s source.',
        fr: 'Cherchez dans des livres de halakha, de moussar, de pensée et de hassidout : des mots proches, avec le contexte et la source du livre.',
      },
      {
        he: 'לימוד לפי תחום, ספר ופרק, עם פרשנויות, שמירה, הערות, הורדה וסימון כנלמד.',
        en: 'Study by field, book and chapter, with commentaries, saving, notes, downloading and marking as learned.',
        fr: 'Étudiez par domaine, livre et chapitre, avec commentaires, enregistrement, notes, téléchargement et marquage comme étudié.',
      },
      {
        he: 'לימוד יומי: לוח חודשי לכל מחזור, כמו הרמב״ם היומי, החפץ חיים ושמירת הלשון.',
        en: 'Daily study: a monthly calendar for each cycle, such as the daily Rambam, the Chafetz Chaim and Shemirat HaLashon.',
        fr: 'Étude quotidienne : un calendrier mensuel pour chaque cycle, comme le Rambam quotidien, le Hafets Haïm et Shemirat HaLashon.',
      },
      {
        he: 'רשימת הספרים: הנפוצים בראש, לפי תקופה או לפי מחבר, וחיפוש ספר לפי שמו או שם המחבר.',
        en: 'The list of books: the popular ones first, by period or by author, and a box to find a book by its name or its author.',
        fr: 'La liste des livres : les plus courants d’abord, par époque ou par auteur, et une zone pour trouver un livre par son nom ou son auteur.',
      },
    ],
  },
  azKavanu: {
    folder: 'az-kavanu',
    slides: [
      {
        he: 'לוח: מה ללמוד היום ומה נקבע לכל יום, לפי תאריך עברי ולועזי, עם סימון מה שנלמד.',
        en: 'Calendar: what to study today and what is set for each day, by Hebrew and civil date, with what you learned marked.',
        fr: 'Calendrier : quoi étudier aujourd’hui et ce qui est prévu chaque jour, en dates hébraïque et civile, avec ce que vous avez étudié marqué.',
      },
      {
        he: 'מסלול חדש: בוחרים תחום ומסלול מוכן, כמו דף יומי, משנה או הלכה.',
        en: 'A new track: pick a field and a ready-made track, such as Daf Yomi, Mishnah or halakha.',
        fr: 'Un nouveau parcours : choisissez un domaine et un parcours tout fait, comme le Daf Yomi, la Mishna ou la halakha.',
      },
      {
        he: 'המסלולים שלך: כל מסלול עם היחידה שהגיעה אליה.',
        en: 'Your tracks: each with the unit it has reached.',
        fr: 'Vos parcours : chacun avec l’unité atteinte.',
      },
      {
        he: 'התקדמות: רצף הימים, מה נלמד ומה אפשר להשלים.',
        en: 'Progress: your streak, what you learned and what you can catch up on.',
        fr: 'Progression : votre série de jours, ce que vous avez étudié et ce que vous pouvez rattraper.',
      },
    ],
  },
};
