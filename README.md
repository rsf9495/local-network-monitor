# Local Network Monitor

A local-only web dashboard for viewing active TCP/UDP ports, connections, processes, and live interface traffic.

## Start

```bash
npm start
```

Open `http://127.0.0.1:3000`.

## Windows desktop app

The desktop version opens the dashboard in its own application window; it does not require the user to run `npm start` or open a separate browser. To build the portable, single-file x64 Windows executable on a build machine with Node.js installed:

```bash
npm install
npm run dist:win
```

The executable is written to `dist/`. It includes the Electron runtime and starts the local dashboard server automatically. The application displays the `rsdev.ir` copyright notice.

The server binds only to loopback and is not exposed to the local network by default.

## Traffic metrics

The dashboard samples operating-system network-interface counters every two seconds and calculates live RX/TX byte and packet rates per interface:

- Linux: `/proc/net/dev`
- Windows: PowerShell with .NET `NetworkInterface` counters (received and sent)

Rates are interface-level, not per-port or per-process. The dashboard shows packets per second, bytes per second, and cumulative packet counts for each interface. It does not capture or display packet contents.
