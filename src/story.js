// The narrative. Every beat is visible while scroll progress p is in [from, to].
// Text is quoted from Benjamin Jowett's translation of the Republic (public domain),
// Book VII 514a–517a and Book VI 508b–c; each beat carries its Stephanus number.
// An ellipsis marks words left out. The closing card credits the translation.

export const SOURCE = {
  work: "Plato, Republic VII 514a–517a and VI 508b–c",
  translation: "Translated by Benjamin Jowett (1871)",
  text: "Text: The Internet Classics Archive, classics.mit.edu",
};

export const CHAPTERS = [
  { id: "I", title: "Shadows", from: 0.0, to: 0.17 },
  { id: "II", title: "The Turning", from: 0.17, to: 0.33 },
  { id: "III", title: "The Ascent", from: 0.33, to: 0.63 },
  { id: "IV", title: "The Sun", from: 0.63, to: 0.8 },
  { id: "V", title: "The Return", from: 0.8, to: 1.0 },
];

export const BEATS = [
  { from: 0.0, to: 0.045, kind: "title" },

  { from: 0.05, to: 0.09, cite: "514a",
    text: "Behold! human beings living in an underground den … here they have been from their childhood, and have their legs and necks chained so that they cannot move, and can only see before them." },
  { from: 0.095, to: 0.13, cite: "514b",
    text: "Above and behind them a fire is blazing at a distance, and between the fire and the prisoners there is a raised way; and you will see, if you look, a low wall built along the way, like the screen which marionette players have in front of them, over which they show the puppets." },
  { from: 0.135, to: 0.165, cite: "515c",
    text: "To them, I said, the truth would be literally nothing but the shadows of the images." },

  { from: 0.18, to: 0.22, cite: "515c",
    text: "At first, when any of them is liberated and compelled suddenly to stand up and turn his neck round and walk and look towards the light, he will suffer sharp pains." },
  { from: 0.225, to: 0.275, cite: "515d",
    text: "Will he not fancy that the shadows which he formerly saw are truer than the objects which are now shown to him?" },
  { from: 0.28, to: 0.32, cite: "515e",
    text: "And if he is compelled to look straight at the light, will he not have a pain in his eyes which will make him turn away …?" },

  { from: 0.34, to: 0.385, cite: "515e",
    text: "And suppose once more, that he is reluctantly dragged up a steep and rugged ascent, and held fast until he's forced into the presence of the sun himself." },
  { from: 0.39, to: 0.43, cite: "516a",
    text: "When he approaches the light his eyes will be dazzled, and he will not be able to see anything at all of what are now called realities." },
  { from: 0.5, to: 0.54, cite: "516a",
    text: "And first he will see the shadows best, next the reflections of men and other objects in the water," },
  { from: 0.545, to: 0.585, cite: "516a",
    text: "and then the objects themselves;" },
  { from: 0.59, to: 0.625, cite: "516a",
    text: "then he will gaze upon the light of the moon and the stars and the spangled heaven." },

  { from: 0.645, to: 0.69, cite: "516b",
    text: "Last of all he will be able to see the sun, and not mere reflections of him in the water, but he will see him in his own proper place, and not in another." },
  { from: 0.695, to: 0.745, cite: "516b–c",
    text: "He will then proceed to argue that this is he who gives the season and the years, and is the guardian of all that is in the visible world, and in a certain way the cause of all things which he and his fellows have been accustomed to behold." },
  { from: 0.75, to: 0.795, cite: "VI · 508b–c",
    text: "And this is he whom I call the child of the good, whom the good begat in his own likeness, to be in the visible world, in relation to sight and the things of sight, what the good is in the intellectual world in relation to mind and the things of mind." },

  { from: 0.835, to: 0.865, cite: "516c",
    text: "And when he remembered his old habitation, and the wisdom of the den and his fellow-prisoners, do you not suppose that he would felicitate himself on the change, and pity them?" },
  { from: 0.87, to: 0.9, cite: "516e",
    text: "Imagine once more, I said, such an one coming suddenly out of the sun to be replaced in his old situation; would he not be certain to have his eyes full of darkness?" },
  { from: 0.905, to: 0.935, cite: "517a",
    text: "Men would say of him that up he went and down he came without his eyes; and that it was better not even to think of ascending;" },
  { from: 0.94, to: 0.968, cite: "517a",
    text: "and if any one tried to loose another and lead him up to the light, let them only catch the offender, and they would put him to death." },

  { from: 0.973, to: 1.01, kind: "credits" },
];

export function chapterAt(p) {
  return CHAPTERS.find((c) => p >= c.from && p < c.to) ?? CHAPTERS.at(-1);
}
