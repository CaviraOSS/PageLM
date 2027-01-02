import { clampNum, fmtNum } from './math-ast.ts';
import type {
  SimulationEvaluation,
  SimulationModuleMeta,
  SimulationParams,
  SimulationReadout,
} from './types.ts';

export type SortFrame = {
  values: number[];
  comparing: number[];
  swapping: number[];
  pivot: number | null;
  sortedFrom: number;
  comparisons: number;
  writes: number;
  caption: string;
};

export type CsSortingPayload = {
  kind: 'cs-sorting';
  algorithm: 'quicksort' | 'mergesort' | 'heapsort';
  frame: SortFrame;
  complexity: { best: string; avg: string; worst: string; space: string };
};

export type TreeVisualNode = {
  key: number;
  x: number;
  y: number;
  height: number;
  balance: number;
  leftKey: number | null;
  rightKey: number | null;
  visitRank: number | null;
  isCurrent: boolean;
};

export type CsTreesPayload = {
  kind: 'cs-trees';
  mode: 'avl' | 'bst';
  traversal: 'inorder' | 'preorder' | 'postorder' | 'levelorder';
  nodes: TreeVisualNode[];
  edges: { from: number; to: number; x1: number; y1: number; x2: number; y2: number }[];
  orderSequence: number[];
  activeVisitIndex: number;
  treeHeight: number;
  rotations: string[];
};

export type GraphNodeDef = { id: string; x: number; y: number };
export type GraphEdgeDef = { u: string; v: string; weight: number };

export type DijkstraStep = {
  current: string | null;
  visited: string[];
  activeEdge: [string, string] | null;
  dist: Record<string, number>;
  prev: Record<string, string | null>;
  caption: string;
};

export type CsDijkstraPayload = {
  kind: 'cs-dijkstra';
  source: string;
  target: string;
  nodes: GraphNodeDef[];
  edges: GraphEdgeDef[];
  step: DijkstraStep;
  shortestPath: string[];
  shortestCost: number | null;
};

export type CsStructuresPayload = {
  kind: 'cs-structures';
  structure: 'stack' | 'queue' | 'hash-chaining' | 'hash-probing';
  capacity: number;
  linearItems: { value: number; label: string; highlight: boolean }[];
  buckets: { index: number; entries: number[]; probed: boolean }[];
  loadFactor: number;
  collisions: number;
  lastOpCaption: string;
};

