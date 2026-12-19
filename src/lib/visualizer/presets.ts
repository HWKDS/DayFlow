import type { VisualizerPreset } from "@/lib/visualizer/types";

export const VISUALIZER_PRESETS: Record<string, VisualizerPreset> = {
  "contains-duplicate": {
    slug: "contains-duplicate",
    entryFunction: "containsDuplicate",
    language: "javascript",
    title: "HashSet — O(n) Time / O(n) Space",
    code: `function containsDuplicate(nums) {
  const seen = new Set();

  for (let i = 0; i < nums.length; i++) {
    const num = nums[i];
    if (seen.has(num)) {
      return true;
    }
    seen.add(num);
  }

  return false;
}`,
    notes: "Track previously seen numbers in a Set for O(1) duplicate checks.",
    examples: [
      { label: "Duplicate exists", input: "[1, 2, 3, 1]", expected: "true" },
      { label: "All unique", input: "[1, 2, 3, 4]", expected: "false" },
      { label: "Multiple dupes", input: "[1, 1, 1, 3, 3, 4, 3, 2, 4, 2]", expected: "true" },
      { label: "Empty array", input: "[]", expected: "false" },
      { label: "Single element", input: "[42]", expected: "false" },
    ],
  },
  "valid-anagram": {
    slug: "valid-anagram",
    entryFunction: "isAnagram",
    language: "javascript",
    title: "Frequency Map — O(n)",
    code: `function isAnagram(s, t) {
  if (s.length !== t.length) {
    return false;
  }

  const count = new Map();
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    count.set(ch, (count.get(ch) || 0) + 1);
  }

  for (let j = 0; j < t.length; j++) {
    const ch = t[j];
    const next = (count.get(ch) || 0) - 1;
    if (next < 0) {
      return false;
    }
    count.set(ch, next);
  }

  return true;
}`,
    notes: "Count characters in s and decrement using t.",
    examples: [
      { label: "Anagram pair", input: '["anagram", "nagaram"]', expected: "true" },
      { label: "Not anagram", input: '["rat", "car"]', expected: "false" },
      { label: "Different length", input: '["ab", "a"]', expected: "false" },
    ],
  },
  "two-sum": {
    slug: "two-sum",
    entryFunction: "twoSum",
    language: "javascript",
    title: "One-Pass HashMap — O(n)",
    code: `function twoSum(nums, target) {
  const seen = new Map();

  for (let i = 0; i < nums.length; i++) {
    const num = nums[i];
    const needed = target - num;
    if (seen.has(needed)) {
      return [seen.get(needed), i];
    }
    seen.set(num, i);
  }

  return [];
}`,
    notes: "Store value -> index in a Map and check if (target - num) already exists.",
    examples: [
      { label: "Example 1", input: "[[2, 7, 11, 15], 9]", expected: "[0, 1]" },
      { label: "Example 2", input: "[[3, 2, 4], 6]", expected: "[1, 2]" },
      { label: "Same values", input: "[[3, 3], 6]", expected: "[0, 1]" },
    ],
  },
  "group-anagrams": {
    slug: "group-anagrams",
    entryFunction: "groupAnagrams",
    language: "javascript",
    title: "Sorted Key Map — O(n · k log k)",
    code: `function groupAnagrams(strs) {
  const groups = new Map();

  for (let i = 0; i < strs.length; i++) {
    const word = strs[i];
    const key = word.split("").sort().join("");
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key).push(word);
  }

  return Array.from(groups.values());
}`,
    examples: [
      { label: "Example 1", input: '["eat", "tea", "tan", "ate", "nat", "bat"]' },
      { label: "Single empty", input: '[""]' },
    ],
  },
  "valid-palindrome": {
    slug: "valid-palindrome",
    entryFunction: "isPalindrome",
    language: "javascript",
    title: "Two Pointers — O(n) / O(1)",
    code: `function isPalindrome(s) {
  const clean = s.toLowerCase().replace(/[^a-z0-9]/g, "");
  let left = 0;
  let right = clean.length - 1;

  while (left < right) {
    if (clean[left] !== clean[right]) {
      return false;
    }
    left++;
    right--;
  }

  return true;
}`,
    examples: [
      { label: "Palindrome", input: '"A man, a plan, a canal: Panama"', expected: "true" },
      { label: "Not palindrome", input: '"race a car"', expected: "false" },
      { label: "Empty", input: '" "', expected: "true" },
    ],
  },
  "two-sum-ii-input-array-is-sorted": {
    slug: "two-sum-ii-input-array-is-sorted",
    entryFunction: "twoSum",
    language: "javascript",
    title: "Two Pointers — O(n) / O(1)",
    code: `function twoSum(numbers, target) {
  let left = 0;
  let right = numbers.length - 1;

  while (left < right) {
    const sum = numbers[left] + numbers[right];
    if (sum === target) {
      return [left + 1, right + 1];
    }
    if (sum < target) {
      left++;
    } else {
      right--;
    }
  }

  return [];
}`,
    examples: [
      { label: "Example 1", input: "[[2, 7, 11, 15], 9]", expected: "[1, 2]" },
      { label: "Example 2", input: "[[2, 3, 4], 6]", expected: "[1, 3]" },
    ],
  },
  "best-time-to-buy-and-sell-stock": {
    slug: "best-time-to-buy-and-sell-stock",
    entryFunction: "maxProfit",
    language: "javascript",
    title: "Sliding Window — O(n) / O(1)",
    code: `function maxProfit(prices) {
  let left = 0;
  let right = 1;
  let maxP = 0;

  while (right < prices.length) {
    if (prices[left] < prices[right]) {
      const profit = prices[right] - prices[left];
      if (profit > maxP) {
        maxP = profit;
      }
    } else {
      left = right;
    }
    right++;
  }

  return maxP;
}`,
    examples: [
      { label: "Profit possible", input: "[7, 1, 5, 3, 6, 4]", expected: "5" },
      { label: "Decreasing", input: "[7, 6, 4, 3, 1]", expected: "0" },
    ],
  },
  "longest-substring-without-repeating-characters": {
    slug: "longest-substring-without-repeating-characters",
    entryFunction: "lengthOfLongestSubstring",
    language: "javascript",
    title: "Sliding Window + Set — O(n)",
    code: `function lengthOfLongestSubstring(s) {
  const seen = new Set();
  let left = 0;
  let best = 0;

  for (let right = 0; right < s.length; right++) {
    while (seen.has(s[right])) {
      seen.delete(s[left]);
      left++;
    }
    seen.add(s[right]);
    const windowSize = right - left + 1;
    if (windowSize > best) {
      best = windowSize;
    }
  }

  return best;
}`,
    examples: [
      { label: "abcabcbb", input: '"abcabcbb"', expected: "3" },
      { label: "pwwkew", input: '"pwwkew"', expected: "3" },
      { label: "All same", input: '"bbbbb"', expected: "1" },
    ],
  },
  "valid-parentheses": {
    slug: "valid-parentheses",
    entryFunction: "isValid",
    language: "javascript",
    title: "Stack — O(n)",
    code: `function isValid(s) {
  const stack = [];
  const pairs = new Map([
    [")", "("],
    ["]", "["],
    ["}", "{"],
  ]);

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (pairs.has(ch)) {
      if (stack.length === 0 || stack[stack.length - 1] !== pairs.get(ch)) {
        return false;
      }
      stack.pop();
    } else {
      stack.push(ch);
    }
  }

  return stack.length === 0;
}`,
    examples: [
      { label: "Nested valid", input: '"({[]})"', expected: "true" },
      { label: "Mismatch", input: '"(]"', expected: "false" },
      { label: "Empty", input: '""', expected: "true" },
    ],
  },
  "binary-search": {
    slug: "binary-search",
    entryFunction: "search",
    language: "javascript",
    title: "Binary Search — O(log n)",
    code: `function search(nums, target) {
  let left = 0;
  let right = nums.length - 1;

  while (left <= right) {
    const mid = Math.floor((left + right) / 2);
    if (nums[mid] === target) {
      return mid;
    }
    if (nums[mid] < target) {
      left = mid + 1;
    } else {
      right = mid - 1;
    }
  }

  return -1;
}`,
    examples: [
      { label: "Found target", input: "[[-1, 0, 3, 5, 9, 12], 9]", expected: "4" },
      { label: "Not found", input: "[[-1, 0, 3, 5, 9, 12], 2]", expected: "-1" },
    ],
  },
  "product-of-array-except-self": {
    slug: "product-of-array-except-self",
    entryFunction: "productExceptSelf",
    language: "javascript",
    title: "Prefix & Postfix — O(n)",
    code: `function productExceptSelf(nums) {
  const res = new Array(nums.length).fill(1);
  let prefix = 1;

  for (let i = 0; i < nums.length; i++) {
    res[i] = prefix;
    prefix *= nums[i];
  }

  let postfix = 1;
  for (let j = nums.length - 1; j >= 0; j--) {
    res[j] *= postfix;
    postfix *= nums[j];
  }

  return res;
}`,
    examples: [
      { label: "Positive", input: "[1, 2, 3, 4]", expected: "[24, 12, 8, 6]" },
      { label: "With zero", input: "[-1, 1, 0, -3, 3]", expected: "[0, 0, 9, 0, 0]" },
    ],
  },
  "reverse-linked-list": {
    slug: "reverse-linked-list",
    entryFunction: "reverseList",
    language: "javascript",
    title: "Iterative Pointer Reversal — O(n) / O(1)",
    code: `class ListNode {
  constructor(val = 0, next = null) {
    this.val = val;
    this.next = next;
  }
}

function buildList(values) {
  let head = null;
  for (let i = values.length - 1; i >= 0; i--) {
    head = new ListNode(values[i], head);
  }
  return head;
}

function reverseList(values) {
  let head = buildList(values);
  let prev = null;
  let curr = head;

  while (curr !== null) {
    const next = curr.next;
    curr.next = prev;
    prev = curr;
    curr = next;
  }

  head = prev;
  return head;
}`,
    notes: "Watch live ListNode references and pointer arrows rewire step by step.",
    examples: [
      { label: "1 → 2 → 3 → 4 → 5", input: "[1, 2, 3, 4, 5]" },
      { label: "Two nodes", input: "[1, 2]" },
      { label: "Single node", input: "[9]" },
    ],
  },
  "climbing-stairs": {
    slug: "climbing-stairs",
    entryFunction: "climbStairs",
    language: "javascript",
    title: "1-D DP Space Optimized — O(n)",
    code: `function climbStairs(n) {
  if (n <= 2) {
    return n;
  }
  let one = 1;
  let two = 2;

  for (let i = 3; i <= n; i++) {
    const next = one + two;
    one = two;
    two = next;
  }

  return two;
}`,
    examples: [
      { label: "n = 5", input: "5", expected: "8" },
      { label: "n = 3", input: "3", expected: "3" },
    ],
  },
};

export function getPresetForSlug(slug: string, title?: string): VisualizerPreset {
  const preset = VISUALIZER_PRESETS[slug.toLowerCase()];
  if (preset) return preset;

  const fnName =
    slug
      .split("-")
      .filter(Boolean)
      .map((part, idx) =>
        idx === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)
      )
      .join("")
      .replace(/[^a-zA-Z0-9_]/g, "") || "solve";

  return {
    slug,
    entryFunction: fnName,
    language: "javascript",
    title: title ? `${title} — Starter` : "Starter Solution",
    code: `function ${fnName}(nums) {
  // Write your JavaScript solution here and click Run & Trace
  const result = nums;
  return result;
}`,
    examples: [{ label: "Sample input", input: "[1, 2, 3]" }],
  };
}
