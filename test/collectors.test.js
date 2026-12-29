import test from "node:test";
import assert from "node:assert/strict";
import {
  parseEndpoint,
  parseSsOutput,
  parseWindowsInterfaceStatistics,
} from "../src/collectors.js";

test("parseEndpoint supports IPv4 and IPv6", () => {
  assert.deepEqual(parseEndpoint("127.0.0.1:3000"), {
    address: "127.0.0.1",
    port: "3000",
  });
  assert.deepEqual(parseEndpoint("[::1]:443"), {
    address: "::1",
    port: "443",
  });
});

test("parseSsOutput parses TCP and UDP rows", () => {
  const output = [
    'tcp ESTAB 0 0 127.0.0.1:3000 127.0.0.1:51000 users:(("node",pid=1234,fd=18))',
    'udp UNCONN 0 0 0.0.0.0:68 0.0.0.0:* users:(("dhclient",pid=77,fd=3))',
  ].join("\n");

  const connections = parseSsOutput(output);
  assert.equal(connections.length, 2);
  assert.equal(connections[0].protocol, "TCP");
  assert.equal(connections[0].localPort, "3000");
  assert.equal(connections[0].processName, "node");
  assert.equal(connections[1].protocol, "UDP");
  assert.equal(connections[1].localPort, "68");
  assert.equal(connections[1].pid, "77");
});

test("parseWindowsInterfaceStatistics parses one or many adapters", () => {
  const singleAdapter = JSON.stringify({
    Name: "Wi-Fi",
    ReceivedBytes: 4096,
    OutboundBytes: 2048,
    ReceivedUnicastPackets: 20,
    ReceivedBroadcastPackets: 2,
    ReceivedMulticastPackets: 3,
    OutboundUnicastPackets: 10,
    OutboundBroadcastPackets: 1,
    OutboundMulticastPackets: 4,
  });
  const parsedSingle = parseWindowsInterfaceStatistics(singleAdapter);
  assert.deepEqual(parsedSingle, [{
    name: "Wi-Fi",
    rxBytes: 4096,
    txBytes: 2048,
    rxPackets: 25,
    txPackets: 15,
  }]);

  const parsedMultiple = parseWindowsInterfaceStatistics(
    JSON.stringify([{ Name: "Ethernet", ReceivedBytes: 1, OutboundBytes: 2 }]),
  );
  assert.equal(parsedMultiple[0].name, "Ethernet");
  assert.equal(parsedMultiple[0].rxBytes, 1);
  assert.equal(parsedMultiple[0].txBytes, 2);

  const parsedDotNetStats = parseWindowsInterfaceStatistics(JSON.stringify({
    Name: "Ethernet",
    BytesReceived: 600,
    BytesSent: 900,
    PacketsReceived: 6,
    PacketsSent: 9,
  }));
  assert.deepEqual(parsedDotNetStats, [{
    name: "Ethernet",
    rxBytes: 600,
    txBytes: 900,
    rxPackets: 6,
    txPackets: 9,
  }]);
});