export const CS_MODULES: SimulationModuleMeta[] = [
  {
    id: 'cs-sorting',
    domain: 'cs',
    title: 'Animated Sorting Algorithms',
    subtitle: 'Deterministic step-by-step execution traces for Quicksort, Mergesort & Heapsort',
    equations: [
      'Quicksort: E[T(n)] = Θ(n log n),  worst O(n²)',
      'Mergesort & Heapsort: T(n) = Θ(n log n) worst-case guaranteed',
    ],
    playback: { kind: 'discrete', totalStepsFallback: 40 },
    keywords: ['sorting', 'quicksort', 'mergesort', 'heapsort', 'algorithm', 'partition', 'heap', 'complexity'],
    params: [
      {
        kind: 'select',
        key: 'algorithm',
        label: 'Sorting algorithm',
        defaultValue: 'quicksort',
        options: [
          { value: 'quicksort', label: 'Quicksort (In-place Lomuto Partition)' },
          { value: 'mergesort', label: 'Mergesort (Divide-and-Conquer Merge)' },
          { value: 'heapsort', label: 'Heapsort (Binary Max-Heap Sift)' },
        ],
      },
      {
        kind: 'select',
        key: 'distribution',
        label: 'Input distribution',
        defaultValue: 'random',
        options: [
          { value: 'random', label: 'Seeded pseudo-random permutation' },
          { value: 'reversed', label: 'Strictly descending (reversed)' },
          { value: 'nearly-sorted', label: 'Nearly sorted (local inversions)' },
          { value: 'few-unique', label: 'Duplicates / few unique keys' },
        ],
      },
      { kind: 'slider', key: 'size', label: 'Array size N', min: 8, max: 24, step: 2, defaultValue: 14 },
    ],
    presets: [
      { id: 'qs-rand', label: 'Quicksort Partitioning', description: 'Pivot partitioning divides unsorted range around final pivot rank', params: { algorithm: 'quicksort', distribution: 'random', size: 14 } },
      { id: 'ms-rev', label: 'Mergesort on Reversed', description: 'Guaranteed Θ(n log n) merges regardless of initial inversion count', params: { algorithm: 'mergesort', distribution: 'reversed', size: 14 } },
      { id: 'hs-heap', label: 'Heapsort Max-Heapify', description: 'O(n) bottom-up heap construction followed by n·log(n) extract-max', params: { algorithm: 'heapsort', distribution: 'random', size: 16 } },
    ],
  },
  {
    id: 'cs-trees',
    domain: 'cs',
    title: 'BST & Self-Balancing AVL Trees',
    subtitle: 'Exact LL/RR/LR/RL AVL rotations, balance factors & step-by-step DFS/BFS traversals',
    equations: [
      'AVL Invariant: |bf(v)| = |height(L) − height(R)| ≤ 1  ⇒  h ≤ 1.44·log₂(n)',
      'In-order DFS visits keys in monotonically non-decreasing order',
    ],
    playback: { kind: 'discrete', totalStepsFallback: 11 },
    keywords: ['tree', 'bst', 'avl', 'binary search tree', 'rotation', 'traversal', 'inorder', 'bfs', 'dfs'],
    params: [
      {
        kind: 'select',
        key: 'mode',
        label: 'Tree invariant',
        defaultValue: 'avl',
        options: [
          { value: 'avl', label: 'Self-Balancing AVL Tree (Rotations On)' },
          { value: 'bst', label: 'Unbalanced Standard BST (No Rotations)' },
        ],
      },
      {
        kind: 'select',
        key: 'dataset',
        label: 'Insertion key sequence',
        defaultValue: 'ascending',
        options: [
          { value: 'ascending', label: 'Ascending [10, 20, 30, 40, 50, 60, 70]' },
          { value: 'zigzag', label: 'LR / RL Zig-Zag [50, 20, 70, 10, 35, 30, 40, 65, 80]' },
          { value: 'balanced', label: 'Balanced Median-First [40, 20, 60, 10, 30, 50, 70]' },
        ],
      },
      {
        kind: 'select',
        key: 'traversal',
        label: 'Traversal walk',
        defaultValue: 'inorder',
        options: [
          { value: 'inorder', label: 'In-Order (Left → Root → Right)' },
          { value: 'preorder', label: 'Pre-Order (Root → Left → Right)' },
          { value: 'postorder', label: 'Post-Order (Left → Right → Root)' },
          { value: 'levelorder', label: 'Level-Order (Breadth-First Queue)' },
        ],
      },
      { kind: 'slider', key: 'insertCount', label: 'Inserted keys count', min: 3, max: 9, step: 1, defaultValue: 7 },
    ],
    presets: [
      { id: 'avl-rebalance', label: 'AVL vs Degenerate Skew', description: 'Ascending keys trigger RR left-rotations keeping height = 3 instead of 7', params: { mode: 'avl', dataset: 'ascending', traversal: 'inorder', insertCount: 7 } },
      { id: 'bst-skew', label: 'Degenerate O(n) BST Skew', description: 'Same ascending sequence without rotations degrades to a linked list', params: { mode: 'bst', dataset: 'ascending', traversal: 'preorder', insertCount: 7 } },
      { id: 'avl-double', label: 'AVL Double LR/RL Rotations', description: 'Zig-zag insertions trigger Left-Right double rotation', params: { mode: 'avl', dataset: 'zigzag', traversal: 'levelorder', insertCount: 9 } },
    ],
  },
  {
    id: 'cs-dijkstra',
    domain: 'cs',
    title: 'Dijkstra Shortest-Path Network',
    subtitle: 'Greedy min-priority-queue edge relaxation & optimal routing tree reconstruction',
    equations: [
      'Relax(u, v, w):  if dist[u] + w(u, v) < dist[v]  then  dist[v] ← dist[u] + w(u, v)',
      'Complexity: O((|V| + |E|) · log |V|) with binary min-heap',
    ],
    playback: { kind: 'discrete', totalStepsFallback: 18 },
    keywords: ['dijkstra', 'graph', 'shortest path', 'routing', 'network', 'priority queue', 'greedy'],
    params: [
      {
        kind: 'select',
        key: 'source',
        label: 'Source router S',
        defaultValue: 'A',
        options: ['A', 'B', 'C', 'D'].map(v => ({ value: v, label: `Node ${v}` })),
      },
      {
        kind: 'select',
        key: 'target',
        label: 'Destination router T',
        defaultValue: 'H',
        options: ['E', 'F', 'G', 'H'].map(v => ({ value: v, label: `Node ${v}` })),
      },
      { kind: 'slider', key: 'corePenalty', label: 'Core link (C–F) congestion', min: 1, max: 16, step: 1, defaultValue: 3 },
    ],
    presets: [
      { id: 'fast-core', label: 'Fast Core Backbone', description: 'Low C–F weight routes traffic directly across central backbone', params: { source: 'A', target: 'H', corePenalty: 2 } },
      { id: 'congested-reroute', label: 'Congestion Rerouting', description: 'High C–F penalty detours optimal shortest path around lower perimeter', params: { source: 'A', target: 'H', corePenalty: 13 } },
      { id: 'cross-diagonal', label: 'Cross-Mesh B → G', description: 'Multi-hop tie-breaking across interior mesh nodes', params: { source: 'B', target: 'G', corePenalty: 5 } },
    ],
  },
  {
    id: 'cs-structures',
    domain: 'cs',
    title: 'Stack, Queue & Hash-Table Visualizer',
    subtitle: 'LIFO/FIFO pointer semantics, modular hashing h(k) = k mod m, chaining & linear probing',
    equations: [
      'Load factor α = n / m,   h(k) = k mod m',
      'Linear probing: h_i(k) = (h(k) + i) mod m',
    ],
    playback: { kind: 'discrete', totalStepsFallback: 10 },
    keywords: ['stack', 'queue', 'hash table', 'lifo', 'fifo', 'collision', 'chaining', 'linear probing', 'data structure'],
    params: [
      {
        kind: 'select',
        key: 'structure',
        label: 'Data structure',
        defaultValue: 'hash-probing',
        options: [
          { value: 'stack', label: 'Stack (LIFO Push / Pop)' },
          { value: 'queue', label: 'Queue (FIFO Enqueue / Dequeue)' },
          { value: 'hash-chaining', label: 'Hash Table (Separate Chaining)' },
          { value: 'hash-probing', label: 'Hash Table (Open Addressing · Linear Probing)' },
        ],
      },
      { kind: 'slider', key: 'capacity', label: 'Table buckets m', min: 5, max: 13, step: 2, defaultValue: 7 },
      {
        kind: 'select',
        key: 'workload',
        label: 'Operation workload',
        defaultValue: 'clustered',
        options: [
          { value: 'clustered', label: 'Primary clustering keys [14, 21, 28, 9, 16, 23, 5]' },
          { value: 'uniform', label: 'Well-dispersed keys [12, 25, 31, 18, 40, 47, 53]' },
        ],
      },
    ],
    presets: [
      { id: 'probing-cluster', label: 'Linear Probing Clustering', description: 'Multiples of 7 collide at bucket 0 and form a contiguous probe cluster', params: { structure: 'hash-probing', capacity: 7, workload: 'clustered' } },
      { id: 'chaining-buckets', label: 'Separate Chaining Lists', description: 'Colliding keys append to bucket linked lists with α > 0.8', params: { structure: 'hash-chaining', capacity: 7, workload: 'clustered' } },
      { id: 'stack-lifo', label: 'Stack LIFO Call Frames', description: 'Push/pop sequence demonstrating Last-In First-Out discipline', params: { structure: 'stack', capacity: 7, workload: 'uniform' } },
      { id: 'queue-fifo', label: 'Queue FIFO Buffer', description: 'Enqueue/dequeue head-to-tail circular scheduling', params: { structure: 'queue', capacity: 7, workload: 'uniform' } },
    ],
  },
];

