import { describe, expect, it } from "vitest";
import { findMissingQuote, parseRecordEvidenceArgs } from "../src/evidence";

const valid = {
  pointId: "qkv",
  layer: "L2",
  question: "更新“它”时，Q、K、V 分别来自哪个词？",
  quotes: ["它这个词的K，会带去跟其他词Q匹配"],
  outcome: "partial",
  reason: "V 的来源对，Q 和 K 说反",
  hint: "none",
};

describe("parseRecordEvidenceArgs", () => {
  it("accepts valid args and drops unknown fields", () => {
    expect(parseRecordEvidenceArgs({ ...valid, score: 5 })).toEqual({
      ok: true,
      args: valid,
    });
  });

  it.each([
    ["pointId", ""],
    ["layer", "L7"],
    ["question", undefined],
    ["quotes", []],
    ["quotes", ["ok", " "]],
    ["outcome", "good"],
    ["reason", 1],
    ["hint", "yes"],
  ])("names the bad field: %s = %j", (field, value) => {
    const result = parseRecordEvidenceArgs({ ...valid, [field]: value });
    expect(result).toEqual({
      ok: false,
      error: expect.stringContaining(`"${field}"`),
    });
  });

  it("requires hintNote when a hint was given", () => {
    expect(parseRecordEvidenceArgs({ ...valid, hint: "told" }).ok).toBe(false);
    expect(
      parseRecordEvidenceArgs({ ...valid, hint: "told", hintNote: "讲过" }).ok,
    ).toBe(true);
  });

  it("rejects values that are not objects", () => {
    expect(parseRecordEvidenceArgs(null).ok).toBe(false);
    expect(parseRecordEvidenceArgs("text").ok).toBe(false);
  });
});

describe("findMissingQuote", () => {
  const answer = "W4是学成-x吗？我大概理解了，\n  所以加一个res来传导";

  it("accepts exact quotes and ignores whitespace differences", () => {
    expect(
      findMissingQuote(["W4是学成-x吗？", "我大概理解了， 所以加"], answer),
    ).toBeUndefined();
  });

  it("rejects paraphrases and quotes joined with an ellipsis", () => {
    expect(findMissingQuote(["W4 应该是 -x"], answer)).toBe("W4 应该是 -x");
    expect(findMissingQuote(["W4是学成-x吗？……所以加"], answer)).toBeDefined();
  });
});
