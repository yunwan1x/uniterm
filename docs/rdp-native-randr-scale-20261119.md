# Native xrdp / XFCE scale synchronization

The per-connection "xrdp desktop scaling" option (rdpXrdpScaleCompatibility)
is OFF by default, including for existing connections. Windows RDP connections
keep the original three-argument resize call and never schedule the temporary
resize. Enable this option explicitly only for configured xrdp/XFCE servers.
The setting is saved with the connection and resets to false for new forms.

The RDP scale menu defaults to Client view. In adaptive resolution mode,
Remote desktop offers Follow display and preset percentages from 100% to 500%.
It keeps the framebuffer at local physical pixel density and sends the scale to
the server over Display Control. The chosen mode and both values are saved per
connection. The remote system determines which scale requests it can apply.

With xrdp compatibility enabled, UniTerm also sends virtual monitor millimetres
through the IronRDP resize API. DPI = 96 * scale / 100. Virtual millimetres are
rounded from `pixels * 25.4 / DPI` and bounded to 10..10000 mm. At integer widget
scales of 2× and higher, rounding down keeps the requested GTK scale reachable.
This lets unmodified xrdp/xorgxrdp expose the requested scale as RandR physical DPI.
The server-side external XFCE helper translates RandR notifications to xfconf.
No xrdp source patch or private X11 property is required.

Upstream xrdp 0.10.6.1 ignores same-framebuffer layout updates. For these requests,
UniTerm sends a two-pixel width change and restores the intended size as soon as
the temporary framebuffer appears. Both layouts carry matching virtual physical sizes.
Only an unobserved layout is retried (twice, at two-second intervals). If the
temporary size is never observed, UniTerm still requests the intended size. A new
layout or session teardown cancels pending retries. This compatibility
sequence can cause brief resizing. Fixed-resolution mode is unchanged.

Validation: 53 geometry/zoom/isolation unit tests pass; Vite production build and Go server
build pass. Whole-project typecheck has 178 distinct pre-existing diagnostic
messages, identical after normalizing source line numbers before/after this change.
Before adding the opt-in gate, live browser tests against unmodified xrdp 0.10.6.1 and xorgxrdp 0.10.4 passed:
100% => 96 DPI, 150% => 144 DPI, 200% => 192 DPI, both on connect and viewport resize.
The private _XRDP_DESKTOP_SCALE_FACTOR property was absent throughout.
GTK widget scaling remains integer-only, and physical millimetre rounding can
introduce small DPI errors at other dimensions/scales.

Deployment: source and built frontend are in this checkout; test server binary
is /tmp/uniterm-native-scale-worker. No user's external client deployment has
been updated. The user's UniTerm instance must be rebuilt/deployed from these
changes. Temporary loopback test services and the test account were cleaned up.

Origin synchronization: working branch investigate/xrdp-lag-20261118 was
fast-forwarded to origin/main 985cafb4 (two new commits) on 2026-11-19.
Local edits were stashed and restored without conflicts. No commit or push was
performed. Windows isolation is validated at the resize-message level, not with
a real Windows RDP server.
