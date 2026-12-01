# uniTerm RDP presentation patch

The shipped dependency is `frontend/vendor/ys-ll-ironrdp-wasm-0.5.6-uniterm.27.tgz`.
It replaces the external v0.5.2 tarball, so normal frontend/Docker builds do not
need a Rust compiler. `Dockerfile` copies `vendor/` before `npm ci`.

## Provenance

- IronRDP base: `905c28b3a4e67b15fac274c5d808ef3cef0eb813`.
- Existing uniTerm patches: `ys-ll/ironrdp-wasm` tag `v0.5.1`, commit
  `d39ce5b728465c29b1955b3cc218d623183820d6` (autologon, quality options,
  finalization tolerance). These are retained in the combined patch.
- Standard RDP Security support from `ys-ll/ironrdp-wasm` v0.5.2 uses
  `ys-ll/IronRDP` commit `d37b3c290917aa914d6689f8440cc52dbee0c7cb`.
  Its RC4 transport implementation is combined with all uniterm.19 audio,
  frame scheduling, GPU, and decoder lifecycle changes.
- `patches/uniterm.patch` is the complete diff against that IronRDP base,
  including new source files and regression tests.
- The tarball includes IronRDP's Apache-2.0 and MIT license texts.

## Changes

Version `0.5.6-uniterm.28` adds the RDP Pause key sequence for the floating keyboard. Version `0.5.6-uniterm.27` integrates security-exchange diagnostics and late licensing during activation and reconnect from `ys-ll/IronRDP` through `e7b1cf671771d0c8a86cf0befe841a0ee3f1f9cb`. It retains the fork’s worker renderer, clipboard formats and socket observer. The production build uses the production-wasm profile and Binaryen wasm-opt (version 125).

Version `0.5.3-uniterm.26` adds a per-proxy socket observer to the generated JavaScript bindings for main-thread receive counters. It uses the same WASM binary as `0.5.3-uniterm.25`.

The `0.5.3-uniterm.25` package also corrects the X.509 chain layout and
BIT STRING parsing in the upstream security fixes. It reads the declared
certificate count, consumes final chain padding, and encrypts using the last
certificate's RSA key. Regression fixtures independently verify ciphertext,
truncated input, count bounds, and the temporary-certificate flag.

Run `cargo +stable test --locked -p ironrdp-testsuite-core --test rdpsec_regression`.

The `0.5.3-uniterm.25` package incorporates the certificate, licensing, and
connector fixes from `ys-ll/IronRDP` commit
`50f55566c73816c8a0174d755cc87ab7f3a63de7` (ironrdp-wasm v0.5.3).
It retains the channel-aware reactivation implementation and all image
clipboard, audio, rendering, and capture patches described below.

The `0.5.2-uniterm.23` package advertises and serves CF_DIB for PNG clipboard
images, alongside CF_DIBV5 and PNG. xrdp only exposes image/bmp to Linux
applications when the client offers CF_DIB; it does not synthesize CF_DIB from
CF_DIBV5. The existing bounded PNG-to-DIB converter handles the response.
Incoming DIBV5 is preferred, with DIB retained as a fallback when the server
rejects DIBV5 or returns invalid data. Failed format requests no longer prevent
remaining clipboard formats from being read.


The `0.5.2-uniterm.22` package routes incoming frames by their MCS channel during
resize reactivation. Only global I/O-channel frames go to the activation decoder;
static-channel and fast-path traffic stays in the active session processor.
Channel responses are sent immediately, other outputs are retained, and inbound /
outbound Standard RDP Security envelopes are handled exactly once. Malformed
transport frames are still errors. This prevents virtual-channel payloads from
being decoded as ShareControlHeader while waiting for DemandActive or FontMap.

Regression tests: `cargo +stable test --locked -p ironrdp-session --lib reactivation`.


The `0.5.2-uniterm.21` package keeps RDPSND negotiation alive when xrdp sends
Wave, Wave2, or Close before Training during a reconnect. Early audio is discarded;
pre-v8 Wave's separate bare payload is consumed without decoding it as a PDU.
Playback starts only after Training. Other invalid handshake messages retain their
existing handling. This follows the out-of-sequence packet rule in
[MS-RDPEA section 3.1.5](https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-rdpea/b408d629-1737-4011-80d8-7582044fb0ff).

