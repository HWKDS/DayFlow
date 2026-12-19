import type {
  InputAdapterKind,
  ProblemSignatureMeta,
} from "@/lib/visualizer/types";

/**
 * Canonical LeetCode-compatible problem signatures & input adapter metadata.
 * Input adapters are chosen strictly from this metadata (never guessed from input shape).
 */
export const PROBLEM_SIGNATURES: Record<string, ProblemSignatureMeta> = {
  "contains-duplicate": {
    slug: "contains-duplicate",
    entryFunction: "containsDuplicate",
    params: [{ name: "nums", kind: "raw" }],
    returnKind: "raw",
    examples: [
      { label: "Duplicate exists", input: "[1, 2, 3, 1]", expected: "true" },
      { label: "All unique", input: "[1, 2, 3, 4]", expected: "false" },
      { label: "Empty", input: "[]", expected: "false" },
    ],
  },
  "two-sum": {
    slug: "two-sum",
    entryFunction: "twoSum",
    params: [
      { name: "nums", kind: "raw" },
      { name: "target", kind: "number" },
    ],
    returnKind: "raw",
    examples: [
      { label: "Example 1", input: "[[2, 7, 11, 15], 9]", expected: "[0, 1]" },
      { label: "Example 2", input: "[[3, 2, 4], 6]", expected: "[1, 2]" },
      { label: "Same values", input: "[[3, 3], 6]", expected: "[0, 1]" },
    ],
  },
  "valid-anagram": {
    slug: "valid-anagram",
    entryFunction: "isAnagram",
    params: [
      { name: "s", kind: "string" },
      { name: "t", kind: "string" },
    ],
    returnKind: "raw",
    examples: [
      { label: "Anagram pair", input: '["anagram", "nagaram"]', expected: "true" },
      { label: "Not anagram", input: '["rat", "car"]', expected: "false" },
    ],
  },
  "valid-parentheses": {
    slug: "valid-parentheses",
    entryFunction: "isValid",
    params: [{ name: "s", kind: "string" }],
    returnKind: "raw",
    examples: [
      { label: "Nested valid", input: '"({[]})"', expected: "true" },
      { label: "Mismatch", input: '"(]"', expected: "false" },
      { label: "Empty", input: '""', expected: "true" },
    ],
  },
  "binary-search": {
    slug: "binary-search",
    entryFunction: "search",
    params: [
      { name: "nums", kind: "raw" },
      { name: "target", kind: "number" },
    ],
    returnKind: "number",
    examples: [
      { label: "Found target", input: "[[-1, 0, 3, 5, 9, 12], 9]", expected: "4" },
      { label: "Not found", input: "[[-1, 0, 3, 5, 9, 12], 2]", expected: "-1" },
    ],
  },
  "reverse-linked-list": {
    slug: "reverse-linked-list",
    entryFunction: "reverseList",
    params: [{ name: "head", kind: "linked-list" }],
    returnKind: "linked-list",
    examples: [
      { label: "1 → 2 → 3 → 4 → 5", input: "[1, 2, 3, 4, 5]", expected: "[5, 4, 3, 2, 1]" },
      { label: "Two nodes", input: "[1, 2]", expected: "[2, 1]" },
      { label: "Single node", input: "[9]", expected: "[9]" },
      { label: "Empty list", input: "[]", expected: "[]" },
    ],
  },
  "merge-two-sorted-lists": {
    slug: "merge-two-sorted-lists",
    entryFunction: "mergeTwoLists",
    params: [
      { name: "list1", kind: "linked-list" },
      { name: "list2", kind: "linked-list" },
    ],
    returnKind: "linked-list",
    examples: [
      { label: "Standard merge", input: "[[1, 2, 4], [1, 3, 4]]", expected: "[1, 1, 2, 3, 4, 4]" },
      { label: "Both empty", input: "[[], []]", expected: "[]" },
      { label: "One empty", input: "[[], [0]]", expected: "[0]" },
    ],
  },
  "linked-list-cycle": {
    slug: "linked-list-cycle",
    entryFunction: "hasCycle",
    params: [{ name: "head", kind: "linked-list" }],
    returnKind: "raw",
    examples: [
      { label: "Simple list", input: "[3, 2, 0, -4]", expected: "false" },
    ],
  },
  "maximum-depth-of-binary-tree": {
    slug: "maximum-depth-of-binary-tree",
    entryFunction: "maxDepth",
    params: [{ name: "root", kind: "binary-tree" }],
    returnKind: "number",
    examples: [
      { label: "Example 1", input: "[3, 9, 20, null, null, 15, 7]", expected: "3" },
      { label: "Two levels", input: "[1, null, 2]", expected: "2" },
      { label: "Empty tree", input: "[]", expected: "0" },
    ],
  },
  "invert-binary-tree": {
    slug: "invert-binary-tree",
    entryFunction: "invertTree",
    params: [{ name: "root", kind: "binary-tree" }],
    returnKind: "binary-tree",
    examples: [
      { label: "Full tree", input: "[4, 2, 7, 1, 3, 6, 9]" },
      { label: "Empty tree", input: "[]" },
    ],
  },
  "number-of-islands": {
    slug: "number-of-islands",
    entryFunction: "numIslands",
    params: [{ name: "grid", kind: "matrix" }],
    returnKind: "number",
    examples: [
      {
        label: "1 island",
        input: '[["1","1","1","1","0"],["1","1","0","1","0"],["1","1","0","0","0"],["0","0","0","0","0"]]',
        expected: "1",
      },
      {
        label: "3 islands",
        input: '[["1","1","0","0","0"],["1","1","0","0","0"],["0","0","1","0","0"],["0","0","0","1","1"]]',
        expected: "3",
      },
    ],
  },
  "valid-palindrome": {
    slug: "valid-palindrome",
    entryFunction: "isPalindrome",
    params: [{ name: "s", kind: "string" }],
    returnKind: "raw",
    examples: [
      { label: "Palindrome", input: '"A man, a plan, a canal: Panama"', expected: "true" },
      { label: "Not palindrome", input: '"race a car"', expected: "false" },
    ],
  },
  "best-time-to-buy-and-sell-stock": {
    slug: "best-time-to-buy-and-sell-stock",
    entryFunction: "maxProfit",
    params: [{ name: "prices", kind: "raw" }],
    returnKind: "number",
    examples: [
      { label: "Profit possible", input: "[7, 1, 5, 3, 6, 4]", expected: "5" },
      { label: "Decreasing", input: "[7, 6, 4, 3, 1]", expected: "0" },
    ],
  },
  "longest-substring-without-repeating-characters": {
    slug: "longest-substring-without-repeating-characters",
    entryFunction: "lengthOfLongestSubstring",
    params: [{ name: "s", kind: "string" }],
    returnKind: "number",
    examples: [
      { label: "abcabcbb", input: '"abcabcbb"', expected: "3" },
      { label: "pwwkew", input: '"pwwkew"', expected: "3" },
    ],
  },
  "climbing-stairs": {
    slug: "climbing-stairs",
    entryFunction: "climbStairs",
    params: [{ name: "n", kind: "number" }],
    returnKind: "number",
    examples: [
      { label: "n = 5", input: "5", expected: "8" },
      { label: "n = 3", input: "3", expected: "3" },
    ],
  },
};

export function getProblemSignature(slug?: string): ProblemSignatureMeta | null {
  if (!slug) return null;
  return PROBLEM_SIGNATURES[slug.toLowerCase()] ?? null;
}

/**
 * Resolves the exact adapter list for positional arguments using problem metadata.
 * Falls back to `raw` adapters when no problem signature is registered.
 */
export function resolveParamAdapters(
  paramCount: number,
  signature?: ProblemSignatureMeta | null,
  explicitAdapters?: InputAdapterKind[]
): InputAdapterKind[] {
  if (explicitAdapters && explicitAdapters.length > 0) {
    return Array.from({ length: paramCount }, (_, i) => explicitAdapters[i] ?? "raw");
  }
  if (signature && signature.params.length > 0) {
    return Array.from({ length: paramCount }, (_, i) => signature.params[i]?.kind ?? "raw");
  }
  return Array.from({ length: paramCount }, () => "raw");
}