function buildInitialArray(n: number, dist: string): number[] {
  const arr: number[] = [];
  if (dist === 'reversed') {
    for (let i = 0; i < n; i++) arr.push(Math.round(((n - i) / n) * 90 + 8));
    return arr;
  }
  if (dist === 'nearly-sorted') {
    for (let i = 0; i < n; i++) arr.push(Math.round(((i + 1) / n) * 88 + 8));
    for (let i = 1; i < n - 1; i += 3) {
      const tmp = arr[i];
      arr[i] = arr[i + 1];
      arr[i + 1] = tmp;
    }
    return arr;
  }
  if (dist === 'few-unique') {
    const levels = [18, 36, 54, 72, 90];
    let seed = 42;
    for (let i = 0; i < n; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      arr.push(levels[seed % levels.length]);
    }
    return arr;
  }
  let seed = 1337 + n * 17;
  for (let i = 0; i < n; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    arr.push(10 + (seed % 88));
  }
  return arr;
}

function generateSortTrace(alg: CsSortingPayload['algorithm'], initial: number[]): SortFrame[] {
  const a = [...initial];
  const frames: SortFrame[] = [];
  let comparisons = 0;
  let writes = 0;

  const push = (comparing: number[], swapping: number[], pivot: number | null, sortedFrom: number, caption: string) => {
    frames.push({
      values: [...a],
      comparing,
      swapping,
      pivot,
      sortedFrom,
      comparisons,
      writes,
      caption,
    });
  };

  push([], [], null, a.length, `Initial array (N = ${a.length})`);

  if (alg === 'quicksort') {
    const qs = (lo: number, hi: number) => {
      if (lo >= hi) return;
      const pivotVal = a[hi];
      let i = lo;
      push([], [], hi, a.length, `Partition [${lo}..${hi}] around pivot ${pivotVal}`);
      for (let j = lo; j < hi; j++) {
        comparisons++;
        push([j, hi], [], hi, a.length, `Compare a[${j}]=${a[j]} with pivot ${pivotVal}`);
        if (a[j] <= pivotVal) {
          if (i !== j) {
            const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
            writes += 2;
            push([j, hi], [i, j], hi, a.length, `Swap ${a[i]} into ≤-partition at index ${i}`);
          }
          i++;
        }
      }
      if (i !== hi) {
        const tmp = a[i]; a[i] = a[hi]; a[hi] = tmp;
        writes += 2;
      }
      push([], [i], i, a.length, `Pivot ${pivotVal} locked at final rank ${i}`);
      qs(lo, i - 1);
      qs(i + 1, hi);
    };
    qs(0, a.length - 1);
  } else if (alg === 'mergesort') {
    const aux = [...a];
    const ms = (lo: number, hi: number) => {
      if (lo >= hi) return;
      const mid = (lo + hi) >> 1;
      ms(lo, mid);
      ms(mid + 1, hi);
      for (let k = lo; k <= hi; k++) aux[k] = a[k];
      let i = lo, j = mid + 1;
      for (let k = lo; k <= hi; k++) {
        if (i > mid) {
          a[k] = aux[j++]; writes++;
        } else if (j > hi) {
          a[k] = aux[i++]; writes++;
        } else {
          comparisons++;
          if (aux[j] < aux[i]) {
            a[k] = aux[j++]; writes++;
          } else {
            a[k] = aux[i++]; writes++;
          }
        }
        push([Math.min(hi, i), Math.min(hi, j)], [k], mid, a.length, `Merge [${lo}..${mid}] and [${mid + 1}..${hi}] → pos ${k}`);
      }
    };
    ms(0, a.length - 1);
  } else {
    const n = a.length;
    const siftDown = (idx: number, end: number) => {
      let root = idx;
      while (root * 2 + 1 <= end) {
        const child = root * 2 + 1;
        let swapIdx = root;
        comparisons++;
        if (a[swapIdx] < a[child]) swapIdx = child;
        if (child + 1 <= end) {
          comparisons++;
          if (a[swapIdx] < a[child + 1]) swapIdx = child + 1;
        }
        if (swapIdx === root) return;
        const tmp = a[root]; a[root] = a[swapIdx]; a[swapIdx] = tmp;
        writes += 2;
        push([root, swapIdx], [root, swapIdx], null, end + 1, `Max-heap siftDown: swap ${a[root]} and ${a[swapIdx]}`);
        root = swapIdx;
      }
    };
    for (let start = Math.floor((n - 2) / 2); start >= 0; start--) {
      siftDown(start, n - 1);
    }
    for (let end = n - 1; end > 0; end--) {
      const tmp = a[end]; a[end] = a[0]; a[0] = tmp;
      writes += 2;
      push([], [0, end], null, end, `Extract max ${a[end]} to sorted suffix [${end}]`);
      siftDown(0, end - 1);
    }
  }

  push([], [], null, 0, `Sorted! Total: ${comparisons} comparisons, ${writes} array writes.`);
  return frames;
}