Audio regression tests can run independently of unrelated core-suite fixtures:

```sh
cargo +stable test --locked -p ironrdp-testsuite-core --test rdpsnd_regression
```

See [the reconnect verification report](results/audio-reconnect-20261118.md).

1. Exact dirty rectangle extraction. The contiguous full-row copy path is used
   only for genuinely full-width damage. A 64x128 rectangle on a 1920px-wide
   desktop now copies 32 KiB instead of 960 KiB.
2. Protocol updates still decode in order into the existing framebuffer. Completed-frame
   presentation is batched; the opt-in scheduling below also defers graphics
   commands without dropping protocol packets or dependent deltas.
3. Merge pending rectangles when their bounding box costs no more than 25%
   extra pixels. Keep distant regions separate, with at most 32 pending regions
   before falling back to one bounding rectangle. This bounds hidden-tab memory.
4. Present via requestAnimationFrame. One outstanding callback per session,
   cancelled on resize/reset/disconnect. An idle final update still schedules a
   frame; rendering does not depend on another network message arriving.
5. Yield to the browser after approximately 8ms of processing buffered events,
   so a burst cannot indefinitely starve RAF/input tasks. Individual PDU decoding
   remains synchronous and cannot be preempted by this budget.

6. Opt-in EGFX: the `graphics_pipeline` extension requests 32-bit color,
   advertises the GFX early capability, and registers `GraphicsPipelineClient`
   alongside Display Control in the same DRDYNVC channel. The pinned engine's
   existing compositor applies surface/cache commands and only releases updates
   after EndFrame. Its capabilities exclude AVC when no H.264 decoder is supplied.
7. Handle GFX ResetGraphics extent changes without requiring DeactivateAll:
   clear damage from the old extent and resize/redraw the canvas at presentation.

The connection form and normal/fullscreen RDP toolbar expose **Smooth** and **Compatibility**. New connections and saved connections without
`rdpGraphicsMode` default to Smooth. An explicit `rdpGraphicsMode: "legacy"`
keeps the compatibility fallback. The frontend passes the selected mode to the
WASM extension on every connect; the low-level extension itself stays opt-in.
Switching reconnects. A server without GFX can still choose legacy graphics;
selecting Smooth is a requested mode, not proof of the negotiated codec.

The original presentation iteration described below did not include WebGL2, Worker, WebCodecs or H.264. That iteration
uses the pinned engine's existing ClearCodec/Planar/RemoteFX/Progressive support.
Actual Linux tests negotiated GFX RemoteFX Progressive. The Go transport and
credential-handling paths are unchanged.

## Rebuild production package

Prerequisites: Git, Node 22+, npm, Rust with wasm32-unknown-unknown target,
`wasm-bindgen-cli` **0.2.129**. The uniterm.20 build uses rustc 1.99.1.

```sh
cargo +stable install wasm-bindgen-cli --version 0.2.129 --locked
./tools/ironrdp/build.sh
cd frontend
npm install --package-lock-only --ignore-scripts
npm ci
npm run build
```

The script uses a fresh temporary checkout by default. `IRONRDP_BUILD_DIR` can
point to a clean checkout; it must not contain the patch already. `RUST_TOOLCHAIN`
can pin an installed Rust toolchain. The benchmark feature is excluded from the
production tarball.

## Regression tests and browser replay

In the patched IronRDP checkout:

```sh
cargo +stable test -p ironrdp-web --lib --locked -- --skip clipboard::tests
cargo +stable test -p ironrdp-egfx --lib --locked
cargo +stable test -p ironrdp-rdpsec --lib --locked
cargo +stable build --locked -p ironrdp-web --target wasm32-unknown-unknown \
  --release --features render-benchmark
wasm-bindgen target/wasm32-unknown-unknown/release/ironrdp_web.wasm \
  --target web --out-dir /tmp/rdp-replay/pkg --out-name ironrdp
```

The native test command skips upstream clipboard tests that invoke browser-only
WASM APIs on native targets. It includes exact extraction, bounded region merging,
connection configuration and existing session tests.

Copy `benchmark.html` into `/tmp/rdp-replay`, serve that directory on localhost,
and run `benchmark.mjs URL OUTPUT.json` with Node 22+ and Playwright installed.
`PLAYWRIGHT_MODULE` may point to an existing Playwright `index.mjs`.

