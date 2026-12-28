export function camelCase(input: string): string {
  if (!input) return input;

  // Replace characters that are not letters, marks, numbers or underscores with space, and trim the input.
  // Letters and numbers from any script count, so keys like "Größe" or "名前" are not dropped.
  input = input.replace(/[^\p{L}\p{M}\p{N}_]+/gu, ' ').trim();
  

  // Split the string by whitespace and underscores, and convert the first word to lowercase.
  const words = input.split(/\s+|_/);

  // Map through each word and convert them to the appropriate case.
  return words
    .map((word, index) => {
      if (index === 0) {
        return word.toLowerCase();
      } else {
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      }
    })
    .join('');
  }
