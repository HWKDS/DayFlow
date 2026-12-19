import { getProblemSignature } from "@/lib/visualizer/core/input-adapters";
import { getPresetForSlug } from "@/lib/visualizer/presets";
import type { VisualizerLanguage } from "@/lib/models/VisualizerSolution";
import type { ProblemExampleCase } from "@/lib/visualizer/types";

export interface LanguageTemplate {
  title: string;
  code: string;
  entryFunction: string;
  examples: ProblemExampleCase[];
}

const JS_LEETCODE_TEMPLATES: Record<string, { title: string; code: string; entry: string }> = {
  "reverse-linked-list": {
    title: "Iterative Pointer Reversal (LeetCode JS)",
    entry: "reverseList",
    code: `var reverseList = function(head) {
  let node = null;

  while (head) {
    const temp = head.next;
    head.next = node;
    node = head;
    head = temp;
  }

  return node;
};`,
  },
  "merge-two-sorted-lists": {
    title: "Dummy Node Merge (LeetCode JS)",
    entry: "mergeTwoLists",
    code: `var mergeTwoLists = function(list1, list2) {
  const dummy = new ListNode(0);
  let tail = dummy;

  while (list1 && list2) {
    if (list1.val <= list2.val) {
      tail.next = list1;
      list1 = list1.next;
    } else {
      tail.next = list2;
      list2 = list2.next;
    }
    tail = tail.next;
  }

  tail.next = list1 || list2;
  return dummy.next;
};`,
  },
  "maximum-depth-of-binary-tree": {
    title: "Recursive DFS (LeetCode JS)",
    entry: "maxDepth",
    code: `var maxDepth = function(root) {
  if (!root) {
    return 0;
  }
  const left = maxDepth(root.left);
  const right = maxDepth(root.right);
  return 1 + Math.max(left, right);
};`,
  },
  "number-of-islands": {
    title: "DFS Flood Fill (LeetCode JS)",
    entry: "numIslands",
    code: `var numIslands = function(grid) {
  const rows = grid.length;
  const cols = grid[0].length;
  let count = 0;

  function dfs(r, c) {
    if (r < 0 || c < 0 || r >= rows || c >= cols || grid[r][c] !== "1") {
      return;
    }
    grid[r][c] = "0";
    dfs(r + 1, c);
    dfs(r - 1, c);
    dfs(r, c + 1);
    dfs(r, c - 1);
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (grid[r][c] === "1") {
        count++;
        dfs(r, c);
      }
    }
  }

  return count;
};`,
  },
};

