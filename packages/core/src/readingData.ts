import type { MaterialText } from './materials';

/**
 * Well-known books in the public domain, by their usual chapter numbering. Written by hand, not generated:
 * editions differ slightly (a preface, an epilogue), so the counts follow the common print. Nothing of the
 * books themselves is stored; a chapter links to a search on Project Gutenberg.
 */
export const READING_TEXT: MaterialText = {
  id: 'books',
  en: 'Classic books',
  he: 'ספרי קריאה',
  fr: 'Livres classiques',
  unit: 'chapter',
  sections: [
    { en: 'Pride and Prejudice', he: 'גאווה ודעה קדומה', fr: 'Orgueil et préjugés', count: 61 },
    { en: 'Sense and Sensibility', he: 'היגיון ורגישות', fr: 'Raison et sentiments', count: 50 },
    { en: 'Emma', he: 'אמה', fr: 'Emma', count: 55 },
    { en: 'Jane Eyre', he: 'ג׳יין אייר', fr: 'Jane Eyre', count: 38 },
    { en: 'Wuthering Heights', he: 'וות׳רינג הייטס', fr: 'Les Hauts de Hurlevent', count: 34 },
    { en: 'Great Expectations', he: 'תקוות גדולות', fr: 'Les Grandes Espérances', count: 59 },
    { en: 'A Tale of Two Cities', he: 'סיפור על שתי ערים', fr: 'Le Conte de deux cités', count: 45 },
    { en: 'A Christmas Carol', he: 'סיפור חג המולד', fr: 'Un chant de Noël', count: 5 },
    { en: "Alice's Adventures in Wonderland", he: 'עליסה בארץ הפלאות', fr: 'Alice au pays des merveilles', count: 12 },
    { en: 'Through the Looking-Glass', he: 'מבעד למראה', fr: 'De l’autre côté du miroir', count: 12 },
    { en: 'Treasure Island', he: 'אי המטמון', fr: 'L’Île au trésor', count: 34 },
    { en: 'Dracula', he: 'דרקולה', fr: 'Dracula', count: 27 },
    { en: 'The Picture of Dorian Gray', he: 'דוריאן גריי', fr: 'Le Portrait de Dorian Gray', count: 20 },
    { en: 'Peter Pan', he: 'פיטר פן', fr: 'Peter Pan', count: 17 },
    { en: 'The Wonderful Wizard of Oz', he: 'הקוסם מארץ עוץ', fr: 'Le Magicien d’Oz', count: 24 },
    { en: 'The Adventures of Tom Sawyer', he: 'הרפתקאות טום סוייר', fr: 'Les Aventures de Tom Sawyer', count: 35 },
    { en: 'Adventures of Huckleberry Finn', he: 'הרפתקאותיו של האקלברי פין', fr: 'Les Aventures de Huckleberry Finn', count: 43 },
    { en: 'The Adventures of Sherlock Holmes', he: 'ההרפתקאות של שרלוק הולמס', fr: 'Les Aventures de Sherlock Holmes', count: 12 },
    { en: 'Moby Dick', he: 'מובי דיק', fr: 'Moby Dick', count: 135 },
    { en: 'The Metamorphosis', he: 'הגלגול', fr: 'La Métamorphose', count: 3 },
    { en: 'Little Women', he: 'נשים קטנות', fr: 'Les Quatre Filles du docteur March', count: 47 },
    { en: 'Anne of Green Gables', he: 'אן משדות ירוקים', fr: 'Anne… La Maison aux pignons verts', count: 38 },
    { en: 'The Time Machine', he: 'מכונת הזמן', fr: 'La Machine à explorer le temps', count: 12 },
    { en: 'Around the World in Eighty Days', he: 'מסביב לעולם ב־80 יום', fr: 'Le Tour du monde en quatre-vingts jours', count: 37 },
    { en: 'The Count of Monte Cristo', he: 'הרוזן ממונטה כריסטו', fr: 'Le Comte de Monte-Cristo', count: 117 },
    { en: 'Candide', he: 'קנדיד', fr: 'Candide', count: 30 },
    { en: 'The Prince', he: 'הנסיך', fr: 'Le Prince', count: 26 },
    { en: 'Walden', he: 'וולדן', fr: 'Walden', count: 18 },
    { en: 'Meditations', he: 'מחשבות', fr: 'Pensées pour moi-même', count: 12 },
  ],
};
