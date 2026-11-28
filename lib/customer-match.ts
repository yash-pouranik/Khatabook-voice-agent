export type CustomerMatchInput = { id: string; name: string; code: string; locality?: string | null };
export type RankedCustomer<T extends CustomerMatchInput> = { customer: T; score: number; exact: boolean };

const ignoredWords = new Set(["ji", "ne", "ke", "ka", "ki", "ko", "me", "mein", "par", "se", "liye", "liya", "diya", "hai", "hain", "add", "karo", "customer"]);

function normalize(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("en-IN").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
}

function similarity(left: string, right: string) {
  if (!left || !right) return 0;
  if (left === right) return 1;
  if (left.includes(right) || right.includes(left)) return Math.min(left.length, right.length) / Math.max(left.length, right.length);
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i++) {
    const current = [i];
    for (let j = 1; j <= right.length; j++) {
      current[j] = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return 1 - previous[right.length] / Math.max(left.length, right.length);
}

export function explicitlyRequestsNewCustomer(text: string) {
  return /(?:\b(?:add|create|new)\s+(?:a\s+)?customer\b|\bcustomer\s+(?:add|create|banao|jodo)\b|\bnaya\s+(?:customer|grahak)\b|\b(?:customer|grahak)\s+(?:add|banao|jodo)\b|नया\s+(?:ग्राहक|कस्टमर)|नया\s+ग्राहक\s+(?:बनाओ|जोड़ो)|ग्राहक\s+(?:जोड़ो|बनाओ))/iu.test(text);
}

export function customerNameFromTranscript(text: string) {
  const match = text.match(/(.+?)\s+(?:ke|ki)\s+(?:khaate|khate|khata|account)\b/i) || text.match(/(.+?)\s+ne\s+(?=(?:aaj|kal|today|yesterday|ek|do|\d|doodh|dudh|dahi|milk|curd)\b)/i);
  if (!match?.[1]) return "";
  return match[1].replace(/^(?:aaj|kal|today|yesterday|mere|hamare|please|ab)\s+/i, "").trim().split(/\s+/).slice(-3).join(" ");
}

export function matchesPinnedCustomer(spoken: string, saved: string) {
  const query = normalize(spoken);
  const name = normalize(saved);
  const queryWords = query.split(" ").filter(word => word && !["ji", "jee", "जी"].includes(word));
  const nameWords = name.split(" ").filter(Boolean);
  return !query || query === name || name.startsWith(`${query} `) || query.startsWith(`${name} `) || (queryWords.length === 1 && queryWords[0] === nameWords[0]);
}

export function rankCustomers<T extends CustomerMatchInput>(query: string, customers: T[]): RankedCustomer<T>[] {
  const normalizedQuery = normalize(query);
  const queryWords = normalizedQuery.split(" ").filter(word => word.length >= 3 && !ignoredWords.has(word));
  if (!normalizedQuery) return [];
  return customers.map(customer => {
    const name = normalize(customer.name);
    const code = normalize(customer.code);
    const locality = normalize(customer.locality || "");
    const exact = name === normalizedQuery || code === normalizedQuery;
    const nameWords = name.split(" ");
    const candidateWords = [...nameWords, ...code.split(" "), ...locality.split(" ")].filter(Boolean);
    const wordScore = queryWords.length
      ? queryWords.reduce((sum, word) => sum + Math.max(0, ...candidateWords.map(candidate => similarity(word, candidate))), 0) / queryWords.length
      : 0;
    const fullScore = Math.max(similarity(normalizedQuery.replace(/ /g, ""), name.replace(/ /g, "")), similarity(normalizedQuery.replace(/ /g, ""), code.replace(/ /g, "")));
    return { customer, score: exact ? 1 : Math.max(wordScore, fullScore), exact };
  }).filter(match => match.exact || match.score >= 0.68).sort((a, b) => b.score - a.score || a.customer.name.localeCompare(b.customer.name));
}