export function evaluateCsSorting(params: SimulationParams, stepIndex: number): SimulationEvaluation<CsSortingPayload> {
  const rawAlg = String(params.algorithm ?? 'quicksort');
  const algorithm: CsSortingPayload['algorithm'] =
    rawAlg === 'mergesort' || rawAlg === 'heapsort' ? rawAlg : 'quicksort';
  const dist = String(params.distribution ?? 'random');
  const size = Math.round(clampNum(params.size, 8, 24, 14));

  const trace = generateSortTrace(algorithm, buildInitialArray(size, dist));
  const clampedStep = Math.max(0, Math.min(trace.length - 1, Math.round(stepIndex)));
  const frame = trace[clampedStep];

  const complexity = algorithm === 'quicksort'
    ? { best: 'Θ(n log n)', avg: 'Θ(n log n)', worst: 'O(n²)', space: 'O(log n)' }
    : algorithm === 'mergesort'
      ? { best: 'Θ(n log n)', avg: 'Θ(n log n)', worst: 'Θ(n log n)', space: 'O(n)' }
      : { best: 'Θ(n log n)', avg: 'Θ(n log n)', worst: 'Θ(n log n)', space: 'O(1)' };

  const readouts: SimulationReadout[] = [
    { id: 'step', label: 'Execution step', value: `${clampedStep + 1} / ${trace.length}`, tone: 'accent', detail: frame.caption },
    { id: 'cmp', label: 'Comparisons', value: String(frame.comparisons) },
    { id: 'writes', label: 'Array writes', value: String(frame.writes) },
    { id: 'bigO', label: 'Worst / Space', value: `${complexity.worst} · ${complexity.space}`, detail: `Avg ${complexity.avg}` },
  ];

  return {
    moduleId: 'cs-sorting',
    domain: 'cs',
    params,
    timeSec: clampedStep,
    stepIndex: clampedStep,
    totalSteps: trace.length,
    readouts,
    summary: `${algorithm} step ${clampedStep + 1}/${trace.length}: ${frame.caption}`,
    warnings: [],
    payload: {
      kind: 'cs-sorting',
      algorithm,
      frame,
      complexity,
    },
  };
}

