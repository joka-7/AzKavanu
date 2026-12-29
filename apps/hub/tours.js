// The screens shown for each app on the page of the apps: a screenshot and a line on what it shows.
// A screenshot is tour/<folder>/<language>/<n>.webp for each language in `languages`, or tour/<folder>/<n>.webp (in Hebrew)
// when the app has none per language; taken from the app itself at phone width.

export const TOURS = {
  shasRadar: {
    folder: 'shas-radar',
    languages: ['he', 'en', 'fr'],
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
      {
        he: 'בדיקה עם AI: מסמנים שתי תוצאות או יותר, והאפליקציה מבקשת ממודל שפה למצוא קשר ביניהן. אפשר גם להעתיק את השאלה ל-AI חיצוני (ChatGPT, Claude). מפתח אישי מגדירים בהגדרות, והוא נשמר רק במכשיר שלכם.',
        en: 'Check with AI: tick two results or more, and the app asks a language model to find the link between them. You can also copy the question to an outside AI (ChatGPT, Claude). A personal key is set in the settings and stays on your device only.',
        fr: 'Vérification avec l’IA : cochez au moins deux résultats et l’application demande à un modèle de langage de trouver le lien entre eux. Vous pouvez aussi copier la question vers une IA externe (ChatGPT, Claude). Une clé personnelle se règle dans les réglages et reste sur votre appareil.',
      },
    ],
  },
  otVaOt: {
    folder: 'ot-va-ot',
    languages: ['he', 'en', 'fr'],
    slides: [
      {
        he: 'חיפוש שמות ואותיות: הקלידו שם או כמה שמות, ומצאו את הפסוקים שבהם הם מופיעים יחד. האות הראשונה והאחרונה של כל שם מסומנות בצבע.',
        en: 'Search names and letters: type one name or several, and find the verses where they appear together. The first and last letter of each name are marked in colour.',
        fr: 'Cherchez des noms et des lettres : tapez un nom ou plusieurs et trouvez les versets où ils apparaissent ensemble. La première et la dernière lettre de chaque nom sont colorées.',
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
      {
        he: 'טקסט חופשי: מילה או כמה מילים, ברצף או בכל סדר, עם מקלדת ניקוד. לחיצה על מילה בפסוק מחפשת את הצורה המדויקת שלה.',
        en: 'Free text: a word or several, in order or in any order, with a vowel keyboard. A click on a word in a verse searches for its exact form.',
        fr: 'Texte libre : un mot ou plusieurs, dans l’ordre ou dans n’importe quel ordre, avec un clavier de voyelles. Un clic sur un mot d’un verset cherche sa forme exacte.',
      },
    ],
  },
  helechVaRuach: {
    folder: 'helech-va-ruach',
    languages: ['he', 'en', 'fr'],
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
      {
        he: 'בדיקה עם AI: מסמנים שתי תוצאות או יותר, והאפליקציה מבקשת ממודל שפה למצוא קשר ביניהן. אפשר גם להעתיק את השאלה ל-AI חיצוני (ChatGPT, Claude). מפתח אישי מגדירים בהגדרות, והוא נשמר רק במכשיר שלכם.',
        en: 'Check with AI: tick two results or more, and the app asks a language model to find the link between them. You can also copy the question to an outside AI (ChatGPT, Claude). A personal key is set in the settings and stays on your device only.',
        fr: 'Vérification avec l’IA : cochez au moins deux résultats et l’application demande à un modèle de langage de trouver le lien entre eux. Vous pouvez aussi copier la question vers une IA externe (ChatGPT, Claude). Une clé personnelle se règle dans les réglages et reste sur votre appareil.',
      },
    ],
  },
  azKavanu: {
    folder: 'az-kavanu',
    languages: ['he', 'en', 'fr'],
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
      {
        he: 'ביחד: לומדים עם חברותא. קבוצה היא קובץ ב-Google Drive של מי שפתח אותה, משותף עם החברים. אפשר לשתף רק את התוכנית, או גם את ההתקדמות. לידן יש פגישות: קובעים מועד עם אנשים, על כל נושא. כדי ליצור או להצטרף מתחברים ל-Google Drive בהגדרות.',
        en: 'Together: learn with a study partner. A group is a file in the Google Drive of whoever created it, shared with its members. You can share only the plan, or the progress too. A meeting, a time set with people about anything, is beside them. To create or join either, connect Google Drive in the settings.',
        fr: 'Ensemble : étudiez avec un partenaire. Un groupe est un fichier dans le Google Drive de la personne qui l’a créé, partagé avec ses membres. Vous pouvez partager seulement le programme, ou aussi la progression. À côté se trouvent les rencontres : un moment fixé à plusieurs, sur tout sujet. Pour créer ou rejoindre l’un ou l’autre, connectez Google Drive dans les réglages.',
        icon: 'M13 8a3 3 0 1 0-6 0 3 3 0 0 0 6 0zM3 20a6 6 0 0 1 12 0M17 5.5a2.5 2.5 0 0 1 0 5M21 20a5 5 0 0 0-3-4.5',
      },
    ],
  },
  kachMispar: {
    folder: 'kach-mispar',
    languages: [],
    slides: [
      {
        he: 'מספרים על ישראל לפי יישוב: בחירות, מפקד 2022, אוכלוסייה, שמות וכלכלה. בוחרים נושא או מתחילים משאלה, ובכפתור ⓘ אפשר לפתוח שוב את המבוא.',
        en: 'Numbers about Israel by locality: elections, the 2022 census, population, names and economy. Pick a topic or start from a question, and the ⓘ button opens the introduction again.',
        fr: 'Des chiffres sur Israël par localité : élections, recensement 2022, population, prénoms et économie. Choisissez un sujet ou partez d’une question ; le bouton ⓘ rouvre l’introduction.',
      },
      {
        he: 'שמות פרטיים: מה השם הנפוץ בשנת הלידה שלך, לפי מין וקבוצת אוכלוסייה, וחיפוש של כל שם לאורך השנים.',
        en: 'First names: the most common name in your birth year, by sex and population group, and a search for any name over the years.',
        fr: 'Prénoms : le prénom le plus courant l’année de votre naissance, selon le sexe et le groupe de population, et une recherche de n’importe quel prénom au fil des années.',
      },
      {
        he: 'בחירות: תוצאות הבחירות לכנסת (17–26) בכל יישוב, עם מנדטים, קולות ורשימות.',
        en: 'Elections: the results of the Knesset elections (17–26) in each locality, with seats, votes and lists.',
        fr: 'Élections : les résultats des élections à la Knesset (17–26) dans chaque localité, avec sièges, voix et listes.',
      },
      {
        he: 'מדדי יישובים: כ-125 מדדים ממפקד 2022, כמו שכר, השכלה וגיל, במפה, בדירוג ובהשוואה בין מדדים.',
        en: 'Locality measures: about 125 measures from the 2022 census, such as pay, education and age, on a map, as a ranking and compared with each other.',
        fr: 'Indicateurs par localité : environ 125 indicateurs du recensement 2022, comme le revenu, l’éducation et l’âge, sur une carte, en classement et comparés entre eux.',
      },
    ],
  },
};
