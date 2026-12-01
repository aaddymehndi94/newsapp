import assert from "node:assert/strict";
import test from "node:test";
import { findDateProblems, findClaimProblems } from "../pipeline/style.ts";

test("relative months and weeks are flagged; dates and quotes are not", () => {
  assert.equal(findDateProblems("The RBI raised the repo rate by 25 basis points last month.").length, 1);
  assert.equal(findDateProblems("Talks resumed earlier this month and end next week.").length, 1);
  assert.match(findDateProblems("It fell last week.")[0], /last week/);
  assert.deepEqual(findDateProblems("The RBI raised the repo rate on October 7."), []);
  assert.deepEqual(findDateProblems('He said "last month was hard" on Monday.'), []);
  assert.deepEqual(findDateProblems("The bank will decide this week."), []); // "this week" names the edition's own week
});

const SRC = [
  "Duterte, 81, is the first former Asian head of state to stand trial at the ICC. The trial opened on Monday.",
  "WTI lost 21% in November, its biggest monthly fall since March 2020. The Nifty closed at its highest level since January 6.",
  "Ali became the first Pakistani astronaut to travel to a space station.",
];

test("a first claim that drops the source's qualifier is flagged", () => {
  const p = findClaimProblems("The trial is the first of a former head of state or government at the court.", SRC);
  assert.equal(p.length, 1);
  assert.match(p[0], /asian/i);
});

test("a first claim no source makes is flagged", () => {
  const p = findClaimProblems("It is the first time an Indian court has fined a minister.", SRC);
  assert.equal(p.length, 1);
  assert.match(p[0], /no source/);
});

test("claims the sources make, in other words, pass", () => {
  assert.deepEqual(findClaimProblems("Duterte is the first former Asian head of state to stand trial at the court.", SRC), []);
  assert.deepEqual(findClaimProblems("WTI fell nearly 21%, its biggest monthly fall since March 2020.", SRC), []);
  assert.deepEqual(findClaimProblems("Ali is also the first Pakistani to go to an orbiting station.", SRC), []);
  assert.deepEqual(findClaimProblems("The Nifty ended at its highest level since January 6.", SRC), []);
});

test("ordinal uses of first and quoted claims are not checked", () => {
  assert.deepEqual(findClaimProblems("The first day of the session ended at 1 am.", SRC), []);
  assert.deepEqual(findClaimProblems('Shah called it "the first such reform in history".', SRC), []);
});
