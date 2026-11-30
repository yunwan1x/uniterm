package session

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/juanlianyangyang/adb-go/adb"
)

func TestAndroidDisconnectPausesOnlyCompletedOptedInSessions(t *testing.T) {
	const cleanup = "exec:rm -f /data/local/tmp/uniterm-test.jar"
	const pause = "exec:cmd media_session dispatch pause"
	for _, tt := range []struct {
		name                    string
		ready, enabled, replace bool
		want                    []string
	}{
		{name: "close", ready: true, enabled: true, want: []string{pause, cleanup}},
		{name: "replace", ready: true, enabled: true, replace: true, want: []string{cleanup}},
		{name: "disabled", ready: true, want: []string{cleanup}},
		{name: "failed_startup", enabled: true, want: []string{cleanup}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			listener, err := net.Listen("tcp", "127.0.0.1:0")
			if err != nil {
				t.Fatal(err)
			}
			defer listener.Close()
			type result struct {
				commands []string
				err      error
			}
			done := make(chan result, 1)
			go func() {
				commands, err := recordAndroidCommands(listener)
				done <- result{commands, err}
			}()

			ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
			defer cancel()
			client, err := adb.Dial(ctx, listener.Addr().String(), nil, "uniterm-test")
			if err != nil {
				t.Fatal(err)
			}
			defer client.Close()
			session := NewAndroidSession("test")
			session.client = client
			session.remoteJar = "/data/local/tmp/uniterm-test.jar"
			session.streamReady = tt.ready
			session.pauseOnDisconnect = tt.enabled
			if tt.replace {
				if err := session.DisconnectForReconnect(); err != nil {
					t.Fatal(err)
				}
			}
			for i := 0; i < 2; i++ {
				if err := session.Disconnect(); err != nil {
					t.Fatal(err)
				}
			}
			got := <-done
			if got.err != nil || !slices.Equal(got.commands, tt.want) {
				t.Fatalf("device commands = %q (%v), want %q", got.commands, got.err, tt.want)
			}
		})
	}
}

// recordAndroidCommands acknowledges ADB exec streams on loopback and records
// their payloads. It never runs the commands.
func recordAndroidCommands(listener net.Listener) ([]string, error) {
	conn, err := listener.Accept()
	if err != nil {
		return nil, err
	}
	defer conn.Close()
	if err := conn.SetDeadline(time.Now().Add(4 * time.Second)); err != nil {
		return nil, err
	}
	connect, err := adb.ParseMessage(conn, adb.AVersionSkipChecksum, adb.MaxPayloadV3)
	if err != nil {
		return nil, err
	}
	if connect.Command != adb.CmdCnxn {
		return nil, fmt.Errorf("expected ADB CNXN, got %v", connect)
	}
	if _, err := conn.Write(adb.GenerateMessage(adb.CmdCnxn, adb.AVersionSkipChecksum, adb.MaxPayloadV3, []byte("device::"))); err != nil {
		return nil, err
	}
	var commands []string
	for {
		msg, err := adb.ParseMessage(conn, adb.AVersionSkipChecksum, adb.MaxPayloadV3)
		if errors.Is(err, io.EOF) {
			return commands, nil
		}
		if err != nil {
			return commands, err
		}
		if msg.Command != adb.CmdOpen {
			continue
		}
		commands = append(commands, strings.TrimRight(string(msg.Payload), "\x00"))
		replies := append(adb.GenerateMessage(adb.CmdOkay, 1, msg.Arg0, nil), adb.GenerateMessage(adb.CmdClse, 1, msg.Arg0, nil)...)
		if _, err := conn.Write(replies); err != nil {
			return commands, err
		}
	}
}
