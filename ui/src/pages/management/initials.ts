/** The letters a round mark shows in place of a picture, as contact lists do. */

/** Return the letters and digits of `word`, each a whole character. */
function lettersOf(word: string): string[] {
  return Array.from(word.normalize("NFC")).filter((char) => /[\p{L}\p{N}]/u.test(char));
}

/** The most characters a single word with digits keeps: a code such as "D-21" shows whole. */
const CODE_LENGTH = 3;

/**
 * Return the initials of `name`: the first letter of its first and last words ("Đức Huy" gives
 * "ĐH"), the first two of a single word ("BONBON" gives "BO"), up to three of one with digits,
 * so that codes stay apart ("D-21" gives "D21"); "" for a name without letters.
 */
export function initialsOf(name: string): string {
  const words = name
    .split(/\s+/)
    .map(lettersOf)
    .filter((letters) => letters.length > 0);
  const first = words[0];
  const last = words[words.length - 1];
  if (first === undefined || last === undefined) {
    return "";
  }
  const code = first.some((char) => /\p{N}/u.test(char));
  const letters = words.length > 1 ? [first[0], last[0]] : first.slice(0, code ? CODE_LENGTH : 2);
  return letters.join("").toLocaleUpperCase("vi");
}
