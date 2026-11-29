export type CatalogProduct = { id: string; name: string; unit: string; aliases?: string[]; price_paise: number; active?: boolean };
export type ProductMatch = { product: CatalogProduct; score: number; exact: boolean };

const normalize = (value: string) => value.normalize("NFKC").toLocaleLowerCase("hi-IN").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
const productSynonyms = new Map<string, string>([
  ["दूध", "doodh"], ["dudh", "doodh"], ["milk", "doodh"],
  ["दही", "dahi"], ["curd", "dahi"], ["yogurt", "dahi"], ["yoghurt", "dahi"],
]);
const normalizeProductPhrase = (value: string) => normalize(value).split(" ").map(word => productSynonyms.get(word) || word).join(" ");

function editDistance(left: string, right: string) {
  const row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i++) {
    let diagonal = row[0];
    row[0] = i;
    for (let j = 1; j <= right.length; j++) {
      const above = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (left[i - 1] === right[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return row[right.length];
}

/** Match a spoken catalog item against both the model's extraction and the original transcript. */
export function matchCatalogProducts(products: CatalogProduct[], extractedItem: string, transcript: string): ProductMatch[] {
  const extracted = normalizeProductPhrase(extractedItem);
  const normalizedTranscript = normalizeProductPhrase(transcript);
  const transcriptWords = normalizedTranscript.split(" ").filter(word => word.length >= 3);
  const matches = products.filter(product => product.active !== false).map(product => {
    const labels = [product.name, ...(product.aliases || [])].map(normalizeProductPhrase).filter(Boolean);
    let score = 0;
    let itemExact = false;
    let transcriptExact = false;
    for (const label of labels) {
      if (extracted && (extracted === label || extracted.includes(label) || label.includes(extracted))) {
        itemExact = true;
        score = Math.max(score, 1);
      }
      const labelWords = label.split(" ");
      const directPhrase = labelWords.length > 1 && (` ${normalizedTranscript} `).includes(` ${label} `);
      if (directPhrase) { transcriptExact = true; score = 1; continue; }
      for (const labelWord of labelWords) {
        for (const spokenWord of transcriptWords) {
          if (spokenWord === labelWord) { transcriptExact = true; score = 1; continue; }
          const similarity = 1 - editDistance(spokenWord, labelWord) / Math.max(spokenWord.length, labelWord.length);
          if (similarity >= 0.78) score = Math.max(score, similarity);
        }
      }
    }
    return { product, score, exact: transcriptExact || itemExact, transcriptExact, itemExact };
  }).filter(match => match.exact || match.score >= 0.78).sort((a, b) => Number(b.exact) - Number(a.exact) || b.score - a.score || a.product.name.localeCompare(b.product.name));
  const transcriptMatches = matches.filter(match => match.transcriptExact);
  if (transcriptMatches.length) return transcriptMatches;
  const itemMatches = matches.filter(match => match.itemExact);
  return itemMatches.length ? itemMatches : matches;
}

export function normalizeUnit(value: string) {
  const unit = normalize(value).replace(/ /g, "");
  if (["l", "lt", "ltr", "litre", "liter", "litres", "liters"].includes(unit)) return "litre";
  if (["ml", "millilitre", "milliliter", "millilitres", "milliliters"].includes(unit)) return "ml";
  if (["kg", "kilo", "kilogram", "kilograms"].includes(unit)) return "kg";
  if (["g", "gm", "gram", "grams"].includes(unit)) return "gram";
  if (["piece", "pieces", "pc", "pcs", "item", "items"].includes(unit)) return "piece";
  return unit;
}

export function extractQuotedAmountRupees(transcript: string) {
  const amount = transcript.match(/(?:₹|\brs\.?\s*|\brupees?\s*|\brupay(?:e)?\s*|रुपये?\s*|रु\.?\s*)(\d+(?:[.,]\d+)?)/iu)
    || transcript.match(/(\d+(?:[.,]\d+)?)\s*(?:rupees?|rupay(?:e)?|रुपये?|रु\.?)/iu)
    || transcript.match(/\b(\d+(?:[.,]\d+)?)\s+ka\b/iu);
  return amount ? Number(amount[1].replace(",", ".")) || 0 : 0;
}