The replay builds both paths from the same Rust code. Baseline reproduces the
original immediate drawing and full-row expansion; batched uses the production
`Damage`, `extract_region` and `Canvas` implementations. It runs three rounds,
alternates baseline/batched order, and compares every output pixel. It also tests
resize invalidation, edge pixels and cancellation of pending RAF callbacks.

It does **not** benchmark live RDP traffic, Windows server encoding, protocol
decoding, a real GPU, or network latency. Framebuffer mutations use deterministic
synthetic patterns. `draw*Ms` isolates extraction + alpha normalization +
ImageData creation + Canvas submission; `work*Ms` also includes synthetic pattern
generation and region bookkeeping. GPU completion is not measured by these CPU
timers. See `results/` for the measured environment and decision.

## Browser audio

The audio callback extension negotiates mono/stereo 8/16-bit PCM (8–48 kHz) through RDPSND. Web Audio playback follows server channel volume; no separate playback volume UI is added. Browser autoplay blocking exposes a click-to-enable prompt. Queues are bounded and disposed on disconnect.

## Browser input devices and keys

The RDP status bar and fullscreen toolbar include a Keys menu. Each shortcut
sends a balanced scancode transaction (including explicit F12) after releasing
previous held inputs. There are no persistent pressed modifiers in this menu.

Devices are off by default and are not persisted or restored automatically.
The Devices menu obtains browser consent before reconnecting and advertising
`AUDIO_INPUT` or `RDCamera_Device_Enumerator`. HTTPS/localhost and remote host
redirection policy are required. Revocation, tab teardown and unexpected
connection loss stop the local tracks. An intentional device-change reconnect
retains consented streams and ignores disconnect events from the old proxy.

- Microphone: AudioWorklet mono capture, streaming resampling to negotiated
  8–48 kHz mono/stereo PCM16, fixed-size RDPEAI packets, epoch checks on format
  changes. The worklet allows only one unacknowledged message.
- Camera: one 640x480 MJPEG stream at up to 10 fps; JPEG encoding only when the
  server has a pending Sample Request. One encoding job at a time, 512 KiB frame
  cap, epoch checks on stream restart. No H.264 camera encoder is advertised.
- Both use the existing DRDYNVC channel and bound pending capture events.

Live Linux xrdp/Chromium tests verify microphone redirection into the remote
PulseAudio source. Browser fake-device tests verify camera JPEG capture and
track release; Rust wire-protocol tests verify enumeration, media negotiation,
sample requests and stale-frame rejection. The xrdp test server does not provide
a Windows RDPECAM consumer: camera compatibility with Windows applications is
not yet live-verified. Do not represent those protocol tests as a Windows test.

### Windows audio channel dependency (uniterm.5)

When audio playback is enabled, the web client now registers both `rdpsnd` and
`rdpdr`, as required by MS-RDPEA Appendix A, note 1 for Windows. If printing has
already installed an RDPDR processor, it is retained. Otherwise an RDPDR
processor with `NoopRdpdrBackend` handles protocol negotiation with an empty
device list; this does not enable drive or printer redirection.

Regression coverage checks that enabling audio installs RDPDR without printing,
that disabled audio does not install it, and that an existing processor is not
replaced. The vendor package and frontend lockfile are updated together to
`0.5.1-uniterm.5`.

Validation on 2026-11-12: WASM release build, frontend production build,
42 RDPDR library tests, 35 native-compatible web tests and 6 browser audio-player
unit tests passed. The native web suite's clipboard tests require JavaScript
imports: running the entire suite natively yields 19 environment failures;
they are excluded from the compatible subset, not reported as passing.
The patch applies cleanly to the pinned upstream commit.

Windows acceptance remains pending access to the user's `wy` session: reconnect
with the new client, invoke Windows' sound Test action, and verify received PCM
buffers with non-zero amplitude and audible left/right output. An established
Remote Audio device alone does not establish successful playback. This fix
requires serving the rebuilt frontend and reconnecting existing RDP sessions.

## Worker / WebCodecs follow-up (uniterm.6)

