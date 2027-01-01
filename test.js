const test = require('brittle')
const b4a = require('b4a')
const Keyspan = require('./')

test('keys are deterministic and distinct', function (t) {
  const seed = Keyspan.seed()
  const a = Keyspan.from(seed)
  const b = Keyspan.from(seed)

  t.alike(a.get(0), b.get(0))
  t.alike(a.get(123456), b.get(123456))
  t.unlike(a.get(0), a.get(1))
  t.unlike(a.get(0), Keyspan.from(Keyspan.seed()).get(0))
  t.is(a.get(0).byteLength, 32)
})

test('full span bounds', function (t) {
  const root = Keyspan.from(Keyspan.seed())

  t.is(root.start, 0)
  t.is(root.end, 2 ** 32)
  t.ok(root.get(2 ** 32 - 1))
  t.is(root.get(2 ** 32), null)
  t.is(root.get(-1), null)
  t.is(root.get(1.5), null)
})

test('slice derives the same keys and nothing else', function (t) {
  const root = Keyspan.from(Keyspan.seed())
  const span = root.slice(1, 1001)

  t.is(span.length, 1000)
  t.is(span.get(0), null)
  t.is(span.get(1001), null)

  for (const n of [1, 2, 3, 511, 512, 767, 999, 1000]) {
    t.alike(span.get(n), root.get(n), 'key ' + n)
  }
})

test('node counts', function (t) {
  const root = Keyspan.from(Keyspan.seed())

  t.is(root.nodes.length, 1)
  t.is(root.slice(0, 6).nodes.length, 2)
  t.is(root.slice(1, 1001).nodes.length, 15)
  t.is(root.slice(0, 1001).nodes.length, 7)
  t.is(root.slice(0, 1000).nodes.length, 6)
  t.is(root.slice(1, 100001).nodes.length, 22)
  t.is(root.slice(0, 100000).nodes.length, 6)
  t.is(root.slice(5, 5).nodes.length, 0)
})

test('slice of a slice', function (t) {
  const root = Keyspan.from(Keyspan.seed())
  const span = root.slice(0, 1001).slice(100, 200)

  t.is(span.get(99), null)
  t.is(span.get(200), null)
  t.alike(span.get(100), root.get(100))
  t.alike(span.get(199), root.get(199))
})

test('cannot widen a span', function (t) {
  const span = Keyspan.from(Keyspan.seed()).slice(10, 20)

  t.exception(() => span.slice(9, 20))
  t.exception(() => span.slice(10, 21))
  t.exception(() => span.slice(15, 12))
})

test('extending a prefix by one changes a single node', function (t) {
  const root = Keyspan.from(Keyspan.seed())

  for (const n of [1, 2, 7, 8, 999, 1000, 65535]) {
    const prev = root.slice(0, n).nodes
    const next = root.slice(0, n + 1).nodes
    const added = next.filter((a) => !prev.some((b) => b4a.equals(a.key, b.key)))

    t.is(added.length, 1, 'prefix ' + n)
  }
})

test('encode and decode', function (t) {
  const root = Keyspan.from(Keyspan.seed())
  const span = root.slice(1, 1001)
  const buffer = span.encode()

  t.is(buffer.byteLength, 1 + 3 + 15 * 32)

  const decoded = Keyspan.decode(buffer)

  t.is(decoded.start, 1)
  t.is(decoded.end, 1001)
  t.alike(decoded.get(1), root.get(1))
  t.alike(decoded.get(1000), root.get(1000))
  t.is(decoded.get(1001), null)

  const full = Keyspan.decode(root.encode())
  t.alike(full.get(42), root.get(42))

  t.exception(() => Keyspan.decode(buffer.subarray(0, buffer.byteLength - 1)))
})

test('depth is an issuer option', function (t) {
  const seed = Keyspan.seed()
  const small = Keyspan.from(seed, { depth: 8 })
  const big = Keyspan.from(seed, { depth: 40 })

  t.is(small.end, 256)
  t.ok(small.get(255))
  t.is(small.get(256), null)
  t.unlike(small.get(5), Keyspan.from(seed).get(5))

  const start = 2 ** 33 + 3
  const decoded = Keyspan.decode(big.slice(start, start + 100).encode())

  t.alike(decoded.get(start), big.get(start))
  t.alike(decoded.get(start + 99), big.get(start + 99))
  t.is(decoded.get(start + 100), null)

  t.alike(Keyspan.decode(big.encode()).get(2 ** 39), big.get(2 ** 39))
  t.is(Keyspan.from(seed, { depth: 0 }).nodes.length, 1)

  t.exception(() => Keyspan.from(seed, { depth: 53 }))
  t.exception(() => Keyspan.from(seed, { depth: -1 }))
})

test('keys and encoding are pinned', function (t) {
  const root = Keyspan.from(b4a.alloc(32, 1))

  t.alike(
    root.get(0),
    b4a.from('ecf759e0ff89034ae4e6a70fac5cae657400595a0b282ebce588bf6513cbc6f6', 'hex')
  )
  t.alike(
    root.get(42),
    b4a.from('eb73613a0689fce3b24c52d41d4c8068f18fc30249e5f700f4004da8ccc4df16', 'hex')
  )
  t.alike(
    root.slice(1, 4).encode(),
    b4a.from(
      '0103310eb3a0b7dd8648b36502188f84d344ae12f78b32713a508c5e75e9f5b8bd43a2d0d913c2d80a9d87d03a1a1c9e840b467e4967b3acb8539710492308acb77c',
      'hex'
    )
  )
})

test('a span does not share memory', function (t) {
  const root = Keyspan.from(Keyspan.seed())
  const buffer = root.slice(0, 1001).encode()
  const span = Keyspan.decode(buffer)

  buffer.fill(0)
  span.get(1000).fill(0)

  for (const n of [0, 42, 1000]) t.alike(span.get(n), root.get(n))
})