const PYTHON_TEMPLATES: Record<string, { title: string; code: string; entry: string }> = {
  "reverse-linked-list": {
    title: "Iterative Pointer Reversal (Python)",
    entry: "reverseList",
    code: `class Solution:
    def reverseList(self, head):
        node = None

        while head:
            temp = head.next
            head.next = node
            node = head
            head = temp

        return node`,
  },
  "contains-duplicate": {
    title: "HashSet O(n) (Python)",
    entry: "containsDuplicate",
    code: `class Solution:
    def containsDuplicate(self, nums: List[int]) -> bool:
        seen = set()
        for num in nums:
            if num in seen:
                return True
            seen.add(num)
        return False`,
  },
  "two-sum": {
    title: "One-Pass HashMap (Python)",
    entry: "twoSum",
    code: `class Solution:
    def twoSum(self, nums: List[int], target: int) -> List[int]:
        seen = {}
        for i, num in enumerate(nums):
            needed = target - num
            if needed in seen:
                return [seen[needed], i]
            seen[num] = i
        return []`,
  },
  "valid-parentheses": {
    title: "Stack (Python)",
    entry: "isValid",
    code: `class Solution:
    def isValid(self, s: str) -> bool:
        stack = []
        pairs = {")": "(", "]": "[", "}": "{"}
        for ch in s:
            if ch in pairs:
                if not stack or stack[-1] != pairs[ch]:
                    return False
                stack.pop()
            else:
                stack.append(ch)
        return len(stack) == 0`,
  },
  "binary-search": {
    title: "Binary Search (Python)",
    entry: "search",
    code: `class Solution:
    def search(self, nums: List[int], target: int) -> int:
        left, right = 0, len(nums) - 1
        while left <= right:
            mid = (left + right) // 2
            if nums[mid] == target:
                return mid
            elif nums[mid] < target:
                left = mid + 1
            else:
                right = mid - 1
        return -1`,
  },
  "maximum-depth-of-binary-tree": {
    title: "Recursive DFS (Python)",
    entry: "maxDepth",
    code: `class Solution:
    def maxDepth(self, root) -> int:
        if not root:
            return 0
        return 1 + max(self.maxDepth(root.left), self.maxDepth(root.right))`,
  },
  "merge-two-sorted-lists": {
    title: "Dummy Node Merge (Python)",
    entry: "mergeTwoLists",
    code: `class Solution:
    def mergeTwoLists(self, list1, list2):
        dummy = ListNode(0)
        tail = dummy
        while list1 and list2:
            if list1.val <= list2.val:
                tail.next = list1
                list1 = list1.next
            else:
                tail.next = list2
                list2 = list2.next
            tail = tail.next
        tail.next = list1 or list2
        return dummy.next`,
  },
  "number-of-islands": {
    title: "DFS Flood Fill (Python)",
    entry: "numIslands",
    code: `class Solution:
    def numIslands(self, grid: List[List[str]]) -> int:
        rows, cols = len(grid), len(grid[0])
        count = 0

        def dfs(r, c):
            if r < 0 or c < 0 or r >= rows or c >= cols or grid[r][c] != "1":
                return
            grid[r][c] = "0"
            dfs(r + 1, c)
            dfs(r - 1, c)
            dfs(r, c + 1)
            dfs(r, c - 1)

        for r in range(rows):
            for c in range(cols):
                if grid[r][c] == "1":
                    count += 1
                    dfs(r, c)
        return count`,
  },
};