type InternalTreeNode = {
  key: number;
  height: number;
  left: InternalTreeNode | null;
  right: InternalTreeNode | null;
};

const hOf = (n: InternalTreeNode | null): number => (n ? n.height : 0);
const bfOf = (n: InternalTreeNode | null): number => (n ? hOf(n.left) - hOf(n.right) : 0);
const fixH = (n: InternalTreeNode) => {
  n.height = 1 + Math.max(hOf(n.left), hOf(n.right));
};

function rotateRight(y: InternalTreeNode): InternalTreeNode {
  const x = y.left!;
  const t2 = x.right;
  x.right = y;
  y.left = t2;
  fixH(y);
  fixH(x);
  return x;
}

function rotateLeft(x: InternalTreeNode): InternalTreeNode {
  const y = x.right!;
  const t2 = y.left;
  y.left = x;
  x.right = t2;
  fixH(x);
  fixH(y);
  return y;
}

function insertTree(root: InternalTreeNode | null, key: number, avl: boolean, rotations: string[]): InternalTreeNode {
  if (!root) return { key, height: 1, left: null, right: null };
  if (key < root.key) root.left = insertTree(root.left, key, avl, rotations);
  else if (key > root.key) root.right = insertTree(root.right, key, avl, rotations);
  else return root;

  fixH(root);
  if (!avl) return root;

  const bf = bfOf(root);
  if (bf > 1 && root.left && key < root.left.key) {
    rotations.push(`LL Right-Rotate(${root.key})`);
    return rotateRight(root);
  }
  if (bf < -1 && root.right && key > root.right.key) {
    rotations.push(`RR Left-Rotate(${root.key})`);
    return rotateLeft(root);
  }
  if (bf > 1 && root.left && key > root.left.key) {
    rotations.push(`LR Double-Rotate(${root.left.key}, ${root.key})`);
    root.left = rotateLeft(root.left);
    return rotateRight(root);
  }
  if (bf < -1 && root.right && key < root.right.key) {
    rotations.push(`RL Double-Rotate(${root.right.key}, ${root.key})`);
    root.right = rotateRight(root.right);
    return rotateLeft(root);
  }
  return root;
}

