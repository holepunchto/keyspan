const crypto = require('hypercore-crypto')
const c = require('compact-encoding')
const b4a = require('b4a')

const DEFAULT_DEPTH = 32
const MAX_DEPTH = 52

const [NS_ROOT, NS_LEFT, NS_RIGHT] = crypto.namespace('keyspan', 3)

module.exports = class Keyspan {
  constructor(start, end, nodes) {
    this.start = start
    this.end = end
    this.nodes = nodes
  }

  static seed() {
    return crypto.randomBytes(32)
  }

  static from(seed, { depth = DEFAULT_DEPTH } = {}) {
    if (!b4a.isBuffer(seed) || seed.byteLength !== 32) throw new Error('Seed must be 32 bytes')
    if (!Number.isInteger(depth) || depth < 0 || depth > MAX_DEPTH) throw new Error('Invalid depth')
    return new Keyspan(0, 2 ** depth, [
      { start: 0, bits: depth, key: crypto.hash([NS_ROOT, seed]) }
    ])
  }

  static decode(buffer) {
    const state = { start: 0, end: buffer.byteLength, buffer: b4a.from(buffer) }

    const start = c.uint.decode(state)
    const end = start + c.uint.decode(state)
    if (!Number.isSafeInteger(end)) throw new Error('Invalid range')

    const nodes = split(start, end)
    if (state.end - state.start !== nodes.length * 32) throw new Error('Invalid node count')

    for (const node of nodes) node.key = c.fixed32.decode(state)

    return new Keyspan(start, end, nodes)
  }

  get length() {
    return this.end - this.start
  }

  has(n) {
    return Number.isInteger(n) && n >= this.start && n < this.end
  }

  get(n) {
    if (!this.has(n)) return null
    return derive(find(this.nodes, n, 0), n, 0)
  }

  slice(start = this.start, end = this.end) {
    if (!Number.isInteger(start) || !Number.isInteger(end) || start > end) {
      throw new Error('Invalid range')
    }
    if (start < this.start || end > this.end) throw new Error('Range is outside of this span')

    const nodes = split(start, end)

    for (const node of nodes) {
      node.key = derive(find(this.nodes, node.start, node.bits), node.start, node.bits)
    }

    return new Keyspan(start, end, nodes)
  }

  encode() {
    const state = { start: 0, end: 0, buffer: null }

    c.uint.preencode(state, this.start)
    c.uint.preencode(state, this.length)
    state.end += this.nodes.length * 32

    state.buffer = b4a.allocUnsafe(state.end)

    c.uint.encode(state, this.start)
    c.uint.encode(state, this.length)
    for (const node of this.nodes) c.fixed32.encode(state, node.key)

    return state.buffer
  }
}

// the largest aligned blocks that exactly tile [start, end)
function split(start, end) {
  const nodes = []

  while (start < end) {
    let bits = 0
    while (start % 2 ** (bits + 1) === 0 && start + 2 ** (bits + 1) <= end) bits++
    nodes.push({ start, bits, key: null })
    start += 2 ** bits
  }

  return nodes
}

function find(nodes, start, bits) {
  for (const node of nodes) {
    if (node.start <= start && start + 2 ** bits <= node.start + 2 ** node.bits) return node
  }
  throw new Error('Node not found')
}

function derive(node, start, bits) {
  let key = b4a.from(node.key)

  for (let b = node.bits - 1; b >= bits; b--) {
    key = crypto.hash([Math.floor(start / 2 ** b) % 2 === 0 ? NS_LEFT : NS_RIGHT, key])
  }

  return key
}
