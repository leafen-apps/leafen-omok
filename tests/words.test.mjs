// The words of every language: all there, with the same places to fill, in the forms the language counts in.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

export const LANGUAGES = "en ko ja zh-Hans zh-Hant es fr de pt-BR pt-PT it nl sv da nb fi pl cs sk hu ro el hr sr sl bg uk ru ar he fa ur hi bn ta te mr gu kn pa ml ne si vi th id ms fil my km tr az kk uz sw am af ha".split(" ");
const folder = new URL("../ui/locales/", import.meta.url), read = (language) => JSON.parse(readFileSync(new URL(`${language}.json`, folder), "utf8"));
const flat = (words, before = "") => Object.entries(words).flatMap(([key, value]) => typeof value === "object" ? flat(value, `${before}${key}.`) : [[before + key, value]]);
const PLURAL = /_(zero|one|two|few|many|other)$/, holes = (text) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map(([, name]) => name).sort().join();
const english = Object.fromEntries(flat(read("en"))), counted = new Set(Object.keys(english).filter((key) => PLURAL.test(key)).map((key) => key.replace(PLURAL, "")));

test("there are 58 languages, and no other file", () => {
  assert.deepEqual(readdirSync(folder).map((name) => name.replace(".json", "")).sort(), [...LANGUAGES].sort());
});
for (const language of LANGUAGES) test(`the words in ${language}`, () => {
  const words = Object.fromEntries(flat(read(language))), forms = new Intl.PluralRules(language).resolvedOptions().pluralCategories, wrong = [];
  for (const key of Object.keys(english)) if (!PLURAL.test(key) && !(key in words)) wrong.push(`${key} is missing`);
  for (const key of counted) for (const form of new Set([...forms, "other"])) if (!(`${key}_${form}` in words)) wrong.push(`${key}_${form} is missing`);
  for (const [key, text] of Object.entries(words)) {
    const base = key.replace(PLURAL, ""), like = english[key] ?? (counted.has(base) ? english[`${base}_other`] : undefined);
    if (like === undefined) { wrong.push(`${key} isn't in English`); continue; }
    if (typeof text !== "string" || !text.trim()) { wrong.push(`${key} is empty`); continue; }
    // "one" and its like may say the number in words.
    if (holes(text) !== holes(like) && !(/_(zero|one|two)$/.test(key) && holes(text) === holes(like.replace("{{count}}", "")))) wrong.push(`${key}: "${text}" has not the places of "${like}"`);
    if (text !== text.trim() || /\s{2}/.test(text)) wrong.push(`${key} has spaces to spare`);
  }
  assert.deepEqual(wrong, []);
});
test("the manifest says its name and what it is in every language", () => {
  const manifest = JSON.parse(readFileSync(new URL("../leafen-service-app.json", import.meta.url), "utf8"));
  for (const field of ["name", "description"]) assert.deepEqual(Object.keys(manifest[field]).sort(), [...LANGUAGES].sort());
});

test("the title font that is always there has every letter the Korean words use", () => {
  const css = readFileSync(new URL("../ui/style.css", import.meta.url), "utf8"), range = /unicode-range:([^;]+);/.exec(css)[1].split(",").map((each) => each.trim().slice(2).split("-").map((hex) => Number.parseInt(hex, 16)));
  const later = [...new Set(readFileSync(new URL("ko.json", folder), "utf8"))].filter((letter) => range.some(([a, z = a]) => letter.codePointAt(0) >= a && letter.codePointAt(0) <= z));
  assert.deepEqual(later, []);
});