export function evaluateCsTrees(params: SimulationParams, stepIndex: number): SimulationEvaluation<CsTreesPayload> {
  const mode: 'avl' | 'bst' = params.mode === 'bst' ? 'bst' : 'avl';
  const rawTrav = String(params.traversal ?? 'inorder');
  const traversal: CsTreesPayload['traversal'] =
    rawTrav === 'preorder' || rawTrav === 'postorder' || rawTrav === 'levelorder' ? rawTrav : 'inorder';
  const dataset = String(params.dataset ?? 'ascending');
  const count = Math.round(clampNum(params.insertCount, 3, 9, 7));

  const sequences: Record<string, number[]> = {
    ascending: [10, 20, 30, 40, 50, 60, 70, 80, 90],
    zigzag: [50, 20, 70, 10, 35, 30, 40, 65, 80],
    balanced: [40, 20, 60, 10, 30, 50, 70, 25, 65],
  };
  const keys = (sequences[dataset] ?? sequences.ascending).slice(0, count);

  let root: InternalTreeNode | null = null;
  const rotations: string[] = [];
  for (const k of keys) root = insertTree(root, k, mode === 'avl', rotations);

  const orderSequence: number[] = [];
  const walk = (n: InternalTreeNode | null) => {
    if (!n) return;
    if (traversal === 'preorder') orderSequence.push(n.key);
    walk(n.left);
    if (traversal === 'inorder') orderSequence.push(n.key);
    walk(n.right);
    if (traversal === 'postorder') orderSequence.push(n.key);
  };
  if (traversal === 'levelorder' && root) {
    const q: InternalTreeNode[] = [root];
    while (q.length) {
      const curr = q.shift()!;
      orderSequence.push(curr.key);
      if (curr.left) q.push(curr.left);
      if (curr.right) q.push(curr.right);
    }
  } else {
    walk(root);
  }

  const activeVisitIndex = Math.max(0, Math.min(Math.max(0, orderSequence.length - 1), Math.round(stepIndex)));
  const rankMap = new Map<number, number>();
  orderSequence.slice(0, activeVisitIndex + 1).forEach((k, idx) => rankMap.set(k, idx + 1));

  const nodes: TreeVisualNode[] = [];
  const inorderX = new Map<number, number>();
  let cursor = 0;
  const assignX = (n: InternalTreeNode | null) => {
    if (!n) return;
    assignX(n.left);
    inorderX.set(n.key, cursor++);
    assignX(n.right);
  };
  assignX(root);

  const totalN = Math.max(1, cursor);
  const treeHeight = hOf(root);
  const collect = (n: InternalTreeNode | null, depth: number) => {
    if (!n) return;
    const rankX = inorderX.get(n.key) ?? 0;
    const x = 80 + ((rankX + 0.5) / totalN) * 600;
    const y = 58 + depth * Math.min(62, 310 / Math.max(1, treeHeight));
    nodes.push({
      key: n.key,
      x,
      y,
      height: n.height,
      balance: bfOf(n),
      leftKey: n.left?.key ?? null,
      rightKey: n.right?.key ?? null,
      visitRank: rankMap.get(n.key) ?? null,
      isCurrent: orderSequence[activeVisitIndex] === n.key,
    });
    collect(n.left, depth + 1);
    collect(n.right, depth + 1);
  };
  collect(root, 0);

  const byKey = new Map(nodes.map(n => [n.key, n]));
  const edges: CsTreesPayload['edges'] = [];
  for (const n of nodes) {
    for (const childKey of [n.leftKey, n.rightKey]) {
      if (childKey !== null) {
        const ch = byKey.get(childKey);
        if (ch) edges.push({ from: n.key, to: ch.key, x1: n.x, y1: n.y, x2: ch.x, y2: ch.y });
      }
    }
  }

  const maxBf = nodes.reduce((m, n) => Math.max(m, Math.abs(n.balance)), 0);
  const readouts: SimulationReadout[] = [
    { id: 'height', label: 'Tree height h', value: String(treeHeight), tone: 'accent', detail: `${nodes.length} nodes` },
    { id: 'bf', label: 'Max |balance|', value: String(maxBf), tone: maxBf <= 1 ? 'good' : 'warn', detail: maxBf <= 1 ? 'Height-balanced' : 'Skewed' },
    { id: 'rot', label: 'AVL rotations', value: String(rotations.length), detail: rotations[rotations.length - 1] ?? 'None' },
    { id: 'visit', label: `${traversal} [${activeVisitIndex + 1}/${orderSequence.length}]`, value: String(orderSequence[activeVisitIndex] ?? '—'), detail: orderSequence.join(' → ') },
  ];

  return {
    moduleId: 'cs-trees',
    domain: 'cs',
    params,
    timeSec: activeVisitIndex,
    stepIndex: activeVisitIndex,
    totalSteps: Math.max(1, orderSequence.length),
    readouts,
    summary: `${mode.toUpperCase()} tree of ${nodes.length} keys has height ${treeHeight} (${rotations.length} rotation(s)); ${traversal} order: ${orderSequence.join(' → ')}.`,
    warnings: [],
    payload: {
      kind: 'cs-trees',
      mode,
      traversal,
      nodes,
      edges,
      orderSequence,
      activeVisitIndex,
      treeHeight,
      rotations,
    },
  };
}