const C_TEMPLATES: Record<string, { title: string; code: string; entry: string }> = {
  "reverse-linked-list": {
    title: "Iterative Pointer Reversal (C)",
    entry: "reverseList",
    code: `struct ListNode* reverseList(struct ListNode* head) {
    struct ListNode* node = NULL;

    while (head != NULL) {
        struct ListNode* temp = head->next;
        head->next = node;
        node = head;
        head = temp;
    }

    return node;
}`,
  },
  "two-sum": {
    title: "Two Sum O(n²) (C)",
    entry: "twoSum",
    code: `int* twoSum(int* nums, int numsSize, int target, int* returnSize) {
    int* result = (int*)malloc(2 * sizeof(int));
    *returnSize = 2;

    for (int i = 0; i < numsSize; i++) {
        for (int j = i + 1; j < numsSize; j++) {
            if (nums[i] + nums[j] == target) {
                result[0] = i;
                result[1] = j;
                return result;
            }
        }
    }

    *returnSize = 0;
    return NULL;
}`,
  },
  "valid-parentheses": {
    title: "Array Stack (C)",
    entry: "isValid",
    code: `bool isValid(char* s) {
    int n = strlen(s);
    char stack[256];
    int top = -1;

    for (int i = 0; i < n; i++) {
        char ch = s[i];
        if (ch == '(' || ch == '[' || ch == '{') {
            top++;
            stack[top] = ch;
        } else {
            if (top < 0) return false;
            char open = stack[top];
            top--;
            if ((ch == ')' && open != '(') ||
                (ch == ']' && open != '[') ||
                (ch == '}' && open != '{')) {
                return false;
            }
        }
    }

    return top == -1;
}`,
  },
  "binary-search": {
    title: "Binary Search (C)",
    entry: "search",
    code: `int search(int* nums, int numsSize, int target) {
    int left = 0;
    int right = numsSize - 1;

    while (left <= right) {
        int mid = left + (right - left) / 2;
        if (nums[mid] == target) {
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
  },
  "maximum-depth-of-binary-tree": {
    title: "Recursive DFS (C)",
    entry: "maxDepth",
    code: `int maxDepth(struct TreeNode* root) {
    if (root == NULL) {
        return 0;
    }
    int left = maxDepth(root->left);
    int right = maxDepth(root->right);
    return 1 + (left > right ? left : right);
}`,
  },
  "merge-two-sorted-lists": {
    title: "Dummy Node Merge (C)",
    entry: "mergeTwoLists",
    code: `struct ListNode* mergeTwoLists(struct ListNode* list1, struct ListNode* list2) {
    struct ListNode dummy;
    dummy.next = NULL;
    struct ListNode* tail = &dummy;

    while (list1 != NULL && list2 != NULL) {
        if (list1->val <= list2->val) {
            tail->next = list1;
            list1 = list1->next;
        } else {
            tail->next = list2;
            list2 = list2->next;
        }
        tail = tail->next;
    }

    tail->next = (list1 != NULL) ? list1 : list2;
    return dummy.next;
}`,
  },
  "number-of-islands": {
    title: "DFS Flood Fill (C)",
    entry: "numIslands",
    code: `void dfs(char** grid, int rows, int cols, int r, int c) {
    if (r < 0 || c < 0 || r >= rows || c >= cols || grid[r][c] != '1') {
        return;
    }
    grid[r][c] = '0';
    dfs(grid, rows, cols, r + 1, c);
    dfs(grid, rows, cols, r - 1, c);
    dfs(grid, rows, cols, r, c + 1);
    dfs(grid, rows, cols, r, c - 1);
}

int numIslands(char** grid, int gridSize, int* gridColSize) {
    int count = 0;
    int cols = gridColSize[0];
    for (int r = 0; r < gridSize; r++) {
        for (int c = 0; c < cols; c++) {
            if (grid[r][c] == '1') {
                count++;
                dfs(grid, gridSize, cols, r, c);
            }
        }
    }
    return count;
}`,
  },
  "contains-duplicate": {
    title: "Nested Scan O(n²) (C)",
    entry: "containsDuplicate",
    code: `bool containsDuplicate(int* nums, int numsSize) {
    for (int i = 0; i < numsSize; i++) {
        for (int j = i + 1; j < numsSize; j++) {
            if (nums[i] == nums[j]) {
                return true;
            }
        }
    }
    return false;
}`,
  },
};

export function getTemplateForProblemLanguage(
  slug: string,
  language: VisualizerLanguage,
  problemTitle?: string
): LanguageTemplate {
  const key = slug.toLowerCase();
  const sig = getProblemSignature(key);
  const jsPreset = getPresetForSlug(key, problemTitle);
  const examples = sig?.examples ?? jsPreset.examples;
  const fallbackFn = sig?.entryFunction ?? jsPreset.entryFunction;

  if (language === "python") {
    const t = PYTHON_TEMPLATES[key];
    if (t) return { title: t.title, code: t.code, entryFunction: t.entry, examples };
    return {
      title: `${problemTitle || slug} (Python)`,
      entryFunction: fallbackFn,
      code: `class Solution:\n    def ${fallbackFn}(self, nums):\n        return nums\n`,
      examples,
    };
  }

  if (language === "c") {
    const t = C_TEMPLATES[key];
    if (t) return { title: t.title, code: t.code, entryFunction: t.entry, examples };
    return {
      title: `${problemTitle || slug} (C)`,
      entryFunction: fallbackFn,
      code: `int ${fallbackFn}(int* nums, int numsSize) {\n    return numsSize;\n}\n`,
      examples,
    };
  }

  const jsLeet = JS_LEETCODE_TEMPLATES[key];
  if (jsLeet) {
    return {
      title: jsLeet.title,
      code: jsLeet.code,
      entryFunction: jsLeet.entry,
      examples,
    };
  }

  return {
    title: jsPreset.title,
    code: jsPreset.code,
    entryFunction: jsPreset.entryFunction,
    examples,
  };
}
