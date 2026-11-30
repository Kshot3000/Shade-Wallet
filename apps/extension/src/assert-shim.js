function assert(condition, message) {
  if (!condition) {
    throw new Error(typeof message === "string" ? message : "Assertion failed");
  }
}

assert.ok = assert;
assert.strictEqual = (actual, expected, message) => {
  if (actual !== expected) {
    throw new Error(typeof message === "string" ? message : "Assertion failed");
  }
};
assert.equal = assert.strictEqual;
assert.deepEqual = assert.strictEqual;

export default assert;
export { assert };