The frontend now defaults to a dedicated protocol worker with bounded complete
ImageBitmap snapshots. The WASM canvas bridge accepts OffscreenCanvas and its
scheduler supports worker globals. A nested WebCodecs worker implements AVC420
through a bounded shared-memory bridge; each surface has an independent decoder.
That revision did not advertise AVC444. HTTPS/localhost and cross-origin isolation are required
for the AVC bridge; the worker can still use existing codecs without them.
WebGL2 is selected on hardware-capable contexts, with software-GPU avoidance and
automatic Canvas recovery. No user mode selection is required.

See `../../docs/rdp-worker-performance-20261112.md` and `worker/README.md` for measured results, fallback tests, and limitations.

Browser file transfer uses package revision `.7`. It tolerates an xrdp
`clipDataId` only when `CAN_LOCK_CLIPDATA` was not negotiated; negotiated
unknown locks still fail. The combined patch includes the regression test in
`ironrdp-testsuite-core/tests/clipboard/lock_timeout.rs`. Run it with
`cargo +stable test --locked -p ironrdp-testsuite-core --test integration_tests_core clipboard`.

## Audio queue revision (uniterm.8)

RDPSND uses a separate 256 KiB PCM queue, drained after each protocol event
before handling graphics outputs or reading another buffered PDU. PCM no longer
competes with input/clipboard events in the fair-select input queue. Control
events retain protocol order, and JS callbacks execute without holding the queue
lock. Individual graphics PDU processing still cannot be preempted; this change
does not promise uninterrupted playback under arbitrary server/network stalls.

## AVC444 YUV and channel priority revision (uniterm.11)

The WebCodecs bridge now exposes raw I420/NV12 planes with validated offsets
and row strides. It preserves the samples required by AVC444 rather than
converting its auxiliary picture to RGB. Both pictures of a surface's AVC444
stream use the same decoder, in protocol order. AVC420 and AVC444 both select
the correct per-surface decoder. The nested worker decodes a small H.264 probe
and successfully reads its YUV planes before the session advertises AVC444.
Unsupported clients retain the existing codec fallback.

RDPSND requests high MCS priority. Statistics expose native audio dispatch gaps,
source timestamp gaps and wall-clock worklet arrival gaps, alongside the audio
render clock, so source/transport stalls can be distinguished from playback
queue behavior. Timestamp-gap statistics wrap at 16 bits for compatibility with
older Wave PDUs; they do not alone establish the cause of a source delay.

Windows live testing negotiated graphics protocol 10.7 with AVC available, and
received actual AVC frames. This establishes codec interoperability, not proof
that all real-video audio regressions have passed.

## Deferred graphics scheduling (uniterm.12)

The browser opts into a bounded FIFO of parsed graphics commands. Receiving
DRDYNVC data decompresses and parses messages without synchronously decoding
their pictures. After connection finalization, the session drains ready network PDUs first,
including RDPSND, and executes one graphics command when the receiver has
caught up. A 4 ms receive-work budget and queue high-water marks ensure
continuous traffic cannot starve graphics or exhaust the queue. Graphics
commands retain their order and frame ACKs follow actual EndFrame processing.
The queue fails closed at 64 MiB or 16,384 commands; reference frames are never
dropped to make room. Closing/reopening a channel releases pending work.
Other IronRDP clients retain synchronous processing unless they explicitly opt in.

Native coverage checks deferred surface creation/deletion, ordered frame ACKs,
overload rejection and channel cleanup. Live Windows 4K acceptance passed with
AVC444 preferred: sustained tone, natural YouTube audio and a concurrent moving
720p H264 fixture had no new underruns, recovery silence or dropped PCM during
the measured scrolling intervals. Mixed legacy graphics still had underruns.
The router now runs rc.3, and audio reserve limits are unchanged. See
`../../router-plugin/output/rdp-acceptance.json` for measurements and limits.


## Async decode and persistent GPU surfaces (uniterm.14)

The session retains asynchronous WebCodecs preparation while it continues to
receive network/audio/input traffic. Ordered commands and EndFrame ACKs are
preserved, with only one command / two AVC444 pictures prepared at once.

