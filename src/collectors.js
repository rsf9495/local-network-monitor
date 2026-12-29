import fs from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import os from "node:os";

const execFileAsync = promisify(execFile);

export function parseEndpoint(value) {
  if (!value) return { address: "", port: "" };
  if (value.startsWith("[") && value.includes("]:")) {
    const match = value.match(/^\[(.*)\]:([^:]+)$/);
    return match
      ? { address: match[1], port: match[2] }
      : { address: value, port: "" };
  }

  const separator = value.lastIndexOf(":");
  if (separator === -1) return { address: value, port: "" };
  return {
    address: value.slice(0, separator).replace(/^\*$/, "0.0.0.0"),
    port: value.slice(separator + 1),
  };
}

export function parseSsOutput(output) {
  const connections = [];

  for (const line of output.split(/\r?\n/).filter(Boolean)) {
    const fields = line.trim().split(/\s+/);
    if (fields.length < 5) continue;

    const protocol = fields[0].toLowerCase().startsWith("tcp") ? "TCP" : "UDP";
    let state = fields[1] || "";
    let localIndex = 4;
    let peerIndex = 5;

    if (protocol === "TCP") {
      if (!fields[4]) continue;
    } else {
      state = fields[1] || "UNCONN";
      localIndex = 4;
      peerIndex = 5;
    }

    const local = parseEndpoint(fields[localIndex]);
    const peer = parseEndpoint(fields[peerIndex]);

    let processName = "";
    let pid = "";
    const processMatch = line.match(/\(\("([^"]+)",pid=(\d+)/);
    if (processMatch) {
      processName = processMatch[1];
      pid = processMatch[2];
    }

    connections.push({
      protocol,
      state,
      localAddress: local.address,
      localPort: local.port,
      remoteAddress: peer.address,
      remotePort: peer.port,
      processName,
      pid,
    });
  }

  return connections;
}

export async function readLinuxInterfaceCounters() {
  const text = await fs.readFile("/proc/net/dev", "utf8");
  const interfaces = [];

  for (const line of text.split(/\r?\n/).slice(2)) {
    const match = line.trim().match(/^([^:]+):\s*(.*)$/);
    if (!match) continue;
    const values = match[2].trim().split(/\s+/).map(Number);
    const name = match[1];
    if (name === "lo") continue;

    interfaces.push({
      name,
      rxBytes: values[0] || 0,
      txBytes: values[8] || 0,
      rxPackets: values[1] || 0,
      txPackets: values[9] || 0,
    });
  }

  return interfaces;
}

export function parseWindowsInterfaceStatistics(output) {
  const parsed = JSON.parse(output.trim() || "[]");
  const adapters = Array.isArray(parsed) ? parsed : [parsed];

  return adapters.map((adapter) => ({
    name: String(adapter.Name ?? adapter.name ?? "Unknown"),
    rxBytes: Number(adapter.ReceivedBytes ?? adapter.BytesReceived ?? 0),
    txBytes: Number(adapter.OutboundBytes ?? adapter.SentBytes ?? adapter.BytesSent ?? 0),
    rxPackets: Number(
      adapter.PacketsReceived ??
      adapter.ReceivedPackets ??
      (Number(adapter.ReceivedUnicastPackets ?? adapter.UnicastPacketsReceived ?? 0) +
        Number(adapter.ReceivedBroadcastPackets ?? 0) +
        Number(adapter.ReceivedMulticastPackets ?? adapter.NonUnicastPacketsReceived ?? 0)),
    ),
    txPackets: Number(
      adapter.PacketsSent ??
      adapter.SentPackets ??
      (Number(adapter.OutboundUnicastPackets ?? adapter.SentUnicastPackets ?? adapter.UnicastPacketsSent ?? 0) +
        Number(adapter.OutboundBroadcastPackets ?? 0) +
        Number(adapter.OutboundMulticastPackets ?? adapter.NonUnicastPacketsSent ?? 0)),
    ),
  }));
}

async function collectLinux() {
  let ssOutput = "";
  try {
    const result = await execFileAsync("ss", ["-tunapH"]);
    ssOutput = result.stdout;
  } catch {
    try {
      const result = await execFileAsync("netstat", ["-tunap"]);
      ssOutput = result.stdout;
    } catch {
      ssOutput = "";
    }
  }

  const connections = parseSsOutput(ssOutput);
  const interfaces = await readLinuxInterfaceCounters().catch(() => []);
  return { connections, interfaces };
}

function parseNetstatOutput(output) {
  const connections = [];

  for (const line of output.split(/\r?\n/)) {
    const match = line.trim().match(
      /^(TCP|UDP)\s+(\S+)\s+(\S+)\s+(\S+)(?:\s+(\d+))?/i,
    );
    if (!match) continue;

    const protocol = match[1].toUpperCase();
    const local = parseEndpoint(match[2]);
    const remote = parseEndpoint(match[3]);
    const state = protocol === "TCP" ? match[4] : "UNCONN";
    const pid = protocol === "TCP" ? match[5] || "" : match[4] || "";

    connections.push({
      protocol,
      state,
      localAddress: local.address,
      localPort: local.port,
      remoteAddress: remote.address,
      remotePort: remote.port,
      processName: "",
      pid,
    });
  }

  return connections;
}

async function collectWindows() {
  const statsCommand = [
    "$ErrorActionPreference='Stop'",
    "$stats = [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | ForEach-Object { $s = $_.GetIPStatistics(); [PSCustomObject]@{ Name = $_.Name; BytesReceived = $s.BytesReceived; BytesSent = $s.BytesSent; PacketsReceived = ($s.UnicastPacketsReceived + $s.NonUnicastPacketsReceived); PacketsSent = ($s.UnicastPacketsSent + $s.NonUnicastPacketsSent) } }",
    "ConvertTo-Json -InputObject @($stats) -Compress",
  ].join("; ");
  const [{ stdout: netstatOutput }, { stdout: statsOutput }] = await Promise.all([
    execFileAsync("netstat", ["-ano"], { windowsHide: true }),
    execFileAsync(
      "powershell.exe",
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", statsCommand],
      { windowsHide: true, timeout: 10000, maxBuffer: 1024 * 1024 },
    ),
  ]);

  return {
    connections: parseNetstatOutput(netstatOutput),
    interfaces: parseWindowsInterfaceStatistics(statsOutput),
  };
}

async function collectMac() {
  const { stdout } = await execFileAsync("netstat", ["-anv", "-p", "tcp"]);
  const connections = [];

  for (const line of stdout.split(/\r?\n/)) {
    const fields = line.trim().split(/\s+/);
    if (!/^tcp/.test(fields[0]) || fields.length < 5) continue;
    const local = parseEndpoint(fields[3]);
    const remote = parseEndpoint(fields[4]);
    connections.push({
      protocol: "TCP",
      state: fields[5] || "",
      localAddress: local.address,
      localPort: local.port,
      remoteAddress: remote.address,
      remotePort: remote.port,
      processName: "",
      pid: "",
    });
  }

  return { connections, interfaces: [] };
}

export async function collectSnapshot() {
  const platform = os.platform();
  let result;

  if (platform === "linux") result = await collectLinux();
  else if (platform === "win32") result = await collectWindows();
  else if (platform === "darwin") result = await collectMac();
  else result = { connections: [], interfaces: [] };

  const ports = new Map();
  for (const connection of result.connections) {
    if (!connection.localPort) continue;
    const key = `${connection.protocol}:${connection.localPort}`;
    const existing = ports.get(key) || {
      protocol: connection.protocol,
      port: connection.localPort,
      connections: 0,
      states: new Set(),
      processes: new Set(),
    };
    existing.connections += 1;
    if (connection.state) existing.states.add(connection.state);
    if (connection.processName) existing.processes.add(connection.processName);
    ports.set(key, existing);
  }

  return {
    timestamp: new Date().toISOString(),
    hostname: os.hostname(),
    platform,
    interfaces: result.interfaces,
    connections: result.connections,
    ports: [...ports.values()].map((item) => ({
      protocol: item.protocol,
      port: item.port,
      connections: item.connections,
      states: [...item.states],
      processes: [...item.processes],
    })),
  };
}