export function evaluateCsDijkstra(params: SimulationParams, stepIndex: number): SimulationEvaluation<CsDijkstraPayload> {
  const source = ['A', 'B', 'C', 'D'].includes(String(params.source)) ? String(params.source) : 'A';
  const target = ['E', 'F', 'G', 'H'].includes(String(params.target)) ? String(params.target) : 'H';
  const corePenalty = Math.round(clampNum(params.corePenalty, 1, 16, 3));

  const nodes: GraphNodeDef[] = [
    { id: 'A', x: 95, y: 220 },
    { id: 'B', x: 225, y: 100 },
    { id: 'C', x: 345, y: 220 },
    { id: 'D', x: 225, y: 340 },
    { id: 'E', x: 470, y: 100 },
    { id: 'F', x: 495, y: 220 },
    { id: 'G', x: 470, y: 340 },
    { id: 'H', x: 660, y: 220 },
  ];

  const edges: GraphEdgeDef[] = [
    { u: 'A', v: 'B', weight: 4 },
    { u: 'A', v: 'C', weight: 6 },
    { u: 'A', v: 'D', weight: 3 },
    { u: 'B', v: 'C', weight: 2 },
    { u: 'B', v: 'E', weight: 6 },
    { u: 'C', v: 'D', weight: 4 },
    { u: 'C', v: 'E', weight: 5 },
    { u: 'C', v: 'F', weight: corePenalty },
    { u: 'D', v: 'G', weight: 6 },
    { u: 'E', v: 'F', weight: 2 },
    { u: 'E', v: 'H', weight: 5 },
    { u: 'F', v: 'G', weight: 3 },
    { u: 'F', v: 'H', weight: 4 },
    { u: 'G', v: 'H', weight: 5 },
  ];

  const adj = new Map<string, { to: string; w: number }[]>();
  for (const n of nodes) adj.set(n.id, []);
  for (const e of edges) {
    adj.get(e.u)!.push({ to: e.v, w: e.weight });
    adj.get(e.v)!.push({ to: e.u, w: e.weight });
  }

  const dist: Record<string, number> = {};
  const prev: Record<string, string | null> = {};
  for (const n of nodes) {
    dist[n.id] = Infinity;
    prev[n.id] = null;
  }
  dist[source] = 0;

  const visited = new Set<string>();
  const steps: DijkstraStep[] = [
    { current: source, visited: [], activeEdge: null, dist: { ...dist }, prev: { ...prev }, caption: `Initialize dist[${source}] = 0, all others = ∞` },
  ];

  while (visited.size < nodes.length) {
    let best: string | null = null;
    let bestD = Infinity;
    for (const n of nodes) {
      if (!visited.has(n.id) && dist[n.id] < bestD) {
        bestD = dist[n.id];
        best = n.id;
      }
    }
    if (!best) break;
    visited.add(best);
    steps.push({
      current: best,
      visited: [...visited],
      activeEdge: null,
      dist: { ...dist },
      prev: { ...prev },
      caption: `Settle min-heap head ${best} (dist = ${bestD})`,
    });

    for (const nb of adj.get(best)!) {
      if (visited.has(nb.to)) continue;
      const cand = dist[best] + nb.w;
      const improved = cand < dist[nb.to];
      if (improved) {
        dist[nb.to] = cand;
        prev[nb.to] = best;
      }
      steps.push({
        current: best,
        visited: [...visited],
        activeEdge: [best, nb.to],
        dist: { ...dist },
        prev: { ...prev },
        caption: improved
          ? `Relax (${best}→${nb.to}, w=${nb.w}): update dist[${nb.to}] = ${cand}`
          : `Inspect (${best}→${nb.to}, w=${nb.w}): keep dist[${nb.to}] = ${dist[nb.to]}`,
      });
    }
  }

  const clampedStep = Math.max(0, Math.min(steps.length - 1, Math.round(stepIndex)));
  const activeStep = steps[clampedStep];

  const shortestPath: string[] = [];
  let cur: string | null = target;
  if (Number.isFinite(dist[target])) {
    while (cur) {
      shortestPath.unshift(cur);
      cur = prev[cur];
    }
  }
  const shortestCost = Number.isFinite(dist[target]) ? dist[target] : null;

  const readouts: SimulationReadout[] = [
    { id: 'cost', label: `Shortest ${source} → ${target}`, value: shortestCost !== null ? String(shortestCost) : '∞', tone: 'accent', detail: shortestPath.join(' → ') },
    { id: 'step', label: 'Relaxation step', value: `${clampedStep + 1} / ${steps.length}`, detail: activeStep.caption },
    { id: 'settled', label: 'Settled vertices', value: `${activeStep.visited.length} / ${nodes.length}` },
    { id: 'hops', label: 'Optimal hop count', value: String(Math.max(0, shortestPath.length - 1)), unit: 'hops' },
  ];

  return {
    moduleId: 'cs-dijkstra',
    domain: 'cs',
    params,
    timeSec: clampedStep,
    stepIndex: clampedStep,
    totalSteps: steps.length,
    readouts,
    summary: `Dijkstra ${source} → ${target}: optimal path ${shortestPath.join(' → ')} has total cost ${shortestCost}.`,
    warnings: [],
    payload: {
      kind: 'cs-dijkstra',
      source,
      target,
      nodes,
      edges,
      step: activeStep,
      shortestPath,
      shortestCost,
    },
  };
}

