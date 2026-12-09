#!/bin/sh
set -u
cd "$(dirname "$0")/.." || exit 1

node_bin=${NODE_BIN:-node}
failed=0

run() {
  printf '\n%s\n' "$1"
  shift
  "$@" || failed=1
}

frontend_tests() (
  cd frontend || exit 1
  "$node_bin" node_modules/vitest/vitest.mjs run \
    src/android/ src/rdp/ src/i18n/fork/ \
    src/utils/rdp src/utils/xrdpScaleRefresh.test.ts \
    src/utils/audioRecovery.test.ts src/utils/pcmPlayback src/utils/floatingKeyboard.test.ts \
    src/utils/remoteKeyboard.test.ts src/utils/displayPerformance.test.ts \
    src/utils/vncPerformance.test.ts src/utils/vncImageEncoding.test.ts \
    src/composables/connectionLauncher.test.ts src/composables/tabSnapshot.test.ts \
    src/composables/useFullscreenToolbar.test.ts src/composables/usePanelWrap.test.ts \
    src/composables/useTableColumns.test.ts src/stores/panelStore.test.ts \
    src/composables/useRdpCredentials.test.ts src/components/CredentialPrompt.test.ts \
    src/stores/settingsStore.test.ts src/services/k8sOwners.test.ts src/services/k8sSecret.test.ts \
    src/services/terminalCommandWrap.test.ts src/components/AIMessage.clipboard.test.ts \
    src/components/DBResultGrid.selection.test.ts src/components/DBQueryEditor.columns.test.ts
)

frontend_build() (
  cd frontend || exit 1
  "$node_bin" node_modules/vite/bin/vite.js build
)

go_tests() {
  CGO_ENABLED=0 go test -count=1 -v -tags server,purego "$@"
}

adb_tests() (
  cd third_party/adb-go || exit 1
  CGO_ENABLED=0 go test -count=1 -v ./adb
)

router_script_checks() {
  for script in router-plugin/build.sh router-plugin/package/uniterm/*.sh \
    router-plugin/package/uniterm/init.d/*.sh router-plugin/package/uniterm/scripts/*.sh; do
    sh -n "$script" || return 1
  done
}

if [ ! -f frontend/node_modules/vitest/vitest.mjs ] || [ ! -f frontend/bindings/github.com/ys-ll/uniterm/app.js ]; then
  printf '%s\n' 'Install frontend dependencies and generate Wails bindings first. See docs/fork-regression.md.' >&2
  exit 1
fi

run 'Frontend fork tests' frontend_tests
run 'Frontend production build' frontend_build
run 'App bindings for fork sessions, clipboard and packet capture' go_tests \
  -run '^Test(App_TestConnection_RidesJumpHostTunnel|AppendFileBase64RejectsSymlink|ClipboardTransfer|Create(SPICE|VNC)SessionThroughSSHTunnel|EncodeVNCClipboardText|RemoteDesktopKeyboardSessionValidation|ServerAndroidBindingsAvailable|ServerRejectsLocalPacketCaptureRPC|SessionJumpHostChain)' .
run 'Android, Mosh and remote desktop session transports' go_tests \
  -run '^Test(Android|Mosh|BuildMoshServerCommand|RDP|LegacyStaticChannel|VNC|SPICE|RemoteProxyHeartbeat|SessionWebSocketHeartbeat|SessionTunnelChain|LocalFileSessionRemoteRoot)' ./backend/session
run 'Android binding classification and proxy worker lifecycle' go_tests \
  -run '^Test(MethodsCoverEveryAppMethod|BindingsFilterRemovesDeniedMethods|RDPWorkerIsolationHeaders|GatewayTLSConfiguration|IdleReaper|WorkerActivity|OldWorkerActivity|OrdinaryRequest|SessionProxy|ServeSessionProxyRelay|GetOrSpawnWorker|PostToWorker|WorkerProxy)' \
  ./backend/serverpolicy ./cmd/uniterm-gateway
run 'Connection preferences, credential recovery and sync credential storage' go_tests \
  -run '^Test(ConnectionStoreDesktopPreferences|InitServer|WebDAVPasswordRoundTrip|SnapshotBootstrapPush|SnapshotSilentPull|SnapshotSaltReusedAcrossPushes)' \
  ./backend/store ./backend/credentials ./backend/sync
run 'Embedded ADB library' adb_tests
run 'KoolCenter packaging and service script syntax' router_script_checks

exit "$failed"
