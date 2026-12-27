# Phase 0 probe: prove the toolchain

The smallest thing that proves Blood can produce a freestanding
`wasm32-unknown-unknown` module that a web page can call. Nothing here is part
of the product.

## What it builds

`probe/probe.blood` exports two functions:

- `pr_add(a: f64, b: f64) -> f64`, adds two numbers.
- `pr_fill(out: [u8]) -> u32`, fills a byte buffer with `i * 3 + 1`.

`pr_root` is a keep-alive anchor so the cdylib rooted there closes over both
exports.

## Rebuild on a clean machine

Needs Blood 0.0.25, Clang 16+ and `wasm-ld` (LLD) on `PATH`.

```sh
export PATH="$HOME/.blood/bin:$PATH"
cd probe
blood test
blood build probe.hello.root --target wasm32-unknown-unknown --emit cdylib -o probe.wasm
```

Serve this folder (`python3 -m http.server 8100 --directory probe`) and open
`http://localhost:8100/`. The page prints the module's imports, exports, the
real call results, and `PROBE OK`.

## What the module imports and exports

Recorded in [`docs/evidence/phase0/toolchain.txt`](../docs/evidence/phase0/toolchain.txt).

**Imports: none.** The module asks the host for nothing: no syscalls, no JS
functions, no clock, no random source. Every byte it reads is passed in by the
caller.

**Exports** (`memory` plus the runtime helpers the freestanding target emits):

| Export | Why it is there |
|---|---|
| `memory` | The module's linear memory. The page reads results from it with a `Uint8Array` view. |
| `pr_add` | The probe's add function. |
| `pr_fill` | The probe's buffer filler. |
| `pr_root` | Keep-alive anchor; a cdylib rooted at a function only keeps what that function reaches. |
| `blood_alloc(len, align)` | The freestanding runtime's allocator, used for scratch buffers. Returns 0 on failure. |
| `blood_free(ptr, len)` | Frees a `blood_alloc` block. |
| `__wasm_call_ctors` | Runs static constructors; call it once after instantiation. |
| `__blood_last_trap_ptr` | Pointer to the last trap code/message slot the runtime writes. |

## Balanced 64-bit integers

A Blood `f64` crosses the wasm ABI as a JS number; `u64` crosses as a signed
BigInt that must be normalised with `BigInt.asUintN(64, x)`.

## Browser check

Chromium (playwright build) on the build machine produced:

```text
wasm bytes: 3493
imports: (none)
exports: memory:memory, __wasm_call_ctors:function, blood_alloc:function, blood_free:function, __blood_last_trap_ptr:function, pr_add:function, pr_fill:function, pr_root:function
pr_add(2.5, 4.0) = 6.5
pr_fill -> 8 bytes: 1,4,7,10,13,16,19,22
PROBE OK
```

Firefox and Safari were not available on the headless build machine; the
cross-browser pass happens in phase 3 against the real engine (see
`docs/LOG.md`).