export function evaluateCsStructures(params: SimulationParams, stepIndex: number): SimulationEvaluation<CsStructuresPayload> {
  const rawSt = String(params.structure ?? 'hash-probing');
  const structure: CsStructuresPayload['structure'] =
    rawSt === 'stack' || rawSt === 'queue' || rawSt === 'hash-chaining' ? rawSt : 'hash-probing';
  const m = Math.round(clampNum(params.capacity, 5, 13, 7));
  const workload = String(params.workload ?? 'clustered');
  const keys = workload === 'uniform' ? [12, 25, 31, 18, 40, 47, 53] : [14, 21, 28, 9, 16, 23, 5];

  if (structure === 'stack' || structure === 'queue') {
    const ops: { type: 'in' | 'out'; val?: number }[] = [
      { type: 'in', val: keys[0] },
      { type: 'in', val: keys[1] },
      { type: 'in', val: keys[2] },
      { type: 'out' },
      { type: 'in', val: keys[3] },
      { type: 'in', val: keys[4] },
      { type: 'out' },
      { type: 'in', val: keys[5] },
    ];
    const clamped = Math.max(0, Math.min(ops.length - 1, Math.round(stepIndex)));
    const arr: number[] = [];
    let caption = '';
    for (let i = 0; i <= clamped; i++) {
      const op = ops[i];
      if (op.type === 'in' && op.val !== undefined) {
        arr.push(op.val);
        caption = structure === 'stack' ? `push(${op.val}) onto TOP` : `enqueue(${op.val}) at TAIL`;
      } else {
        const removed = structure === 'stack' ? arr.pop() : arr.shift();
        caption = structure === 'stack' ? `pop() → ${removed} from TOP` : `dequeue() → ${removed} from HEAD`;
      }
    }
    const linearItems = arr.map((value, idx) => ({
      value,
      label: idx === 0 && idx === arr.length - 1
        ? (structure === 'stack' ? 'BASE/TOP' : 'HEAD/TAIL')
        : idx === 0
          ? (structure === 'stack' ? 'BASE' : 'HEAD')
          : idx === arr.length - 1
            ? (structure === 'stack' ? 'TOP' : 'TAIL')
            : `[${idx}]`,
      highlight: structure === 'stack' ? idx === arr.length - 1 : idx === 0 || idx === arr.length - 1,
    }));

    return {
      moduleId: 'cs-structures',
      domain: 'cs',
      params,
      timeSec: clamped,
      stepIndex: clamped,
      totalSteps: ops.length,
      readouts: [
        { id: 'op', label: 'Operation', value: caption, tone: 'accent' },
        { id: 'len', label: 'Size n', value: String(arr.length), detail: structure === 'stack' ? 'LIFO discipline' : 'FIFO discipline' },
        { id: 'peek', label: structure === 'stack' ? 'Top element' : 'Front element', value: String(structure === 'stack' ? arr[arr.length - 1] ?? '—' : arr[0] ?? '—') },
        { id: 'bigO', label: 'Time per op', value: 'O(1)', tone: 'good' },
      ],
      summary: `${structure.toUpperCase()} step ${clamped + 1}/${ops.length}: ${caption} (active size = ${arr.length}).`,
      warnings: [],
      payload: {
        kind: 'cs-structures',
        structure,
        capacity: m,
        linearItems,
        buckets: [],
        loadFactor: arr.length / m,
        collisions: 0,
        lastOpCaption: caption,
      },
    };
  }

  const maxSteps = Math.min(keys.length, m);
  const clamped = Math.max(0, Math.min(maxSteps - 1, Math.round(stepIndex)));
  const buckets: CsStructuresPayload['buckets'] = Array.from({ length: m }, (_, index) => ({
    index,
    entries: [],
    probed: false,
  }));

  let collisions = 0;
  let lastCaption = '';
  for (let i = 0; i <= clamped; i++) {
    for (const b of buckets) b.probed = false;
    const k = keys[i];
    const h0 = ((k % m) + m) % m;
    if (structure === 'hash-chaining') {
      if (buckets[h0].entries.length > 0) collisions++;
      buckets[h0].entries.push(k);
      buckets[h0].probed = true;
      lastCaption = `insert(${k}): h(${k}) = ${k} mod ${m} = ${h0} (chain len ${buckets[h0].entries.length})`;
    } else {
      let probes = 0;
      let slot = h0;
      while (buckets[slot].entries.length > 0 && probes < m) {
        buckets[slot].probed = true;
        collisions++;
        probes++;
        slot = (h0 + probes) % m;
      }
      if (probes < m) {
        buckets[slot].entries.push(k);
        buckets[slot].probed = true;
      }
      lastCaption = probes === 0
        ? `insert(${k}): h(${k}) = ${h0} (direct hit, 0 collisions)`
        : `insert(${k}): h(${k}) = ${h0} collided → linear probed +${probes} to slot ${slot}`;
    }
  }

  const inserted = clamped + 1;
  const loadFactor = inserted / m;
  return {
    moduleId: 'cs-structures',
    domain: 'cs',
    params,
    timeSec: clamped,
    stepIndex: clamped,
    totalSteps: maxSteps,
    readouts: [
      { id: 'alpha', label: 'Load factor α', value: fmtNum(loadFactor, 2), tone: loadFactor > 0.75 ? 'warn' : 'accent', detail: `${inserted} / ${m} buckets` },
      { id: 'coll', label: 'Total collisions', value: String(collisions), tone: collisions > 3 ? 'warn' : 'good' },
      { id: 'last', label: 'Latest hash op', value: `k = ${keys[clamped]}`, detail: lastCaption },
      { id: 'lookup', label: 'Expected lookup', value: 'O(1 + α)', detail: structure === 'hash-chaining' ? 'Separate chaining' : 'Open addressing' },
    ],
    summary: `${structure} (m=${m}, α=${fmtNum(loadFactor, 2)}): ${lastCaption}`,
    warnings: structure === 'hash-probing' && loadFactor > 0.7 ? ['Open-addressing load factor α > 0.70 increases primary clustering probe lengths.'] : [],
    payload: {
      kind: 'cs-structures',
      structure,
      capacity: m,
      linearItems: [],
      buckets,
      loadFactor,
      collisions,
      lastOpCaption: lastCaption,
    },
  };
}
