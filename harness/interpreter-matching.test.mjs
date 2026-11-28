import test from "node:test";
import assert from "node:assert/strict";
import { customerNameFromTranscript, explicitlyRequestsNewCustomer, rankCustomers } from "../lib/customer-match.ts";
import { matchCatalogProducts, normalizeUnit } from "../lib/product-match.ts";

const products = [
  { id: "doodh-id", name: "Doodh", unit: "litre", aliases: ["dudh", "milk"], price_paise: 6500, active: true },
  { id: "dahi-id", name: "Dahi", unit: "kg", aliases: ["curd"], price_paise: 8000, active: true },
];

test("matches spoken Doodh to its saved catalog price and unit even if extraction says milk", () => {
  const matches = matchCatalogProducts(products, "milk", "Ratan ji ke khate mein aaj ka doodh likh do 1 litre");
  assert.equal(matches.length, 1);
  assert.equal(matches[0].product.id, "doodh-id");
  assert.equal(matches[0].product.unit, "litre");
  assert.equal(matches[0].product.price_paise, 6500);
});

test("does not confuse Doodh with Dahi and surfaces both when both are spoken", () => {
  assert.deepEqual(matchCatalogProducts(products, "doodh", "doodh likh do").map(match => match.product.id), ["doodh-id"]);
  assert.deepEqual(matchCatalogProducts(products, "", "doodh aur dahi likh do").map(match => match.product.id).sort(), ["dahi-id", "doodh-id"]);
  assert.deepEqual(matchCatalogProducts(products, "dahi", "Ratan ke khate mein doodh likho").map(match => match.product.id), ["doodh-id"], "explicit transcript must win over a conflicting model extraction");
});

test("normalizes equivalent litre spellings before comparing a spoken and catalog unit", () => {
  assert.equal(normalizeUnit("liter"), normalizeUnit("litre"));
  assert.equal(normalizeUnit("L"), normalizeUnit("litre"));
});

test("extracts the customer before a Khata phrase and ranks the saved full name as a candidate", () => {
  const spoken = customerNameFromTranscript("Aaj Ratan ji ke khate mein doodh likh do");
  assert.equal(spoken, "Ratan ji");
  const matches = rankCustomers(spoken, [{ id: "ratan-id", name: "Ratan Vyas", code: "RATAN1" }]);
  assert.equal(matches[0].customer.id, "ratan-id");
  assert.equal(matches[0].exact, false);
});

test("distinguishes an explicit customer-create request from an ordinary bookkeeping request", () => {
  assert.equal(explicitlyRequestsNewCustomer("Naya customer add karo"), true);
  assert.equal(explicitlyRequestsNewCustomer("Ratan ji ke khate mein doodh likh do"), false);
});
