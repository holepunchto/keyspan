# keyspan

Derive numbered keys from a seed and share any range of them as a few small secrets.

```sh
npm install keyspan
```

One 32 byte seed gives you billions of numbered keys. Any contiguous range of them can be handed to someone else as a short list of 32 byte values, from which they can derive every key in that range and none outside it.

## Usage

```js
const Keyspan = require('keyspan')

const seed = Keyspan.seed()
const root = Keyspan.from(seed)

// any key, straight from the seed
const key = root.get(42)

// share keys 0 to 1000
const buffer = root.slice(0, 1001).encode() // 228 bytes

// on the other side
const span = Keyspan.decode(buffer)

span.get(42) // same key as above
span.get(1001) // null, outside the range
```

## How it works

The seed is the root of a binary tree. Each node is hashed to produce its two children, and the keys are the leaves.

```
                 seed
           /            \
         A                B
       /   \            /   \
     C       D        E       F
    / \     / \      / \     / \
   k0  k1  k2  k3   k4  k5  k6  k7
```

Whoever holds a node can derive everything below it, and nothing above or beside it. Sharing a range means sending the fewest nodes whose subtrees add up to exactly that range.

- Keys 0 to 3 are the single node `A`.
- Keys 0 to 5 are `A` and `E`.
- Keys 1 to 5 are `k1`, `D` and `E`.

This is known as a GGM tree. The nodes for keys `0` to `n - 1` sit in the same positions as the merkle roots of a Hypercore of length `n`.

## Sizes

A range starting at 0 needs one node per 1 bit in its length, so at most `log2(n) + 1`. A range starting anywhere else needs up to about twice that. Each node is 32 bytes.

| Range       | Nodes | Encoded size |
| ----------- | ----- | ------------ |
| `0..999`    | 6     | 196 bytes    |
| `0..1000`   | 7     | 228 bytes    |
| `1..1000`   | 15    | 484 bytes    |
| `0..99999`  | 6     | 198 bytes    |
| `1..100000` | 22    | 710 bytes    |

Extending a range that starts at 0 by one key changes a single node.

## API

#### `const seed = Keyspan.seed()`

Generate a random 32 byte seed.

#### `const span = Keyspan.from(seed, [options])`

Create the span that covers every key of a seed. This is the issuer's side.

Options:

```js
{
  depth: 32 // the span holds 2 ** depth keys, from 0 to 52
}
```

The same seed at a different depth produces different keys, so store the depth next to the seed if you change it. Only the issuer needs to know it.

#### `const span = Keyspan.decode(buffer)`

Decode a span made with `span.encode()`.

#### `span.start`

The first key number in the span.

#### `span.end`

The key number just past the last one in the span.

#### `span.length`

The number of keys in the span.

#### `const bool = span.has(n)`

Check whether key `n` is in the span.

#### `const key = span.get(n)`

Derive key `n` as a 32 byte buffer. Returns `null` if `n` is outside the span.

Keys are not cached. Deriving one costs at most one hash per level of the tree.

#### `const sub = span.slice([start], [end])`

Create a narrower span covering keys `start` up to, but not including, `end`. Both default to the bounds of the span.

A span can only be narrowed. This throws if the range reaches outside the span.

#### `const buffer = span.encode()`

Encode the span to a buffer, as the start, the length and the 32 byte nodes. The buffer contains secrets, so encrypt it to the receiver before sending it.

#### `span.nodes`

The nodes backing the span, as an array of `{ start, bits, key }`, where each node covers `2 ** bits` keys from `start`.

## License

Apache-2.0