Hardware WebGL2 clients keep surfaces, copy operations and the volatile bitmap
cache on the GPU. AVC420 color conversion and AVC444 reverse chroma/color
conversion draw directly into those surfaces, avoiding the previous full RGBA
CPU conversion/composition/readback path. Software clients keep the CPU renderer;
context loss and mixed legacy graphics reconnect through the compatibility path.
The Alpha codec may explicitly read a surface back for CPU read-modify-write.
WebCodecs YUV extraction still copies data; this is not a zero-copy pipeline.

See `../../docs/rdp-async-gpu-surfaces-20261115.md` for architecture, tests,
matched-codec live results and limitations. GPU pixel harnesses print results
without retaining screenshots or per-round acceptance snapshots.

## Bounded graphics polling and transferred GPU snapshots (uniterm.15)

Ready graphics commands no longer wait for a separate zero-delay timer after
buffered network traffic has drained. Receive/time/count budgets preserve audio,
input and graphics progress. WebCodecs plane extraction avoids an intermediate
typed-array clone; completed GPU output uses full-frame bitmap transfer while
Canvas2D keeps cropped incremental snapshots.

See `../../docs/rdp-pacing-20261115.md` for regression coverage, live measurements,
remaining frame-rate limits and the ARM64 artifact.

## AVC444 CPU color conversion (uniterm.16)

The CPU converter allocates the RGBA output once and writes complete rows.
Odd rows use contiguous pixel slices; even rows process two pixels together,
with separate handling for an odd crop origin or an unpaired final column.
Reverse filtering still uses absolute picture coordinates and padded neighbours
outside the visible crop. Color coefficients, clamping and the existing threshold
are preserved. The implementation uses safe scalar Rust without SIMD requirements.

The complete AVC444 test module passes 25 cases, including exact expected pixels
for odd crop origins, odd picture edges and independent U/V reverse filtering.
The baseline and updated converter also match across 17,550 browser WASM checks
covering AVC444/V2, clipping and separate incremental main/auxiliary updates.
An independent integer oracle checks 201,438 pixels.

In the same NAS Chromium Worker, direct conversion benchmarks measured 1080p
at 8.65 to 6.55 ms and 4K at 35.20 to 26.60 ms (median batch-normalized times).
These isolate color conversion and exclude network, decoding, composition and
display scheduling; they do not establish an end-to-end frame rate.

## Lazy GPU bridge arguments (uniterm.17)

The Web graphics handler now resolves the JavaScript GPU command bridge before
constructing its command arguments. Canvas2D sessions without that bridge skip
an unused RGBA typed-array copy and rectangle/point allocations. A registered
bridge still receives reset/create/map commands before it becomes active; this
is a presence check, not an active-renderer gate. Lookup and callback failures
retain their previous optional-result semantics, and bridge removal/replacement
takes effect on the next command.

The real-WASM regression fixture in `gpu-bridge-regression/` sends uncompressed
EGFX PDUs through the public channel processor and checks actual typed-array
copies, explicit pixel bytes, rectangles, command order, inactive bootstrap,
per-call lookup and exception behavior. The old implementation fails four of
eight checks; this revision passes all eight. The fixture does not validate a
physical GPU driver. Live performance measurements are documented separately.

## AVC surface lifecycle (uniterm.19)

Creating or deleting an EGFX surface now calls a dedicated decoder lifecycle
bridge in both GPU and Canvas2D sessions. The latter keeps the GPU bridge absent,
so CPU bitmap updates still avoid unused RGBA argument copies. Both AVC444
pictures share the same surface decoder and are released together; other
surfaces retain their reference frames. Reusing a surface ID starts a fresh
decoder. This prevents deleted surfaces from exhausting the 16-live-decoder cap.

Cancelled decoder outputs and readbacks cannot complete a newer request. A YUV
readback already in progress keeps its own scratch storage when its surface is
released, preventing a late copy from corrupting a replacement stream. Reset
also tolerates decoders already closed by a browser decoding error.

The production package retains the scalar build flags; it does not enable
simd128. Revision .18 was used for an unpublished SIMD experiment and is skipped.
The lifecycle regression creates/deletes 32 successive surface IDs, checks two
AVC444 streams and same-ID reuse, and forces late decoder output/readback. The
real-WASM GPU bridge fixture verifies lifecycle notification on both renderer
paths and zero unused RGBA copies without the GPU bridge (10 checks pass).
These are controlled regression tests, not a claim that a live Windows session
was observed exhausting its decoder limit.
