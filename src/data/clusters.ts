/** The networks being taken over. Addresses match the commands of the missions. */

export type NodeRole =
  | 'origin'
  | 'gateway'
  | 'directory'
  | 'database'
  | 'camera'
  | 'watcher'
  | 'voice'
  | 'bus'
  | 'radar'
  | 'plc'
  | 'broker'
  | 'crown';

export interface ClusterNode {
  label: string;
  addr: string;
  service: string;
  role: NodeRole;
  /** 0..1 across and down the graph */
  x: number;
  y: number;
  /** The node the intrusion reaches it from */
  from: number;
  /** How it is taken. Only shown once it has been. */
  via: string;
  /** Machines behind it */
  hosts: number;
}

export interface Cluster {
  zones: [string, string, string, string];
  /** In the order they fall */
  nodes: ClusterNode[];
  /** Links that exist but are not part of the way in */
  links: Array<[number, number]>;
}

const C2 = (via: string): ClusterNode => ({
  label: 'BW-GHOST-C2', addr: 'ephemeral', service: 'operator', role: 'origin', x: 0.075, y: 0.5, from: -1, via, hosts: 0,
});

/** Right edge of the first three zones */
export const ZONE_EDGES = [0.185, 0.44, 0.72];

export const CLUSTERS: Record<string, Cluster> = {
  'MARUBISHI-FIN-CLUSTER': {
    zones: ['OPERATOR', 'DMZ', 'CORE LAN', 'VAULT'],
    nodes: [
      C2('wg0 // 4 hops'),
      { label: 'EDGE-ENVOY-GW', addr: '10.44.0.1', service: 'WireGuard 51820', role: 'gateway', x: 0.31, y: 0.58, from: 0, via: 'rogue WireGuard peer', hosts: 9 },
      { label: 'KRB5-AD-DC01', addr: '10.44.8.4', service: 'LDAP 389 / KRB5 88', role: 'directory', x: 0.58, y: 0.3, from: 1, via: 'svc_fin ticket replay', hosts: 14 },
      { label: 'PGSQL-VAULT', addr: '10.44.12.9', service: 'PostgreSQL 5432', role: 'database', x: 0.88, y: 0.22, from: 2, via: 'port-forward 15432', hosts: 6 },
      { label: 'B2-VAULT-MUX', addr: '10.44.20.14', service: 'RTSP 554', role: 'camera', x: 0.58, y: 0.8, from: 1, via: 'camera mux tapped', hosts: 11 },
      { label: 'SOC-SCAN-NET', addr: '10.44.250.0/24', service: 'active probe', role: 'watcher', x: 0.31, y: 0.17, from: 1, via: 'probes blackholed', hosts: 8 },
      { label: 'SWIFT-ALLIANCE', addr: '10.44.12.15', service: 'MT103 8443 / HSM', role: 'crown', x: 0.88, y: 0.72, from: 3, via: 'digest re-signed', hosts: 4 },
    ],
    links: [[2, 6]],
  },
  'STEPPE-IXP-CORE': {
    zones: ['TAP', 'IXP FABRIC', 'VOICE CORE', 'SUBSCRIBER'],
    nodes: [
      C2('eth1.408 // VLAN tap'),
      { label: 'IXP-GW-408', addr: '172.28.40.1', service: 'BGP 179', role: 'gateway', x: 0.31, y: 0.58, from: 0, via: '802.1Q trunk joined', hosts: 12 },
      { label: 'SBC-CORE04', addr: '172.28.40.4', service: 'SIP 5060', role: 'voice', x: 0.58, y: 0.3, from: 1, via: 'LLDP neighbour mapped', hosts: 9 },
      { label: 'HIDDEN-PBX', addr: '185.19.82.4', service: 'AS 64515', role: 'crown', x: 0.88, y: 0.24, from: 2, via: 'RTP stream mirrored', hosts: 3 },
      { label: 'RTP-MEDIA-GW', addr: '172.28.40.12', service: 'UDP 16384-32767', role: 'bus', x: 0.58, y: 0.8, from: 1, via: 'promiscuous capture', hosts: 13 },
      { label: 'CARRIER-NOC', addr: '172.28.40.200', service: 'NetFlow collector', role: 'watcher', x: 0.31, y: 0.17, from: 1, via: 'MAC rotated, no echo', hosts: 7 },
      { label: 'SILO3-CAM', addr: '185.19.82.19', service: 'RTSP 554', role: 'camera', x: 0.88, y: 0.74, from: 3, via: 'same prefix as the PBX', hosts: 2 },
    ],
    links: [[4, 3]],
  },
  'SECTOR09-DEFENSE-GRID': {
    zones: ['TAP', 'PERIMETER', 'VEHICLE BUS', 'WEAPON'],
    nodes: [
      C2('eth2 // br0'),
      { label: 'GUARD-NVR', addr: '192.168.88.10', service: 'RTSP 554', role: 'camera', x: 0.31, y: 0.22, from: 0, via: '60 s loop published', hosts: 8 },
      { label: 'HT233-CAN-BR', addr: '00:1b:1b:44:09:a1', service: 'CAN over Ethernet', role: 'bus', x: 0.31, y: 0.78, from: 0, via: 'bridge table match', hosts: 5 },
      { label: 'HT233-DSP', addr: 'CAN 0x7DF', service: 'UDS session', role: 'radar', x: 0.58, y: 0.78, from: 2, via: 'diagnostic session 0x03', hosts: 4 },
      { label: 'HQ9-ENGAGE', addr: 'CAN 0x1F0-0x7F0', service: 'fire control', role: 'crown', x: 0.88, y: 0.72, from: 3, via: 'waveform table replaced', hosts: 8 },
      { label: 'S7-PLC-GW', addr: '10.77.9.1', service: 'Modbus 502', role: 'plc', x: 0.58, y: 0.28, from: 2, via: 'register 4160 readable', hosts: 7 },
      { label: 'PLC-WATCHDOG', addr: '10.77.9.254', service: 'heartbeat 5020', role: 'watcher', x: 0.88, y: 0.24, from: 5, via: 'heartbeat mirrored', hosts: 7 },
    ],
    links: [[6, 4]],
  },
  'BAKU-METRO-UTMC': {
    zones: ['OPERATOR', 'TRANSIT', 'UTMC LAN', 'ROADSIDE'],
    nodes: [
      C2('ssh jump // 2 hops'),
      { label: 'IST-GW', addr: 'ist-gw.net', service: 'SSH 22', role: 'gateway', x: 0.31, y: 0.5, from: 0, via: 'jump host, ops key', hosts: 6 },
      { label: 'UTMC-BASTION', addr: 'baku-utmc.az', service: 'SSH 22', role: 'directory', x: 0.58, y: 0.26, from: 1, via: 'admin session', hosts: 12 },
      { label: 'E119-CAM03', addr: '10.80.14.9', service: 'RTSP 554', role: 'camera', x: 0.88, y: 0.17, from: 2, via: 'port-forward 8554', hosts: 9 },
      { label: 'UTMC-BROKER', addr: '10.80.2.10', service: 'MQTT 8883', role: 'broker', x: 0.58, y: 0.78, from: 2, via: 'QoS 2 publish accepted', hosts: 14 },
      { label: 'GATE07-ANPR', addr: '10.80.99.7', service: 'plate reader', role: 'watcher', x: 0.88, y: 0.5, from: 4, via: 'plate whitelisted', hosts: 3 },
      { label: 'GATE07-OPCUA', addr: '10.80.99.7', service: 'OPC-UA 8443', role: 'crown', x: 0.88, y: 0.83, from: 4, via: 'barrier coil writable', hosts: 4 },
    ],
    links: [[1, 4]],
  },
};
