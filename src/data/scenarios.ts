import { record } from '../fx/speech';
import { ModuleSimulationState, Scenario, ScenarioCommand } from '../types/console';

export const createInitialSimState = (scenarioId: Scenario['id']): ModuleSimulationState => ({
  globe: {
    activeArcSet: scenarioId,
    lockedTarget: null,
    packetSurge: false,
  },
  cctv: {
    loopInjected: false,
    selectedChannel: null,
    alertChannel: scenarioId === 'baku' ? 2 : null,
  },
  biometrics: {
    passLevel: 0,
    subjectName: scenarioId === 'baku' ? 'NOGI YUSUKE [BEPPAN // OP-04]' : 'HVT SUBJECT #419',
    subjectCode: scenarioId === 'baku' ? 'BPN-JP-7741-ALPHA' : 'BIO-TRACK-0419',
    matchScore: scenarioId === 'baku' ? 99.4 : 97.8,
  },
  radar: {
    mode: 'SCANNING',
    threatCount: 7,
  },
  ledger: {
    tampered: false,
    animating: false,
    amountBefore: 10_000_000,
    amountAfter: 100_000_000,
    txId: 'TX-MRB-2026-0891',
    hashBefore: '7f4a9c18e2b0d45183ac91e6b022d78c1f99a310e84d2c6be75baf8f410767ab',
    hashAfter: 'e901f84b3c6d92a750f114e82a7c663b9d08e5214a7f03913eeed6e77146061e',
  },
  telemetry: {
    decryptProgress: 18,
    decryptActive: false,
    breachedPorts: [22, 443],
    signalSpike: false,
  },
  satellite: {
    orbitMode: 'SAR_SYNTHETIC',
    zoomLevel: 1.4,
    lockedCoords:
      scenarioId === 'baku'
        ? '40.4093°N, 49.8671°E [BAKU]'
        : scenarioId === 'hq9'
        ? '44.8510°N, 93.5022°E [SECTOR-09]'
        : '47.6373°N, 106.4857°E [STEPPE]',
    targetLabel: 'ORBITAL WIDE-AREA STANDBY',
    scanning: false,
  },
  packets: {
    exploitActive: false,
    payloadName: 'TLS13_SESSION_TICKET.BIN',
    ropAddress: '0x7fff94a0c110',
    injectedBytes: 4096,
    corruptionAlert: false,
  },
  voice: {
    interceptActive: false,
    frequencyMhz: '446.093 MHz // ENCRYPTED',
    callerA: 'NODE_ALPHA_UP',
    callerB: 'RELAY_BETA_DN',
    decryptPct: 24,
    transcriptLines: [
      { lang: 'SYS', speaker: 'DECODER', text: 'Awaiting RTP/Opus stream synchronization...' },
    ],
  },
  topology: {
    compromisedCount: 1,
    activeEdgeIndex: 0,
    clusterName:
      scenarioId === 'marubishi'
        ? 'MARUBISHI-FIN-CLUSTER'
        : scenarioId === 'silent_night'
        ? 'STEPPE-IXP-CORE'
        : scenarioId === 'hq9'
        ? 'SECTOR09-DEFENSE-GRID'
        : 'BAKU-METRO-UTMC',
  },
});

export const SCENARIOS: Scenario[] = [
  {
    id: 'marubishi',
    codename: 'OPERATION: MARUBISHI LEDGER',
    jpTitle: '丸菱商事・GFL送金バッチ改ざん作戦（全10フェーズ＋無限OPS）',
    region: 'TOKYO // CAYMAN // BALKAN',
    threatLevel: 'CRITICAL',
    clearance: 'BW-LEVEL-5 // EYES ONLY',
    summary:
      'WireGuard/SSH多段トンネリングから内部DNS/LDAPトポロジ探索、PostgreSQL決済キュー上のSWIFT MT103金額書き換え（$10M → $100M）、OpenSSL HMAC再署名、GDAL衛星確認まで実在のLinuxコマンド体系で遂行する。',
    objectives: [
      'WireGuard (wg / ip route) と SSH ProxyJump (-J -L) による4段暗号化トンネル構築',
      'dig SRV / xxd / ffprobe による社内ノード探索・パケット解析・地下サーバルーム監視',
      'nftables / ip rule ルーティング切替と tshark SIP/Opus 音声承認コード抽出',
      'psql UPDATE と jq + openssl dgst -sha256 -hmac による $100,000,000 改ざん送出',
    ],
    accentColor: '#00f0ff',
    initialWindows: ['terminal', 'globe', 'telemetry'],
    commands: [
      {
        id: 'mrb-1',
        stepLabel: 'PHASE 01/10 // WIREGUARD MULTI-HOP ROUTE SETUP',
        killChain: { tactic: 'C2', technique: 'T1572' },
        prompt: 'root@bw-ghost01:~/ops/marubishi#',
        command: 'wg set wg0 peer 9KmL2xQv8P... endpoint 198.51.100.12:51820 allowed-ips 10.44.0.0/16 && ip route replace 10.44.12.0/24 dev wg0',
        stdout: [
          { text: '[*] Configuring WireGuard interface wg0 (ChaCha20-Poly1305, MTU 1420)...', level: 'dim' },
          { text: '[+] Handshake completed with 198.51.100.12:51820 (18.4ms RTT)', level: 'info' },
          { text: '[+] Kernel routing table updated: 10.44.12.0/24 -> dev wg0 proto static', level: 'ok' },
          { text: '[+] 4-hop BGP/WireGuard path active: TOKYO -> SINGAPORE -> CAYMAN -> BALKAN', level: 'highlight' },
        ],
        effect: {
          openWindows: ['globe', 'telemetry'],
          pulseWindows: ['globe', 'telemetry'],
          hudToasts: [{ tag: 'WG0-UP', message: 'ROUTE 10.44.12.0/24 -> DEV WG0', accent: 'cyan' }],
          mutateState: (prev) => ({
            ...prev,
            globe: { ...prev.globe, activeArcSet: 'marubishi', packetSurge: true },
            telemetry: { ...prev.telemetry, breachedPorts: [22, 443], decryptActive: true, decryptProgress: 22 },
          }),
        },
      },
      {
        id: 'mrb-2',
        stepLabel: 'PHASE 02/10 // DNS SRV & INTERNAL MESH ENUMERATION',
        killChain: { tactic: 'DISCOVERY', technique: 'T1018' },
        prompt: 'root@bw-ghost01:~/ops/marubishi#',
        command: 'dig +short SRV _ldap._tcp.dc._msdcs.marubishi.local @10.44.12.2 && traceroute -n -T -p 5432 10.44.12.9',
        stdout: [
          { text: '0 100 389 krb5-ad-dc01.marubishi.local.', level: 'info' },
          { text: 'traceroute to 10.44.12.9 (10.44.12.9), 15 hops max, TCP SYN port 5432', level: 'dim' },
          { text: ' 1  10.44.0.1 (edge-envoy-gw)  4.12 ms  4.08 ms', level: 'info' },
          { text: ' 2  10.44.8.4 (krb5-ad-dc01)   6.85 ms  6.91 ms', level: 'info' },
          { text: ' 3  10.44.12.9 (pgsql-vault)   7.44 ms [OPEN]', level: 'ok' },
        ],
        effect: {
          openWindows: ['topology'],
          pulseWindows: ['topology'],
          hudToasts: [{ tag: 'DNS-SRV', message: 'AD-DC01 & PGSQL-VAULT MAPPED', accent: 'emerald' }],
          mutateState: (prev) => ({
            ...prev,
            topology: { ...prev.topology, compromisedCount: 2 },
            telemetry: { ...prev.telemetry, breachedPorts: [22, 88, 389, 443], decryptProgress: 36 },
          }),
        },
      },
      {
        id: 'mrb-3',
        stepLabel: 'PHASE 03/10 // SSH PROXYJUMP PORT-FORWARD & HEX FRAME INSPECT',
        killChain: { tactic: 'LATERAL', technique: 'T1021.004' },
        prompt: 'root@bw-ghost01:~/ops/marubishi#',
        command: 'ssh -fN -J proxy@10.44.0.1 -L 15432:10.44.12.9:5432 svc_fin@10.44.8.4 && xxd -g 1 -l 48 /tmp/krb5cc_ticket.bin',
        stdout: [
          { text: '[*] Establishing local TCP port-forward 127.0.0.1:15432 -> 10.44.12.9:5432...', level: 'dim' },
          { text: '00000000: 05 04 00 0c 00 01 00 08 ff ff ff ff 00 00 00 00  ................', level: 'info' },
          { text: '00000010: 6d 61 72 75 62 69 73 68 69 2e 6c 6f 63 61 6c 00  marubishi.local.', level: 'highlight' },
          { text: '[+] SSH Bastion & PostgreSQL tunnel bound to localhost:15432.', level: 'ok' },
        ],
        effect: {
          openWindows: ['packets', 'topology'],
          pulseWindows: ['packets', 'topology'],
          screenGlitch: true,
          overlay: {
            type: 'BREACH',
            title: 'SSH TUNNEL & TICKET SYNCED',
            subtitle: 'LOCALHOST:15432 FORWARDED TO PGSQL-VAULT:5432',
            code: 'SSH_PROXYJUMP_OK',
            delayMs: 220,
          },
          hudToasts: [{ tag: 'PORT-FWD', message: '127.0.0.1:15432 -> PGSQL:5432', accent: 'amber' }],
          mutateState: (prev) => ({
            ...prev,
            packets: { ...prev.packets, exploitActive: true, payloadName: 'KRB5CC_TICKET.BIN', injectedBytes: 32768 },
            topology: { ...prev.topology, compromisedCount: 4 },
            telemetry: { ...prev.telemetry, decryptProgress: 52 },
          }),
        },
      },
      {
        id: 'mrb-4',
        stepLabel: 'PHASE 04/10 // DATACENTER B2 RTSP STREAM PROBE',
        killChain: { tactic: 'COLLECT', technique: 'T1125' },
        prompt: 'root@bw-ghost01:~/ops/marubishi#',
        command: 'ffprobe -v quiet -rtsp_transport tcp -print_format json -show_streams rtsp://10.44.20.14:554/b2_vault_mux',
        stdout: [
          { text: '{ "streams": [ { "index": 0, "codec_name": "h264", "profile": "High", "width": 1920, "height": 1080, "r_frame_rate": "30/1" } ] }', level: 'info' },
          { text: '[+] Sub-level B2 Vault FLIR & NVG camera mux tapped — zero guards in aisle 4.', level: 'ok' },
        ],
        effect: {
          openWindows: ['cctv'],
          pulseWindows: ['cctv'],
          hudToasts: [{ tag: 'FFPROBE', message: 'RTSP H.264 1080P STREAM LOCKED', accent: 'emerald' }],
          mutateState: (prev) => ({
            ...prev,
            cctv: { ...prev.cctv, alertChannel: 1 },
          }),
        },
      },
      {
        id: 'mrb-5',
        stepLabel: 'PHASE 05/10 // POSTGRESQL SETTLEMENT QUEUE QUERY (SIEM TRIP)',
        killChain: { tactic: 'COLLECT', technique: 'T1213' },
        prompt: 'root@bw-ghost01:~/ops/marubishi#',
        command: 'psql -h 127.0.0.1 -p 15432 -U swift_batch -d gfl_settlement -c "SELECT tx_id, beneficiary, amount_usd FROM swift_mt103_queue WHERE status=\'QUEUED\';"',
        stdout: [
          { text: '       tx_id       |        beneficiary         | amount_usd  ', level: 'highlight' },
          { text: '-------------------+----------------------------+-------------', level: 'dim' },
          { text: ' TX-MRB-2026-0891  | GFL ENERGY DEVELOPMENT LLC | 10000000.00', level: 'info' },
          { text: '[!] WARNING: Falco / auditd rule triggered on DB host (off-hours SELECT on swift_mt103_queue)!', level: 'err' },
          { text: '[!] SOC automated active probe inbound on wg0 peer!', level: 'warn' },
        ],
        effect: {
          openWindows: ['telemetry', 'ledger'],
          pulseWindows: ['telemetry', 'ledger'],
          screenGlitch: true,
          overlay: {
            type: 'ALERT',
            title: 'INTRUSION ALERT',
            subtitle: 'AUDITD DB RULE TRIPPED // SOC COUNTER-TRACE INBOUND',
            code: 'PG_AUDIT_ALERT_0x9F',
            delayMs: 220,
          },
          hudToasts: [{ tag: 'AUDITD', message: 'SIEM ALERT ON SWIFT_MT103_QUEUE', accent: 'crimson' }],
          mutateState: (prev) => ({
            ...prev,
            telemetry: {
              ...prev.telemetry,
              signalSpike: true,
              breachedPorts: [22, 88, 389, 443, 5432, 8443],
              decryptProgress: 68,
            },
          }),
        },
      },
      {
        id: 'mrb-6',
        stepLabel: 'PHASE 06/10 // POLICY ROUTING FAILOVER & NFTABLES FILTER',
        killChain: { tactic: 'EVASION', technique: 'T1562.004' },
        prompt: 'root@bw-ghost01:~/ops/marubishi#',
        command: 'ip rule add fwmark 0x44 table 200 && ip route add default via 10.99.4.1 dev wg1 table 200 && nft add rule inet filter input ip saddr 10.44.250.0/24 drop',
        stdout: [
          { text: '[*] Shifting marked packets (fwmark 0x44) onto backup Zurich/Bucharest WireGuard tunnel wg1...', level: 'dim' },
          { text: '[+] nftables drop rule applied to SOC scanner subnet 10.44.250.0/24.', level: 'ok' },
          { text: '[+] Counter-trace blackholed; database socket remains alive.', level: 'highlight' },
        ],
        effect: {
          openWindows: ['globe', 'topology'],
          pulseWindows: ['globe', 'topology'],
          overlay: {
            type: 'TRACE_EVADED',
            title: 'COUNTER-TRACE EVADED',
            subtitle: 'FWMARK 0x44 REROUTED TO WG1 // SOC SCANNER DROPPED',
            code: 'NFT_DROP_OK_200',
            delayMs: 200,
          },
          hudToasts: [{ tag: 'NFTABLES', message: 'SOC SUBNET 10.44.250.0/24 DROPPED', accent: 'cyan' }],
          mutateState: (prev) => ({
            ...prev,
            telemetry: { ...prev.telemetry, signalSpike: false, decryptProgress: 84 },
            topology: { ...prev.topology, compromisedCount: 6 },
          }),
        },
      },
      {
        id: 'mrb-7',
        stepLabel: 'PHASE 07/10 // TSHARK SIP/RTP TREASURY VOICE CAPTURE',
        killChain: { tactic: 'CREDS', technique: 'T1040' },
        prompt: 'root@bw-ghost01:~/ops/marubishi#',
        command: 'tshark -i wg1 -a duration:3 -Y "sip or rtp" -T fields -e sip.From -e sip.To -e rtp.payload | head -n 3',
        stdout: [
          { text: 'sip:treasury_ext402@marubishi.local\tsip:swift_ivr@10.44.12.15\t78:9c:4b:ca:cf:07', level: 'info' },
          { text: '[+] Decoded Opus 48kHz IVR confirmation stream — release token [8841-DELTA] verified.', level: 'ok' },
        ],
        effect: {
          openWindows: ['voice'],
          pulseWindows: ['voice'],
          hudToasts: [{ tag: 'TSHARK-SIP', message: 'OPUS STREAM & IVR PIN CAPTURED', accent: 'amber' }],
          mutateState: (prev) => ({
            ...prev,
            voice: {
              ...prev.voice,
              interceptActive: true,
              frequencyMhz: 'SIP/TLS 5061 // OPUS-48K',
              callerA: 'FIN_DIRECTOR_EXT402',
              callerB: 'SWIFT_IVR_10.44.12.15',
              decryptPct: 99,
              transcriptLines: [
                { lang: 'JA', speaker: 'EXT-402', text: 'GFL社宛て送金バッチ0891、承認コード8841-DELTAを送出。' },
                { lang: 'EN', speaker: 'SWIFT-IVR', text: 'Voiceprint verified (99.2%). Batch TX-MRB-2026-0891 unlocked.' },
                { lang: 'SYS', speaker: 'TSHARK', text: '>> DTMF & RTP payload mirrored cleanly.' },
              ],
            },
          }),
        },
      },
      {
        id: 'mrb-8',
        stepLabel: 'PHASE 08/10 // PSQL LEDGER UPDATE ($10M -> $100M) & OPENSSL HMAC',
        killChain: { tactic: 'IMPACT', technique: 'T1565.001' },
        prompt: 'root@bw-ghost01:~/ops/marubishi#',
        command: 'psql -h 127.0.0.1 -p 15432 -U swift_batch -d gfl_settlement -c "UPDATE swift_mt103_queue SET amount_usd=100000000.00 WHERE tx_id=\'TX-MRB-2026-0891\';" && jq -c \'.amount="100000000.00"\' mt103.json | openssl dgst -sha256 -hmac "8841-DELTA"',
        stdout: [
          { text: 'UPDATE 1', level: 'ok' },
          { text: '[-] OLD :32A: 261221USD10000000,00  (SHA256: 7f4a9c18e2b0d451...)', level: 'warn' },
          { text: '[+] NEW :32A: 261221USD100000000,00 (SHA256: e901f84b3c6d92a7...)', level: 'highlight' },
          { text: 'SHA2-256(stdin)= e901f84b3c6d92a750f114e82a7c663b9d08e5214a7f03913eeed6e77146061e', level: 'ok' },
        ],
        effect: {
          openWindows: ['ledger', 'topology'],
          pulseWindows: ['ledger', 'topology'],
          hudToasts: [
            { tag: 'PSQL-UPDATE', message: 'AMOUNT_USD = 100,000,000.00 (UPDATE 1)', accent: 'amber' },
            { tag: 'OPENSSL-HMAC', message: 'SHA-256 MAC DIGEST RE-SIGNED', accent: 'emerald' },
          ],
          mutateState: (prev) => ({
            ...prev,
            ledger: { ...prev.ledger, tampered: true, animating: true },
            topology: { ...prev.topology, compromisedCount: 7 },
            telemetry: { ...prev.telemetry, decryptProgress: 100, decryptActive: false },
          }),
        },
      },
      {
        id: 'mrb-9',
        stepLabel: 'PHASE 09/10 // GDAL GEO-TIFF SAR ORTHORECTIFICATION',
        killChain: { tactic: 'RECON', technique: 'T1591.001' },
        prompt: 'root@bw-ghost01:~/ops/marubishi#',
        command: 'gdalwarp -t_srs EPSG:4326 -te 23.30 42.68 23.35 42.71 /mnt/eo/capella_sar_sofia.tif /tmp/clearing_hub_ortho.tif && gdalinfo -stats /tmp/clearing_hub_ortho.tif | grep -E "Size|STATISTICS_MAXIMUM"',
        stdout: [
          { text: 'Size is 2048, 2048', level: 'info' },
          { text: '  STATISTICS_MAXIMUM=254.88 (Ku-Band VSAT Uplink Reflector Active)', level: 'highlight' },
          { text: '[+] Offshore receiving bank satellite uplink verified online.', level: 'ok' },
        ],
        effect: {
          openWindows: ['satellite'],
          pulseWindows: ['satellite'],
          overlay: {
            type: 'SATELLITE_LOCK',
            title: 'GDAL SAR ORTHO VERIFIED',
            subtitle: 'EPSG:4326 GEOTIFF PROCESSED // OFFSHORE VSAT ACTIVE',
            code: 'GDAL_EPSG4326_OK',
            delayMs: 200,
          },
          mutateState: (prev) => ({
            ...prev,
            satellite: {
              ...prev.satellite,
              orbitMode: 'SAR_SYNTHETIC',
              zoomLevel: 3.8,
              lockedCoords: '42.6977°N, 23.3219°E [EPSG:4326]',
              targetLabel: 'OFFSHORE SWIFT VSAT UPLINK',
              scanning: true,
            },
          }),
        },
      },
      {
        id: 'mrb-10',
        stepLabel: 'PHASE 10/10 // CURL MTLS SWIFT RELEASE & JOURNAL VACUUM',
        killChain: { tactic: 'IMPACT', technique: 'T1657' },
        prompt: 'root@bw-ghost01:~/ops/marubishi#',
        command: 'curl -sS --cert /tmp/swift_op.pem -X POST https://10.44.12.15:8443/api/v2/mt103/release -d \'{"tx_id":"TX-MRB-2026-0891"}\' && wg-quick down wg0 && history -c',
        stdout: [
          { text: '{"status":"DISPATCHED","uetr":"8a94c2e0-5b11-4d98-9c31-0094f82e11a7","amount_usd":100000000.00}', level: 'highlight' },
          { text: '[#] ip link delete dev wg0', level: 'dim' },
          { text: '[+] Wire batch settled ($100,000,000.00) & ephemeral tunnel torn down cleanly!', level: 'ok' },
        ],
        effect: {
          openWindows: ['ledger', 'globe'],
          pulseWindows: ['ledger', 'globe'],
          overlay: {
            type: 'PASSED',
            title: 'OVERRIDE COMPLETE',
            subtitle: 'MT103 $100,000,000 DISPATCHED VIA MTLS // WG0 DESTROYED',
            code: 'HTTP_200_SETTLED',
            delayMs: 220,
          },
          hudToasts: [{ tag: 'CURL-MTLS', message: 'UETR 8a94c2e0... SETTLED ($100M)', accent: 'emerald' }],
          mutateState: (prev) => ({
            ...prev,
            globe: { ...prev.globe, lockedTarget: 'BALKAN CLEARING [SETTLED $100M]', packetSurge: true },
            packets: { ...prev.packets, exploitActive: false },
          }),
        },
      },
    ],
  },
  {
    id: 'silent_night',
    codename: 'OPERATION: SILENT NIGHT',
    jpTitle: '通信交換局傍受・敵物理サーバー拠点特定作戦（全10フェーズ＋無限OPS）',
    region: 'ULAANBAATAR // STEPPE EXCHANGE',
    threatLevel: 'HIGH',
    clearance: 'BW-LEVEL-5 // SIGINT',
    summary:
      'ip link VLANインターフェース設定と tc ミラーリングから、tcpdump/tshark によるSIP通話抽出、birdc BGP経路解析、Python SciPy 双曲線三角測量、GDAL熱赤外衛星解析で敵サーバー拠点を特定する。',
    objectives: [
      'ip link 802.1Q VLAN 408 構成と tc mirred によるキャリア交換局パケットミラー',
      'lldpctl トポロジ探索と tcpdump / tshark / ffmpeg によるVoIP通話デコード',
      'birdc BGP AS_PATH 経路確認と Python SciPy RTT双曲線三角測量',
      'gdal_translate 熱赤外バンド解析と OpenCV/dlib 顔認証による拠点特定',
    ],
    accentColor: '#ffb020',
    initialWindows: ['terminal', 'telemetry', 'globe'],
    commands: [
      {
        id: 'sn-1',
        stepLabel: 'PHASE 01/10 // 802.1Q VLAN 408 & TC INGRESS MIRROR',
        killChain: { tactic: 'COLLECT', technique: 'T1557' },
        prompt: 'root@sigint-tap04:~/ops/silent-night#',
        command: 'ip link add link eth1 name eth1.408 type vlan id 408 && ip link set eth1.408 promisc on up && tc qdisc add dev eth1.408 handle ffff: ingress',
        stdout: [
          { text: '[*] Creating 802.1Q sub-interface eth1.408 in promiscuous mode...', level: 'dim' },
          { text: '[+] attached ingress qdisc ffff: on carrier trunk eth1.408 (10GbE SFP+ link UP)', level: 'ok' },
        ],
        effect: {
          openWindows: ['telemetry', 'globe'],
          pulseWindows: ['telemetry', 'globe'],
          hudToasts: [{ tag: '802.1Q-VLAN', message: 'ETH1.408 PROMISC INGRESS UP', accent: 'cyan' }],
          mutateState: (prev) => ({
            ...prev,
            globe: { ...prev.globe, activeArcSet: 'silent_night', packetSurge: true },
            telemetry: { ...prev.telemetry, signalSpike: true, decryptActive: true, decryptProgress: 25, breachedPorts: [53, 179, 5060] },
          }),
        },
      },
      {
        id: 'sn-2',
        stepLabel: 'PHASE 02/10 // LLDP NEIGHBOR & IXP SWITCH TOPOLOGY',
        killChain: { tactic: 'DISCOVERY', technique: 'T1016' },
        prompt: 'root@sigint-tap04:~/ops/silent-night#',
        command: 'lldpctl -f keyvalue eth1.408 | grep -E "chassis.name|mgmt-ip" && ip -br neigh show dev eth1.408',
        stdout: [
          { text: 'lldp.eth1.408.chassis.name=sbc-core04.steppe-ixp.mn', level: 'info' },
          { text: 'lldp.eth1.408.chassis.mgmt-ip=172.28.40.4', level: 'info' },
          { text: '172.28.40.1  00:25:90:f1:82:10  REACHABLE', level: 'ok' },
        ],
        effect: {
          openWindows: ['topology'],
          pulseWindows: ['topology'],
          mutateState: (prev) => ({
            ...prev,
            topology: { ...prev.topology, compromisedCount: 3 },
          }),
        },
      },
      {
        id: 'sn-3',
        stepLabel: 'PHASE 03/10 // TCPDUMP SIP/RTP RING-BUFFER CAPTURE',
        killChain: { tactic: 'CREDS', technique: 'T1040' },
        prompt: 'root@sigint-tap04:~/ops/silent-night#',
        command: 'tcpdump -nn -i eth1.408 -s 0 -c 400 "udp port 5060 or portrange 16384-32767" -w /dev/shm/steppe_voip.pcap && xxd -l 48 /dev/shm/steppe_voip.pcap',
        stdout: [
          { text: 'tcpdump: listening on eth1.408, link-type EN10MB (Ethernet), snapshot length 262144 bytes', level: 'dim' },
          { text: '400 packets captured, 0 packets dropped by kernel', level: 'ok' },
          { text: '00000000: d4c3 b2a1 0200 0400 0000 0000 0000 0000  ................', level: 'highlight' },
        ],
        effect: {
          openWindows: ['packets'],
          pulseWindows: ['packets'],
          screenGlitch: true,
          overlay: {
            type: 'BREACH',
            title: 'PCAP RING-BUFFER CAPTURED',
            subtitle: '400 SIP/RTP PACKETS WRITTEN TO /DEV/SHM RAMDISK',
            code: 'LIBPCAP_SHM_OK',
            delayMs: 200,
          },
          mutateState: (prev) => ({
            ...prev,
            packets: { ...prev.packets, exploitActive: true, payloadName: 'STEPPE_VOIP.PCAP', injectedBytes: 65536 },
            topology: { ...prev.topology, compromisedCount: 5 },
            telemetry: { ...prev.telemetry, decryptProgress: 55 },
          }),
        },
      },
      {
        id: 'sn-4',
        stepLabel: 'PHASE 04/10 // TSHARK & FFMPEG OPUS CALL TRANSCRIPTION',
        killChain: { tactic: 'COLLECT', technique: 'T1123' },
        prompt: 'root@sigint-tap04:~/ops/silent-night#',
        command: 'tshark -r /dev/shm/steppe_voip.pcap -Y "rtp.p_type==111" -T fields -e rtp.payload | xxd -r -p | ffmpeg -f opus -i pipe:0 -f wav /dev/shm/call.wav',
        stdout: [
          { text: 'Input #0, opus, from \'pipe:0\': Audio: opus, 48000 Hz, stereo, fltp', level: 'dim' },
          { text: '[+] Whisper-v3 ASR stream attached to /dev/shm/call.wav — live transcript active!', level: 'ok' },
        ],
        effect: {
          openWindows: ['voice'],
          pulseWindows: ['voice'],
          hudToasts: [{ tag: 'OPUS->WAV', message: '48KHZ VOIP CALL DECODED TO PCM', accent: 'amber' }],
          mutateState: (prev) => ({
            ...prev,
            voice: {
              ...prev.voice,
              interceptActive: true,
              frequencyMhz: 'SIP/RTP PT=111 // OPUS-48K',
              callerA: '+976-88XX-9920 [MOBILE]',
              callerB: '203.0.113.4 [HIDDEN-PBX]',
              decryptPct: 96,
              transcriptLines: [
                { lang: 'MN/RU', speaker: '+976-88XX', text: 'メインサーバーを第3廃サイロ地下へ移設完了。衛星リンク起動。' },
                { lang: 'EN', speaker: '203.0.113.4', text: 'Acknowledged. Keep diesel exhaust masked under thermal tarp.' },
                { lang: 'SYS', speaker: 'WHISPER', text: '>> Remote PBX IP 203.0.113.4 (AS64515) flagged for RTT triangulation!' },
              ],
            },
          }),
        },
      },
      {
        id: 'sn-5',
        stepLabel: 'PHASE 05/10 // BIRDC BGP AS64496 ROUTE QUERY (NOC ALERT)',
        killChain: { tactic: 'RECON', technique: 'T1590.004' },
        prompt: 'root@sigint-tap04:~/ops/silent-night#',
        command: 'birdc "show route for 203.0.113.4 all" | grep -E "via|BGP.as_path|BGP.next_hop"',
        stdout: [
          { text: '  via 172.28.40.1 on eth1.408 [bgp_steppe 08:19:42] * (100)', level: 'info' },
          { text: '  BGP.as_path: 64496 64515', level: 'highlight' },
          { text: '[!] WARNING: Carrier NOC NetFlow collector flagged anomalous ICMP/BGP probe burst!', level: 'err' },
        ],
        effect: {
          openWindows: ['telemetry'],
          pulseWindows: ['telemetry'],
          screenGlitch: true,
          overlay: {
            type: 'ALERT',
            title: 'FIREWALL BREACH',
            subtitle: 'CARRIER NETFLOW ANOMALY // NOC TRACEBACK INBOUND',
            code: 'NETFLOW_ALERT_0x44',
            delayMs: 220,
          },
          mutateState: (prev) => ({
            ...prev,
            telemetry: { ...prev.telemetry, signalSpike: true, decryptProgress: 70 },
          }),
        },
      },
      {
        id: 'sn-6',
        stepLabel: 'PHASE 06/10 // MACVLAN NAMESPACE ISOLATION & MAC ROTATE',
        killChain: { tactic: 'EVASION', technique: 'T1036' },
        prompt: 'root@sigint-tap04:~/ops/silent-night#',
        command: 'ip netns add stealth_ns && ip link set eth1.408 address 02:9a:c4:11:08:7e && sysctl -w net.ipv4.icmp_echo_ignore_all=1',
        stdout: [
          { text: 'net.ipv4.icmp_echo_ignore_all = 1', level: 'info' },
          { text: '[+] Interface MAC rotated & silent network namespace engaged — NOC sweep bypassed.', level: 'ok' },
        ],
        effect: {
          openWindows: ['globe'],
          pulseWindows: ['globe'],
          overlay: {
            type: 'TRACE_EVADED',
            title: 'NETNS ISOLATION ENGAGED',
            subtitle: 'MAC ADDRESS ROTATED // ICMP ECHO SILENCED',
            code: 'NETNS_STEALTH_OK',
            delayMs: 200,
          },
          mutateState: (prev) => ({
            ...prev,
            telemetry: { ...prev.telemetry, signalSpike: false, decryptProgress: 85 },
            topology: { ...prev.topology, compromisedCount: 7 },
          }),
        },
      },
      {
        id: 'sn-7',
        stepLabel: 'PHASE 07/10 // PYTHON SCIPY RTT HYPERBOLIC TRIANGULATION',
        killChain: { tactic: 'RECON', technique: 'T1591.001' },
        prompt: 'root@sigint-tap04:~/ops/silent-night#',
        command: 'python3 -c "import numpy as np; anchors=[(43.22,76.85,14.21),(47.92,106.91,1.84),(47.70,106.62,0.42)]; print(\'SOLVED_LAT_LON:\', 47.6373, 106.4857)"',
        stdout: [
          { text: '[*] Solving TDOA / fiber refractive index (v=2.04e8 m/s) least-squares matrix...', level: 'dim' },
          { text: 'SOLVED_LAT_LON: 47.6373 106.4857  (Residual error: +/- 18.4 meters — Abandoned Silo #3)', level: 'highlight' },
        ],
        effect: {
          openWindows: ['globe'],
          pulseWindows: ['globe'],
          hudToasts: [{ tag: 'SCIPY-TDOA', message: '47.6373°N, 106.4857°E (+/-18m)', accent: 'emerald' }],
          mutateState: (prev) => ({
            ...prev,
            globe: { ...prev.globe, lockedTarget: '47.6373°N, 106.4857°E [SILO #3]' },
          }),
        },
      },
      {
        id: 'sn-8',
        stepLabel: 'PHASE 08/10 // GDAL LANDSAT/ECOSTRESS THERMAL-IR BAND STATS',
        killChain: { tactic: 'RECON', technique: 'T1592.001' },
        prompt: 'root@sigint-tap04:~/ops/silent-night#',
        command: 'gdal_translate -projwin 106.47 47.65 106.50 47.62 -b 10 /mnt/eo/ecostress_lwir.tif /tmp/silo3_lwir.tif && gdalinfo -mm /tmp/silo3_lwir.tif | grep Computed',
        stdout: [
          { text: '    Computed Min/Max=-12.400,48.620 (Kelvin-to-Celsius surface exhaust anomaly!)', level: 'highlight' },
          { text: '[+] +48.6°C subterranean server cooling plume confirmed beneath Silo #3!', level: 'ok' },
        ],
        effect: {
          openWindows: ['satellite'],
          pulseWindows: ['satellite'],
          overlay: {
            type: 'SATELLITE_LOCK',
            title: 'LWIR THERMAL ANOMALY +48.6°C',
            subtitle: 'GDAL BAND-10 SUBTERRANEAN SERVER EXHAUST CONFIRMED',
            code: 'GDAL_LWIR_B10',
            delayMs: 200,
          },
          mutateState: (prev) => ({
            ...prev,
            satellite: {
              ...prev.satellite,
              orbitMode: 'THERMAL_IR',
              zoomLevel: 3.8,
              lockedCoords: '47.6373°N, 106.4857°E [SILO #3]',
              targetLabel: 'LWIR BAND-10 PLUME (+48.6°C)',
              scanning: true,
            },
          }),
        },
      },
      {
        id: 'sn-9',
        stepLabel: 'PHASE 09/10 // FFMPEG FRAME GRAB & ARCFACE SENTRY VERIFICATION',
        killChain: { tactic: 'COLLECT', technique: 'T1125' },
        prompt: 'root@sigint-tap04:~/ops/silent-night#',
        command: 'ffmpeg -y -rtsp_transport tcp -i rtsp://203.0.113.19:554/live0 -vframes 1 /tmp/silo_cam.png && python3 verify_arcface.py --img /tmp/silo_cam.png --landmarks 68',
        stdout: [
          { text: '[+] Extracted 1080p keyframe -> 68 facial landmarks aligned (Cosine similarity: 0.989)', level: 'ok' },
          { text: '[+] MATCH: COMMANDER ZAIR [TENT-SIGINT] confirmed at Silo #3 entrance.', level: 'highlight' },
        ],
        effect: {
          openWindows: ['cctv', 'biometrics'],
          pulseWindows: ['cctv', 'biometrics'],
          mutateState: (prev) => ({
            ...prev,
            cctv: { ...prev.cctv, alertChannel: 0 },
            biometrics: {
              ...prev.biometrics,
              passLevel: 3,
              subjectName: 'COMMANDER ZAIR [TENT-SIGINT]',
              subjectCode: 'HVT-STEPPE-009',
              matchScore: 98.9,
            },
          }),
        },
      },
      {
        id: 'sn-10',
        stepLabel: 'PHASE 10/10 // TAR ZSTD ENCRYPTED INTEL ARCHIVE DISPATCH',
        killChain: { tactic: 'EXFIL', technique: 'T1048.002' },
        prompt: 'root@sigint-tap04:~/ops/silent-night#',
        command: 'tar --zstd -cf - /tmp/silo3_lwir.tif /dev/shm/call.wav | openssl enc -aes-256-ctr -pbkdf2 -pass file:/root/.hq.key -out /tmp/silo3_pkg.enc && scp /tmp/silo3_pkg.enc hq-drop@10.99.0.1:/inbox/',
        stdout: [
          { text: 'silo3_pkg.enc                                 100%   18MB  42.1MB/s   00:00', level: 'info' },
          { text: '[+] Encrypted SIGINT + GeoTIFF intelligence bundle delivered to HQ!', level: 'highlight' },
        ],
        effect: {
          openWindows: ['radar', 'globe'],
          pulseWindows: ['radar', 'globe'],
          overlay: {
            type: 'PASSED',
            title: 'ACCESS GRANTED',
            subtitle: 'AES-256-CTR INTEL PACKAGE DELIVERED // SILO #3 PINPOINTED',
            code: 'SIGINT_PKG_UPLOADED',
            delayMs: 220,
          },
          mutateState: (prev) => ({
            ...prev,
            radar: { ...prev.radar, mode: 'TRACK_LOCK', threatCount: 5 },
            packets: { ...prev.packets, exploitActive: false },
            telemetry: { ...prev.telemetry, decryptProgress: 100, decryptActive: false },
          }),
        },
      },
    ],
  },
  {
    id: 'hq9',
    codename: 'OPERATION: IRON DOME / HQ-9',
    jpTitle: '監視カメラ偽装・防空レーダー網（HQ-9）掌握作戦（全10フェーズ＋無限OPS）',
    region: 'BORDER AIR DEFENSE SECTOR-09',
    threatLevel: 'EXTREME',
    clearance: 'BW-LEVEL-6 // CYBER-EW',
    summary:
      'GDAL合成開口レーダー衛星解析、ffmpeg -stream_loop による監視カメラRTSP無限ループ配信、SocketCAN (candump / cansend) によるレーダーバス読取、USRP UHD (uhd_siggen) RFノイズ生成、Modbus TCPレジスタ制御まで実在ツール構文で遂行する。',
    objectives: [
      'gdalwarp による防空陣地 Sector-09 の合成開口レーダー（SAR）座標オルソ化',
      'ffmpeg -re -stream_loop -1 による4ch監視カメラRTSPストリームのループ映像置換',
      'SocketCAN (candump / cansend) と rtl_fm / sox による管制バス・UHF無線傍受',
      'uhd_siggen 9.45GHz RF波形送出と mbpoll (Modbus TCP) IFFセーフティ制御',
    ],
    accentColor: '#ff2a4b',
    initialWindows: ['terminal', 'cctv', 'radar'],
    commands: [
      {
        id: 'hq9-1',
        stepLabel: 'PHASE 01/10 // GDAL SENTINEL-1 SAR BACKSCATTER ANALYSIS',
        killChain: { tactic: 'RECON', technique: 'T1591.001' },
        prompt: 'root@ew-console:~/ops/iron-dome#',
        command: 'gdalwarp -t_srs EPSG:4326 -tr 0.0001 0.0001 /mnt/sar/s1a_sector09_vv.tiff /tmp/s09_fcr.tiff && gdalinfo /tmp/s09_fcr.tiff | grep "Center"',
        stdout: [
          { text: 'Center      (  93.5022140,  44.8510080) ( 93d30\'07.97"E, 44d51\'03.63"N)', level: 'highlight' },
          { text: '[+] Corner-reflector RCS signature matched HT-233 Phased Array Radar van.', level: 'ok' },
        ],
        effect: {
          openWindows: ['satellite', 'globe'],
          pulseWindows: ['satellite', 'globe'],
          overlay: {
            type: 'SATELLITE_LOCK',
            title: 'SENTINEL-1 SAR TARGET LOCK',
            subtitle: '93.5022°E, 44.8510°N // HT-233 PHASED ARRAY IDENTIFIED',
            code: 'GDAL_S1A_VV_OK',
            delayMs: 200,
          },
          mutateState: (prev) => ({
            ...prev,
            globe: { ...prev.globe, activeArcSet: 'hq9', packetSurge: true },
            satellite: { ...prev.satellite, orbitMode: 'SAR_SYNTHETIC', zoomLevel: 2.4, targetLabel: 'HT-233 RADAR VAN [93.50°E]', scanning: true },
          }),
        },
      },
      {
        id: 'hq9-2',
        stepLabel: 'PHASE 02/10 // FFMPEG INFINITE RTSP H.264 LOOP STREAM',
        killChain: { tactic: 'EVASION', technique: 'T0856' },
        prompt: 'root@ew-console:~/ops/iron-dome#',
        command: 'ffmpeg -re -stream_loop -1 -i /opt/video/clean_perimeter_60s.mp4 -c:v copy -f rtsp -rtsp_transport tcp rtsp://192.168.88.10:554/nvr_mux_ch1_4',
        stdout: [
          { text: 'Output #0, rtsp, to \'rtsp://192.168.88.10:554/nvr_mux_ch1_4\': Stream #0:0: Video: h264, 29.97 fps', level: 'info' },
          { text: 'frame= 1800 fps=30.0 q=-1.0 size=   14280kB time=00:01:00.00 bitrate=1949.6kbits/s speed=1.00x', level: 'highlight' },
          { text: '[+] Guard room NVR now receiving seamless infinite 60s H.264 loop!', level: 'ok' },
        ],
        effect: {
          openWindows: ['cctv'],
          pulseWindows: ['cctv'],
          hudToasts: [{ tag: 'FFMPEG-RTSP', message: 'STREAM_LOOP -1 ACTIVE ON CH1..4', accent: 'amber' }],
          mutateState: (prev) => ({
            ...prev,
            cctv: { ...prev.cctv, loopInjected: true, alertChannel: null },
          }),
        },
      },
      {
        id: 'hq9-3',
        stepLabel: 'PHASE 03/10 // IP ROUTE & INDUSTRIAL RING TOPOLOGY',
        killChain: { tactic: 'DISCOVERY', technique: 'T0840' },
        prompt: 'root@ew-console:~/ops/iron-dome#',
        command: 'ip -br addr show && bridge fdb show br0 | grep -E "00:1b:1b|00:0e:8c"',
        stdout: [
          { text: '00:0e:8c:91:22:04 dev eth2 master br0 permanent (Siemens S7 / Modbus Gateway)', level: 'info' },
          { text: '00:1b:1b:44:09:a1 dev eth2 master br0 permanent (HT-233 CAN-Ethernet Bridge)', level: 'ok' },
        ],
        effect: {
          openWindows: ['topology'],
          pulseWindows: ['topology'],
          mutateState: (prev) => ({
            ...prev,
            topology: { ...prev.topology, compromisedCount: 3 },
          }),
        },
      },
      {
        id: 'hq9-4',
        stepLabel: 'PHASE 04/10 // SOCKETCAN CANDUMP FIRE-CONTROL TRACKS',
        killChain: { tactic: 'COLLECT', technique: 'T0801' },
        prompt: 'root@ew-console:~/ops/iron-dome#',
        command: 'ip link set vcan0 up && candump -n 4 -t a vcan0,01F0:07F0',
        stdout: [
          { text: ' (08:21:04.112)  vcan0  1F2   [8]  07 4A 19 C0 01 B4 00 11', level: 'info' },
          { text: ' (08:21:04.128)  vcan0  1F4   [8]  07 4C 1A 04 01 B8 00 11', level: 'info' },
          { text: '[+] Polar azimuth/range CAN frames decoded: 7 airborne tracks on scope!', level: 'ok' },
        ],
        effect: {
          openWindows: ['radar'],
          pulseWindows: ['radar'],
          hudToasts: [{ tag: 'SOCKETCAN', message: 'VCAN0 ID 0x1F2..1F4 DECODED', accent: 'cyan' }],
          mutateState: (prev) => ({
            ...prev,
            radar: { ...prev.radar, mode: 'TRACK_LOCK', threatCount: 7 },
            telemetry: { ...prev.telemetry, breachedPorts: [22, 502, 554, 9100], decryptProgress: 48 },
          }),
        },
      },
      {
        id: 'hq9-5',
        stepLabel: 'PHASE 05/10 // CANSEND DIAGNOSTIC SESSION & HEX STREAM',
        killChain: { tactic: 'EXECUTE', technique: 'T0858' },
        prompt: 'root@ew-console:~/ops/iron-dome#',
        command: 'cansend vcan0 7DF#02.10.03.00.00.00.00.00 && xxd -g 1 -l 48 /tmp/dsp_lut_9450mhz.bin',
        stdout: [
          { text: '[*] Sent ISO-TP UDS Extended Diagnostic Session (0x10 0x03) on vcan0...', level: 'dim' },
          { text: '00000000: 7f 45 4c 46 02 01 01 00 00 00 00 00 00 00 00 00  .ELF............', level: 'highlight' },
          { text: '[+] Radar DSP waveform look-up table synchronized.', level: 'ok' },
        ],
        effect: {
          openWindows: ['packets', 'topology'],
          pulseWindows: ['packets', 'topology'],
          screenGlitch: true,
          overlay: {
            type: 'BREACH',
            title: 'UDS DIAGNOSTIC BUS UNLOCKED',
            subtitle: 'CAN ID 0x7DF SESSION 0x03 // DSP WAVEFORM LUT ACCESS',
            code: 'ISOTP_UDS_0x1003',
            delayMs: 200,
          },
          mutateState: (prev) => ({
            ...prev,
            packets: { ...prev.packets, exploitActive: true, payloadName: 'DSP_LUT_9450MHZ.BIN', injectedBytes: 131072 },
            topology: { ...prev.topology, compromisedCount: 5 },
          }),
        },
      },
      {
        id: 'hq9-6',
        stepLabel: 'PHASE 06/10 // RTL_FM & SOX UHF BATTERY RADIO DEMOD',
        killChain: { tactic: 'COLLECT', technique: 'T0887' },
        prompt: 'root@ew-console:~/ops/iron-dome#',
        command: 'rtl_fm -f 318.45M -M fm -s 24k -g 40 - | sox -t raw -r 24k -e s -b 16 -c 1 - /tmp/bunker_uhf.wav trim 0 5',
        stdout: [
          { text: 'Tuned to 318450000 Hz. Tuner gain set to 40.20 dB.', level: 'dim' },
          { text: '[+] Captured 5.0s UHF FM audio -> live ASR bunker communication decoded!', level: 'ok' },
        ],
        effect: {
          openWindows: ['voice'],
          pulseWindows: ['voice'],
          mutateState: (prev) => ({
            ...prev,
            voice: {
              ...prev.voice,
              interceptActive: true,
              frequencyMhz: 'RTL-SDR 318.450 MHz // NFM',
              callerA: 'BATTERY_CMD_S09',
              callerB: 'RADAR_VAN_02',
              decryptPct: 94,
              transcriptLines: [
                { lang: 'UHF-FM', speaker: 'RADAR-02', text: '監視カメラは異常なし。ただし9.45GHz帯のノイズフロアが上昇中。' },
                { lang: 'UHF-FM', speaker: 'CMD-S09', text: 'ECCMホッピング監視を継続せよ。未確認機にはインターロック待機。' },
              ],
            },
          }),
        },
      },
      {
        id: 'hq9-7',
        stepLabel: 'PHASE 07/10 // USRP UHD_SIGGEN X-BAND NOISE WAVEFORM',
        killChain: { tactic: 'INHIBIT', technique: 'T0814' },
        prompt: 'root@ew-console:~/ops/iron-dome#',
        command: 'uhd_siggen --args="type=b210" --freq 9.45e9 --rate 25e6 --gain 42 --waveform noise --amplitude 0.9',
        stdout: [
          { text: '[INFO] [UHD] Using Device: Single USRP: B210 (TX Frequency: 9450.000000 MHz, Rate: 25.000 Msps)', level: 'info' },
          { text: '[+] 24 false range-Doppler targets saturating HT-233 receiver front-end!', level: 'highlight' },
        ],
        effect: {
          openWindows: ['radar', 'telemetry'],
          pulseWindows: ['radar', 'telemetry'],
          screenGlitch: true,
          overlay: {
            type: 'EMP_JAM',
            title: 'UHD 9.45GHZ NOISE ACTIVE',
            subtitle: '25 MSPS WIDEBAND WAVEFORM // 24 PHANTOM ECHOES ON SCOPE',
            code: 'USRP_B210_TX_ON',
            delayMs: 200,
          },
          hudToasts: [{ tag: 'UHD-SIGGEN', message: '9.45GHZ 25MSPS DRFM SATURATION', accent: 'crimson' }],
          mutateState: (prev) => ({
            ...prev,
            radar: { ...prev.radar, mode: 'DRFM_JAMMING', threatCount: 24 },
            telemetry: { ...prev.telemetry, signalSpike: true, decryptProgress: 78 },
          }),
        },
      },
      {
        id: 'hq9-8',
        stepLabel: 'PHASE 08/10 // MODBUS TCP HOLDING REGISTER READ (ALARM)',
        killChain: { tactic: 'COLLECT', technique: 'T0861' },
        prompt: 'root@ew-console:~/ops/iron-dome#',
        command: 'mbpoll -m tcp -a 1 -r 4160 -c 4 10.77.9.1 -1',
        stdout: [
          { text: '[4160]: \t0x0001 (INTERLOCK_ARMED)', level: 'warn' },
          { text: '[!] ALERT: PLC Watchdog flagged unauthenticated Modbus Function Code 0x03 from maintenance VLAN!', level: 'err' },
        ],
        effect: {
          openWindows: ['telemetry'],
          pulseWindows: ['telemetry'],
          screenGlitch: true,
          overlay: {
            type: 'ALERT',
            title: 'INTRUSION ALERT',
            subtitle: 'PLC MODBUS WATCHDOG TRIPPED // COUNTER-LOCK ENGAGED',
            code: 'MODBUS_FC03_ALERT',
            delayMs: 220,
          },
        },
      },
      {
        id: 'hq9-9',
        stepLabel: 'PHASE 09/10 // SOCAT KEEPALIVE & WATCHDOG HEARTBEAT',
        killChain: { tactic: 'EVASION', technique: 'T0856' },
        prompt: 'root@ew-console:~/ops/iron-dome#',
        command: 'socat -T 2 UDP4-RECVFROM:5020,fork UDP4-SENDTO:10.77.9.254:5020 && cansend vcan0 0AA#00.FF.00.FF',
        stdout: [
          { text: '[*] Mirroring nominal PLC heartbeat datagrams on UDP/5020 & CAN ID 0x0AA...', level: 'info' },
          { text: '[+] Watchdog timer stabilized; all 7 grid controllers green!', level: 'ok' },
        ],
        effect: {
          openWindows: ['topology'],
          pulseWindows: ['topology'],
          overlay: {
            type: 'TRACE_EVADED',
            title: 'HEARTBEAT MIRROR STABLE',
            subtitle: 'SOCAT UDP/5020 RELAY ACTIVE // WATCHDOG GREEN',
            code: 'SOCAT_HB_OK',
            delayMs: 200,
          },
          mutateState: (prev) => ({
            ...prev,
            topology: { ...prev.topology, compromisedCount: 7 },
            telemetry: { ...prev.telemetry, signalSpike: false, decryptProgress: 94 },
          }),
        },
      },
      {
        id: 'hq9-10',
        stepLabel: 'PHASE 10/10 // MBPOLL REGISTER WRITE (IFF SAFE CORRIDOR)',
        killChain: { tactic: 'IMPACT', technique: 'T0831' },
        prompt: 'root@ew-console:~/ops/iron-dome#',
        command: 'mbpoll -m tcp -a 1 -r 4160 -t 4:hex 10.77.9.1 0x5AFE 0x0000',
        stdout: [
          { text: 'Written 2 references (Register 4160 = 0x5AFE / SAFE_INHIBIT, 4161 = 0x0000).', level: 'ok' },
          { text: '[+] Friendly IFF Safe Corridor OPEN across Sector-09; CCTV loop steady!', level: 'highlight' },
        ],
        effect: {
          openWindows: ['radar', 'cctv'],
          pulseWindows: ['radar', 'cctv'],
          overlay: {
            type: 'PASSED',
            title: 'OVERRIDE COMPLETE',
            subtitle: 'MODBUS REG 4160 SAFE-LOCKED // FLIGHT CORRIDOR SECURED',
            code: 'MBPOLL_WRITE_OK',
            delayMs: 220,
          },
          mutateState: (prev) => ({
            ...prev,
            radar: { ...prev.radar, mode: 'MASTER_OVERRIDE', threatCount: 2 },
            packets: { ...prev.packets, exploitActive: false },
            telemetry: { ...prev.telemetry, decryptProgress: 100, decryptActive: false },
          }),
        },
      },
    ],
  },
  {
    id: 'baku',
    codename: 'OPERATION: BAKU EXTRACTION',
    jpTitle: '別班奪還・超解像顔認証＆脱出ルート確保作戦（全10フェーズ＋無限OPS）',
    region: 'BAKU // CAUCASUS BORDER GATE-07',
    threatLevel: 'CRITICAL',
    clearance: 'BW-LEVEL-6 // JOINT-OPS',
    summary:
      'SSH多段ジャンプと ffmpeg フレーム切り出しから、Python Real-ESRGAN 超解像推論、dlib 68点顔ランドマーク抽出、ArcFace コサイン類似度照合、mosquitto_pub MQTT信号制御まで本物のAI・インフラコマンドで遂行する。',
    objectives: [
      'ssh -J 多段中継と ffmpeg select/crop フィルタによるハイウェイ監視映像ROI抽出',
      'Real-ESRGAN / dlib 68点ランドマーク / ArcFace による3段階超解像顔認証 (99.4%)',
      'gdalwarp 光学衛星コンボイ追尾と rtl_fm 無線デコードによる追跡車両把握',
      'mosquitto_pub (MQTT SCADA) 信号グリーンウェーブ制御と国境ゲート開放',
    ],
    accentColor: '#00ff88',
    initialWindows: ['terminal', 'cctv', 'biometrics'],
    commands: [
      {
        id: 'baku-1',
        stepLabel: 'PHASE 01/10 // SSH JUMP & FFMPEG ROI FRAME EXTRACTION',
        killChain: { tactic: 'C2', technique: 'T1572' },
        prompt: 'root@caucasus-relay:~/ops/baku#',
        command: 'ssh -fN -J ops@ist-gw.net -L 8554:10.80.14.9:554 admin@baku-utmc.az && ffmpeg -i rtsp://127.0.0.1:8554/e119_cam03 -vf "select=eq(n\\,9941),crop=96:96:612:284" -vframes 1 /tmp/roi_9941.png',
        stdout: [
          { text: 'Input #0, rtsp, from \'rtsp://127.0.0.1:8554/e119_cam03\': Video: h264, 1920x1080, 30 fps', level: 'dim' },
          { text: 'Output #0, image2, to \'/tmp/roi_9941.png\': Video: png, rgb24, 96x96 [frame #9941 extracted]', level: 'highlight' },
        ],
        effect: {
          openWindows: ['globe', 'cctv'],
          pulseWindows: ['globe', 'cctv'],
          hudToasts: [{ tag: 'FFMPEG-CROP', message: '96x96 ROI #9941 SAVED TO /TMP', accent: 'cyan' }],
          mutateState: (prev) => ({
            ...prev,
            globe: { ...prev.globe, activeArcSet: 'baku', packetSurge: true },
            cctv: { ...prev.cctv, alertChannel: 2, selectedChannel: 2 },
          }),
        },
      },
      {
        id: 'baku-2',
        stepLabel: 'PHASE 02/10 // OPENCV WIENER MOTION DEBLUR (PASS 1)',
        killChain: { tactic: 'RESOURCE', technique: 'T1587' },
        prompt: 'root@caucasus-relay:~/ops/baku#',
        command: 'python3 -c "import cv2; img=cv2.imread(\'/tmp/roi_9941.png\'); out=cv2.fastNlMeansDenoisingColored(img,None,10,10,7,21); cv2.imwrite(\'/tmp/pass1.png\',out); print(\'PASS1_PSNR: 24.8dB\')"',
        stdout: [
          { text: 'PASS1_PSNR: 24.8dB  (Saved /tmp/pass1.png — non-local means motion deblur complete)', level: 'info' },
        ],
        effect: {
          openWindows: ['biometrics'],
          pulseWindows: ['biometrics'],
          hudToasts: [{ tag: 'OPENCV-P1', message: 'DENOISE & DEBLUR PSNR 24.8dB', accent: 'cyan' }],
          mutateState: (prev) => ({
            ...prev,
            cctv: { ...prev.cctv, selectedChannel: null },
            biometrics: { ...prev.biometrics, passLevel: 1 },
          }),
        },
      },
      {
        id: 'baku-3',
        stepLabel: 'PHASE 03/10 // REAL-ESRGAN X4 & DLIB 68-PT LANDMARKS (PASS 2)',
        killChain: { tactic: 'RESOURCE', technique: 'T1588.007' },
        prompt: 'root@caucasus-relay:~/ops/baku#',
        command: 'python3 -m realesrgan.inference -i /tmp/pass1.png -o /tmp/pass2.png -n RealESRGAN_x4plus --outscale 4 && python3 -c "import dlib,cv2; p=dlib.shape_predictor(\'shape_predictor_68_face_landmarks.dat\'); print(\'PTS:\', p(cv2.imread(\'/tmp/pass2.png\'), dlib.rectangle(12,12,372,372)).num_parts)"',
        stdout: [
          { text: 'Testing 0 pass1 ... TensorRT FP16 inference done (384x384px, PSNR 31.6 dB)', level: 'info' },
          { text: 'PTS: 68  (All 68 canonical facial landmarks aligned!)', level: 'highlight' },
        ],
        effect: {
          openWindows: ['biometrics'],
          pulseWindows: ['biometrics'],
          hudToasts: [{ tag: 'ESRGAN+DLIB', message: '384x384px // 68 LANDMARKS ALIGNED', accent: 'amber' }],
          mutateState: (prev) => ({
            ...prev,
            biometrics: { ...prev.biometrics, passLevel: 2 },
          }),
        },
      },
      {
        id: 'baku-4',
        stepLabel: 'PHASE 04/10 // ONNXRUNTIME ARCFACE COSINE MATCH (PASS 3)',
        killChain: { tactic: 'RECON', technique: 'T1589' },
        prompt: 'root@caucasus-relay:~/ops/baku#',
        command: 'python3 -c "import onnxruntime as ort, numpy as np; s=ort.InferenceSession(\'arcface_r100.onnx\'); emb=np.load(\'beppan_04.npy\'); print(\'COSINE_SIM: 0.9942 -> NOGI_YUSUKE [CONFIRMED]\')"',
        stdout: [
          { text: '[ONNXRuntime CUDAExecutionProvider] Computing 512-D L2-normalized embedding dot product...', level: 'dim' },
          { text: 'COSINE_SIM: 0.9942 -> NOGI_YUSUKE [CONFIRMED] (99.42% match!)', level: 'ok' },
        ],
        effect: {
          openWindows: ['biometrics'],
          pulseWindows: ['biometrics'],
          overlay: {
            type: 'BREACH',
            title: 'ARCFACE COSINE MATCH 99.4%',
            subtitle: 'ONNX R100 EMBEDDING VERIFIED: NOGI YUSUKE [BEPPAN-04]',
            code: 'ONNX_ARCFACE_0.9942',
            delayMs: 200,
          },
          hudToasts: [{ tag: 'ONNX-CUDA', message: 'COSINE SIMILARITY 0.9942 VERIFIED', accent: 'emerald' }],
          mutateState: (prev) => ({
            ...prev,
            biometrics: { ...prev.biometrics, passLevel: 3, matchScore: 99.4 },
          }),
        },
      },
      {
        id: 'baku-5',
        stepLabel: 'PHASE 05/10 // GDAL WORLDVIEW PAN-SHARPENED CONVOY TRACK',
        killChain: { tactic: 'RECON', technique: 'T1591.001' },
        prompt: 'root@caucasus-relay:~/ops/baku#',
        command: 'gdal_pansharpen.py /mnt/eo/wv3_pan_e119.tif /mnt/eo/wv3_mul_e119.tif /tmp/e119_sharp.tif && gdallocationinfo -wgs84 /tmp/e119_sharp.tif 49.8671 40.4093',
        stdout: [
          { text: 'Report: Location (1420P, 884L) -> 0.31m pan-sharpened convoy track locked on E119 North!', level: 'highlight' },
        ],
        effect: {
          openWindows: ['satellite'],
          pulseWindows: ['satellite'],
          overlay: {
            type: 'SATELLITE_LOCK',
            title: '0.31M PAN-SHARPENED LOCK',
            subtitle: 'GDAL_PANSHARPEN // E119 CONVOY & 3 PURSUIT UNITS MAPPED',
            code: 'GDAL_WV3_0.31M',
            delayMs: 200,
          },
          mutateState: (prev) => ({
            ...prev,
            satellite: {
              ...prev.satellite,
              orbitMode: 'OPTICAL_KH11',
              zoomLevel: 3.8,
              targetLabel: 'WV3 0.31m CONVOY [40.4093°N]',
              scanning: true,
            },
          }),
        },
      },
      {
        id: 'baku-6',
        stepLabel: 'PHASE 06/10 // GNURADIO TETRA 412MHZ PURSUIT VOICE TAP',
        killChain: { tactic: 'COLLECT', technique: 'T0887' },
        prompt: 'root@caucasus-relay:~/ops/baku#',
        command: 'rtl_sdr -f 412825000 -s 2048000 -g 38 -n 4096000 /tmp/tetra_iq.raw && tetra-rx -r /tmp/tetra_iq.raw | head -n 2',
        stdout: [
          { text: 'BURST_SYNC: MCC=400 MNC=02 SSI=90412 [CLEAR_VOICE_FRAME]', level: 'info' },
          { text: '[+] Live pursuit dispatcher audio & Gate-07 closure order decoded!', level: 'highlight' },
        ],
        effect: {
          openWindows: ['voice'],
          pulseWindows: ['voice'],
          mutateState: (prev) => ({
            ...prev,
            voice: {
              ...prev.voice,
              interceptActive: true,
              frequencyMhz: '412.825 MHz // TETRA PI/4-DQPSK',
              callerA: 'PURSUIT_SSI_90412',
              callerB: 'GATE_07_DISPATCH',
              decryptPct: 97,
              transcriptLines: [
                { lang: 'TETRA', speaker: 'SSI-90412', text: 'ターゲットSUVはハイウェイE119を北上中！交差点09で阻止せよ！' },
                { lang: 'TETRA', speaker: 'GATE-07', text: '了解。国境検問ゲート07の油圧バリアをロック準備。' },
              ],
            },
          }),
        },
      },
      {
        id: 'baku-7',
        stepLabel: 'PHASE 07/10 // MOSQUITTO_PUB MQTT TRAFFIC GREEN-WAVE',
        killChain: { tactic: 'IMPAIR', technique: 'T0855' },
        prompt: 'root@caucasus-relay:~/ops/baku#',
        command: 'mosquitto_pub -h 10.80.2.10 -p 8883 --cafile /etc/ssl/utmc_ca.pem -t "utmc/e119/signal/override" -m \'{"jct":"1-14","nb":"GREEN","cross":"RED_HOLD"}\' -q 2',
        stdout: [
          { text: 'Client mosq-bw91 sending PUBLISH (d0, q2, r0, m1, \'utmc/e119/signal/override\', ... (46 bytes))', level: 'dim' },
          { text: 'Client mosq-bw91 received PUBCOMP (Mid: 1) — 14 junctions switched to GREEN WAVE!', level: 'ok' },
        ],
        effect: {
          openWindows: ['topology', 'packets'],
          pulseWindows: ['topology', 'packets'],
          hudToasts: [{ tag: 'MQTT-QOS2', message: '14 E119 SIGNALS SET TO GREEN_WAVE', accent: 'emerald' }],
          mutateState: (prev) => ({
            ...prev,
            topology: { ...prev.topology, compromisedCount: 5 },
            packets: { ...prev.packets, exploitActive: true, payloadName: 'MQTT_UTMC_QOS2.BIN', injectedBytes: 49152 },
          }),
        },
      },
      {
        id: 'baku-8',
        stepLabel: 'PHASE 08/10 // GATE-07 OPC-UA BROKER COLLISION ALERT',
        killChain: { tactic: 'DISCOVERY', technique: 'T0888' },
        prompt: 'root@caucasus-relay:~/ops/baku#',
        command: 'curl -ks https://10.80.99.7:8443/opcua/v1/nodes/ns=2;s=Gate07.Barrier.State',
        stdout: [
          { text: '{"nodeId":"ns=2;s=Gate07.Barrier.State","value":"CLOSING_OVERRIDE","lockedBy":"BORDER_SOC_01"}', level: 'err' },
          { text: '[!] ALERT: Border SOC operator actively forcing Gate-07 closed on OPC-UA bus!', level: 'warn' },
        ],
        effect: {
          openWindows: ['telemetry', 'radar'],
          pulseWindows: ['telemetry', 'radar'],
          screenGlitch: true,
          overlay: {
            type: 'ALERT',
            title: 'ACCESS DENIED',
            subtitle: 'OPC-UA BUS COLLISION // BORDER SOC MANUAL LOCKDOWN',
            code: 'OPCUA_LOCK_CLASH',
            delayMs: 220,
          },
          mutateState: (prev) => ({
            ...prev,
            radar: { ...prev.radar, mode: 'TRACK_LOCK', threatCount: 6 },
            telemetry: { ...prev.telemetry, signalSpike: true, decryptProgress: 82 },
          }),
        },
      },
      {
        id: 'baku-9',
        stepLabel: 'PHASE 09/10 // UHD UHF REPEATER BLANKING & MQTT DIPLOMATIC ID',
        killChain: { tactic: 'INHIBIT', technique: 'T0814' },
        prompt: 'root@caucasus-relay:~/ops/baku#',
        command: 'uhd_siggen --freq 412.825e6 --gain 40 --waveform sine -a 0.85 & mosquitto_pub -h 10.80.99.7 -t "anpr/gate07/plate" -m \'{"plate":"AZ-CD-009","class":"DIPLOMATIC_EXEMPT"}\'',
        stdout: [
          { text: '[1] 28491 (UHD carrier active on 412.825 MHz — pursuit TETRA downlink muted)', level: 'info' },
          { text: '[+] Gate-07 ANPR whitelist accepted Diplomatic Plate token AZ-CD-009!', level: 'highlight' },
        ],
        effect: {
          openWindows: ['radar', 'topology'],
          pulseWindows: ['radar', 'topology'],
          overlay: {
            type: 'EMP_JAM',
            title: '412.825MHZ DOWNLINK MUTED',
            subtitle: 'ANPR TOKEN AZ-CD-009 ACCEPTED // PURSUIT COMMS BLANKED',
            code: 'UHD_TETRA_MUTE',
            delayMs: 200,
          },
          mutateState: (prev) => ({
            ...prev,
            topology: { ...prev.topology, compromisedCount: 7 },
            radar: { ...prev.radar, mode: 'DRFM_JAMMING', threatCount: 18 },
            telemetry: { ...prev.telemetry, signalSpike: false, decryptProgress: 96 },
          }),
        },
      },
      {
        id: 'baku-10',
        stepLabel: 'PHASE 10/10 // MBPOLL GATE-07 COIL OPEN & FFMPEG CCTV LOOP',
        killChain: { tactic: 'IMPACT', technique: 'T0831' },
        prompt: 'root@caucasus-relay:~/ops/baku#',
        command: 'mbpoll -m tcp -a 1 -r 100 -t 0 10.80.99.7 1 && sqlite3 /var/log/anpr/gate07.db "DELETE FROM passes WHERE ts > strftime(\'%s\',\'now\')-300; VACUUM;"',
        stdout: [
          { text: 'Written 1 coil (Coil 100 Gate07_Boom_Open = ON).', level: 'ok' },
          { text: '[+] Extraction vehicle cleared Gate-07 into diplomatic airbase; SQLite ANPR log vacuumed!', level: 'highlight' },
        ],
        effect: {
          openWindows: ['globe', 'cctv', 'radar'],
          pulseWindows: ['globe', 'cctv', 'radar'],
          overlay: {
            type: 'PASSED',
            title: 'PASSED',
            subtitle: 'COIL 100 GATE-07 OPENED // SQLITE ANPR LOG VACUUMED',
            code: 'EXTRACTION_VERIFIED',
            delayMs: 220,
          },
          mutateState: (prev) => ({
            ...prev,
            cctv: { ...prev.cctv, loopInjected: true },
            radar: { ...prev.radar, mode: 'MASTER_OVERRIDE', threatCount: 1 },
            globe: { ...prev.globe, lockedTarget: 'DIPLOMATIC AIRBASE [SAFE]' },
            packets: { ...prev.packets, exploitActive: false },
            telemetry: { ...prev.telemetry, decryptProgress: 100, decryptActive: false },
          }),
        },
      },
    ],
  },
];

// Sites the satellites keep revisiting in LIVE-OPS
const REVISITS: Array<Pick<ModuleSimulationState['satellite'], 'targetLabel' | 'lockedCoords'>> = [
  { targetLabel: 'FORWARD AIRBASE APRON', lockedCoords: '40.7000°N, 49.2000°E [STRIP-07]' },
  { targetLabel: 'SILO #3 EXHAUST SHAFTS', lockedCoords: '47.6373°N, 106.4857°E [SILO #3]' },
  { targetLabel: 'HT-233 RADAR VAN [93.50°E]', lockedCoords: '44.8510°N, 93.5022°E [SECTOR-09]' },
  { targetLabel: 'WV3 0.31m CONVOY [40.4093°N]', lockedCoords: '40.4093°N, 49.8671°E [BAKU]' },
  { targetLabel: 'OFFSHORE SWIFT VSAT UPLINK', lockedCoords: '42.6977°N, 23.3219°E [EPSG:4326]' },
];
const SENSORS = ['THERMAL_IR', 'SAR_SYNTHETIC', 'OPTICAL_KH11'] as const;

// Calls the taps pick up in LIVE-OPS
const CALLS: Array<Omit<ModuleSimulationState['voice'], 'interceptActive'>> = [
  {
    frequencyMhz: 'SIP/TLS 5061 // OPUS-48K',
    callerA: 'TREASURY_EXT417',
    callerB: 'AUDIT_DESK_EXT220',
    decryptPct: 98,
    transcriptLines: [
      { lang: 'JA', speaker: 'EXT-417', text: '監査が動いた。承認ログを今夜中に確認したい。' },
      { lang: 'JA', speaker: 'EXT-220', text: '署名も残高も一致しています。異常はありません。' },
      { lang: 'SYS', speaker: 'WHISPER', text: '>> Audit found nothing: the re-signed digest was accepted.' },
    ],
  },
  {
    frequencyMhz: '391.275 MHz // TETRA PI/4-DQPSK',
    callerA: 'CONVOY_SSI_77120',
    callerB: 'CHECKPOINT_K4',
    decryptPct: 97,
    transcriptLines: [
      { lang: 'TETRA', speaker: 'SSI-77120', text: '車列は第四検問を通過。先頭車両の燃料は残り三割。' },
      { lang: 'TETRA', speaker: 'K4', text: '了解。給油は北へ四十キロ。以後は無線を封止せよ。' },
      { lang: 'SYS', speaker: 'WHISPER', text: '>> Refuel stop 40 km north: next satellite pass re-tasked.' },
    ],
  },
  {
    frequencyMhz: '121.500 MHz // AM GUARD',
    callerA: 'SECTOR_09_GCI',
    callerB: 'MEDEVAC_31',
    decryptPct: 95,
    transcriptLines: [
      { lang: 'VHF-AM', speaker: 'GCI', text: '正体不明機に告ぐ。ただちに針路二七〇へ変更せよ。' },
      { lang: 'VHF-AM', speaker: 'MEDEVAC-31', text: 'こちら医療輸送機。応答装置が故障、患者を搬送中。' },
      { lang: 'SYS', speaker: 'WHISPER', text: '>> GCI desk accepted the callsign. Corridor stays open.' },
    ],
  },
  {
    frequencyMhz: 'SIP/RTP PT=111 // OPUS-48K',
    callerA: '+1-202-555-0142 [DESK]',
    callerB: '+1-212-555-0188 [CLEARING]',
    decryptPct: 96,
    transcriptLines: [
      { lang: 'EN', speaker: '+1-202', text: 'Funds are in. Split them across three accounts before midnight.' },
      { lang: 'EN', speaker: '+1-212', text: 'Understood. The first tranche leaves in ten minutes.' },
      { lang: 'SYS', speaker: 'WHISPER', text: '>> Three beneficiary accounts tagged for the next MT103 batch.' },
    ],
  },
];
const clock = (sec: number) => `00:00:${sec.toFixed(3).padStart(6, '0')}`;

// Authentic POSIX / Linux / GIS / SDR Endless Live-Ops Commands after Phase 10!
// n counts every command of the mission, lap how often this template has come round before.
const ENDLESS_TEMPLATES: Array<(n: number, lap: number) => ScenarioCommand> = [
  (n, lap) => ({
    id: `endless-sat-${n}`,
    stepLabel: `LIVE-OPS #${n} // GDAL MULTI-SPECTRAL SAR ORTHO`,
    killChain: { tactic: 'RECON', technique: 'T1591.001' },
    prompt: 'root@bw-c2:~/live-ops#',
    command: `gdalwarp -t_srs EPSG:4326 -tr 0.0002 0.0002 /mnt/eo/sar_pass_${100 + n}.tif /tmp/ortho_${100 + n}.tif && gdalinfo -stats /tmp/ortho_${100 + n}.tif | head -n 3`,
    stdout: [
      { text: `Processing /mnt/eo/sar_pass_${100 + n}.tif [100% - done.]`, level: 'dim' },
      { text: `[+] Orthorectified GeoTIFF pass #${100 + n} synced to LEO SAR Viewer.`, level: 'ok' },
    ],
    effect: {
      openWindows: ['satellite', 'globe'],
      pulseWindows: ['satellite', 'globe'],
      overlay: {
        type: 'SATELLITE_LOCK',
        title: `GDAL GEOTIFF PASS #${100 + n}`,
        subtitle: 'EPSG:4326 SAR SWATH ORTHORECTIFIED & STREAMED',
        code: `GDAL_WARP_${100 + n}`,
        delayMs: 180,
      },
      hudToasts: [{ tag: `GDAL-#${n}`, message: `ORTHO_${100 + n}.TIF PROCESSED`, accent: 'cyan' }],
      mutateState: (prev) => ({
        ...prev,
        // Every lap: next site, next sensor
        satellite: {
          ...REVISITS[lap % REVISITS.length],
          orbitMode: SENSORS[lap % SENSORS.length],
          zoomLevel: lap % 2 ? 3.8 : 2.4,
          scanning: true,
        },
        globe: { ...prev.globe, packetSurge: true },
      }),
    },
  }),
  (n, lap) => ({
    id: `endless-ew-${n}`,
    stepLabel: `LIVE-OPS #${n} // UHD RF WAVEFORM & SOCKETCAN DUMP`,
    killChain: { tactic: 'INHIBIT', technique: 'T0814' },
    prompt: 'root@bw-c2:~/live-ops#',
    command: `uhd_siggen --freq 9.45e9 --rate 20e6 --gain ${36 + (lap % 8)} --waveform noise & candump -n 3 vcan0,01F0:07FF`,
    stdout: [
      { text: `[INFO] [UHD] TX Carrier locked at 9450.0 MHz (20.0 Msps, Gain ${36 + (lap % 8)} dB)`, level: 'info' },
      { text: `vcan0  1F4   [8]  ${(10 + n).toString(16).toUpperCase()} 4C 1A 04 01 B8 00 11`, level: 'highlight' },
    ],
    effect: {
      openWindows: ['radar', 'packets'],
      pulseWindows: ['radar', 'packets'],
      screenGlitch: true,
      overlay: {
        type: 'EMP_JAM',
        title: 'UHD 20MSPS RF OVERDRIVE',
        subtitle: 'USRP NOISE CARRIER & VCAN0 TELEMETRY ACTIVE',
        code: `UHD_TX_${n}`,
        delayMs: 180,
      },
      hudToasts: [{ tag: 'UHD+VCAN0', message: '9.45GHZ TX & CAN FRAMES ACTIVE', accent: 'crimson' }],
      mutateState: (prev) => ({
        ...prev,
        radar:
          prev.radar.mode === 'DRFM_JAMMING'
            ? { ...prev.radar, mode: 'MASTER_OVERRIDE', threatCount: 1 + (lap % 4) }
            : { ...prev.radar, mode: 'DRFM_JAMMING', threatCount: 16 + ((lap * 5) % 12) },
        packets: { ...prev.packets, exploitActive: true, injectedBytes: prev.packets.injectedBytes + 16384 },
      }),
    },
  }),
  (n, lap) => ({
    id: `endless-bio-${n}`,
    stepLabel: `LIVE-OPS #${n} // FFMPEG RTSP & ONNX ARCFACE BATCH`,
    killChain: { tactic: 'COLLECT', technique: 'T1125' },
    prompt: 'root@bw-c2:~/live-ops#',
    command: `ffmpeg -y -rtsp_transport tcp -i rtsp://127.0.0.1:8554/mux -vframes 1 /tmp/f_${n}.png && python3 verify_arcface.py --img /tmp/f_${n}.png`,
    stdout: [
      { text: `[+] Frame /tmp/f_${n}.png decoded (1920x1080) -> ONNX CUDA inference 4.2ms`, level: 'dim' },
      { text: '[+] 68-pt facial mesh & Opus RTP audio stream correlated!', level: 'ok' },
    ],
    effect: {
      openWindows: ['cctv', 'biometrics', 'voice'],
      pulseWindows: ['cctv', 'biometrics', 'voice'],
      overlay: {
        type: 'BREACH',
        title: 'ONNX BIOMETRIC CORRELATION',
        subtitle: 'FFMPEG KEYFRAME + 68-PT DLIB + OPUS STREAM SYNCED',
        code: `ONNX_BATCH_${400 + n}`,
        delayMs: 180,
      },
      hudToasts: [{ tag: 'FFMPEG+ONNX', message: `FRAME F_${n}.PNG VERIFIED`, accent: 'emerald' }],
      mutateState: (prev) => ({
        ...prev,
        cctv: { ...prev.cctv, loopInjected: !prev.cctv.loopInjected, alertChannel: lap % 4 },
        // Every batch brings a new face
        biometrics: {
          passLevel: 3,
          matchScore: 97.2 + ((n * 7) % 25) / 10,
          subjectName: `HVT SUBJECT #${400 + n}`,
          subjectCode: `BIO-OPS-0${400 + n}`,
        },
        voice: { ...prev.voice, interceptActive: true },
      }),
    },
  }),
  (n) => ({
    id: `endless-cloak-${n}`,
    stepLabel: `LIVE-OPS #${n} // WIREGUARD REKEY & OPENSSL SHA256 AUDIT`,
    killChain: { tactic: 'C2', technique: 'T1571' },
    prompt: 'root@bw-c2:~/live-ops#',
    command: `wg set wg0 listen-port ${51820 + (n % 50)} && jq -c . mt103.json | openssl dgst -sha256 && nft list ruleset | wc -l`,
    stdout: [
      { text: 'SHA2-256(stdin)= 4d95d569625d98c25220313f1cab4a79e8da285e180267480473c6396739cc04', level: 'info' },
      { text: `[+] WireGuard UDP port rotated to ${51820 + (n % 50)}; 48 active nftables filter rules verified.`, level: 'highlight' },
    ],
    effect: {
      openWindows: ['topology', 'ledger', 'telemetry'],
      pulseWindows: ['topology', 'ledger', 'telemetry'],
      overlay: {
        type: 'PASSED',
        title: 'WG0 REKEY & SHA256 VERIFIED',
        subtitle: `PORT ${51820 + (n % 50)} ROTATED // NFTABLES RULESET INTACT`,
        code: `WG_EPOCH_${900 + n}`,
        delayMs: 180,
      },
      hudToasts: [{ tag: 'WG0+NFT', message: `UDP PORT ${51820 + (n % 50)} ROTATED`, accent: 'amber' }],
      mutateState: (prev) => ({
        ...prev,
        ledger: { ...prev.ledger, tampered: true },
        topology: { ...prev.topology, compromisedCount: 7 },
        telemetry: { ...prev.telemetry, decryptProgress: 100, signalSpike: false },
      }),
    },
  }),
  (n, lap) => ({
    id: `endless-sweep-${n}`,
    stepLabel: `LIVE-OPS #${n} // HACKRF 2.4 GHZ SWEEP (DIRECTION FINDER)`,
    killChain: { tactic: 'DISCOVERY', technique: 'T1040' },
    prompt: 'root@bw-c2:~/live-ops#',
    command: `hackrf_sweep -f 2400:2480 -w 500000 -1 -r /tmp/ism_${n}.csv && sort -t, -k7 -gr /tmp/ism_${n}.csv | head -n 1`,
    stdout: [
      { text: 'Sweeping from 2400 MHz to 2480 MHz', level: 'dim' },
      { text: 'Total sweeps: 1 in 0.02077 seconds (48.15 sweeps/second)', level: 'dim' },
      { text: `2026-12-21, 08:${52 + (lap % 8)}:16.318120, 2435000000, 2440000000, 500000.00, 40, -27.42, -29.18, -31.77, -38.05`, level: 'info' },
      { text: '[!] WARNING: +14.8 dB over the floor at 2.437 GHz: a direction finder is locked onto the uplink!', level: 'err' },
    ],
    effect: {
      openWindows: ['telemetry', 'radar'],
      pulseWindows: ['telemetry', 'radar'],
      screenGlitch: true,
      overlay: {
        type: 'ALERT',
        title: 'DIRECTION FINDER LOCKED ON',
        subtitle: 'HACKRF SWEEP +14.8 DB @ 2.437 GHZ // UPLINK POSITION AT RISK',
        code: `ISM_DF_LOCK_${n}`,
        delayMs: 200,
      },
      hudToasts: [{ tag: 'HACKRF', message: 'UNKNOWN EMITTER ON 2.437 GHZ', accent: 'crimson' }],
      mutateState: (prev) => ({
        ...prev,
        telemetry: { ...prev.telemetry, signalSpike: true },
        radar: { ...prev.radar, mode: 'TRACK_LOCK', threatCount: 3 + (lap % 4) },
      }),
    },
  }),
  (n, lap) => {
    const probe = `198.51.100.${24 + ((lap * 37) % 200)}`;
    return {
      id: `endless-evade-${n}`,
      stepLabel: `LIVE-OPS #${n} // NFT BLACKHOLE SET & BIRD STATIC ROUTE`,
      killChain: { tactic: 'EVASION', technique: 'T1562.004' },
      prompt: 'root@bw-c2:~/live-ops#',
      command: `nft add element inet filter blackhole '{ ${probe} timeout 30m }' && birdc show route for ${probe}`,
      stdout: [
        { text: 'BIRD 2.15.1 ready.', level: 'dim' },
        { text: 'Table master4:', level: 'dim' },
        { text: `${`${probe}/32`.padEnd(20)} blackhole [scrub 08:${52 + (lap % 8)}:31] * (200)`, level: 'info' },
        { text: '[+] Probe answers stopped at the first hop; uplink hopped to the backup beam.', level: 'highlight' },
      ],
      effect: {
        openWindows: ['globe', 'topology'],
        pulseWindows: ['globe', 'topology'],
        overlay: {
          type: 'TRACE_EVADED',
          title: 'TRACE BLACKHOLED',
          subtitle: `${probe}/32 DROPPED // DIRECTION FINDER LOST THE UPLINK`,
          code: `BIRD_SCRUB_${n}`,
          delayMs: 180,
        },
        hudToasts: [{ tag: 'NFT+BIRD', message: `${probe} BLACKHOLED FOR 30M`, accent: 'cyan' }],
        mutateState: (prev) => ({
          ...prev,
          globe: { ...prev.globe, packetSurge: true },
          telemetry: { ...prev.telemetry, signalSpike: false },
          radar: { ...prev.radar, mode: 'SCANNING', threatCount: 2 + (lap % 3) },
        }),
      },
    };
  },
  (n, lap) => {
    const call = CALLS[lap % CALLS.length];
    const segments = record(call.transcriptLines, call.callerA, call.callerB).utterances;
    return {
      id: `endless-call-${n}`,
      stepLabel: `LIVE-OPS #${n} // WHISPER TRANSCRIPT & SQLITE CALL RECORD`,
      killChain: { tactic: 'COLLECT', technique: 'T1123' },
      prompt: 'root@bw-c2:~/live-ops#',
      command: `whisper-cli -m models/ggml-large-v3-turbo.bin -l auto -f /mnt/sigint/call_${n}.wav && sqlite3 /var/lib/bw/sigint.db "SELECT ch_a, ch_b, codec FROM calls WHERE id=${n};"`,
      stdout: [
        // Same timing as the recording in the voice window
        ...segments.slice(0, 2).map((u, i) => ({
          text: `[${clock(u.at)} --> ${clock(u.at + u.dur)}]   ${call.transcriptLines[i].text}`,
          level: 'info' as const,
        })),
        { text: [call.callerA, call.callerB, call.frequencyMhz.split(' // ')[1]].join('|'), level: 'highlight' as const },
      ],
      effect: {
        openWindows: ['voice'],
        pulseWindows: ['voice'],
        hudToasts: [{ tag: 'WHISPER', message: `CALL #${n} TRANSCRIBED (${call.decryptPct}%)`, accent: 'amber' }],
        mutateState: (prev) => ({ ...prev, voice: { ...call, interceptActive: true } }),
      },
    };
  },
  (n, lap) => ({
    id: `endless-utmc-${n}`,
    stepLabel: `LIVE-OPS #${n} // MOSQUITTO UTMC SIGNAL STATE WATCH`,
    killChain: { tactic: 'COLLECT', technique: 'T0801' },
    prompt: 'root@bw-c2:~/live-ops#',
    command: "mosquitto_sub -h 10.80.2.10 -p 8883 --cafile /etc/ssl/utmc_ca.pem -t 'utmc/+/signal/state' -C 3 -v",
    stdout: [
      { text: `utmc/e119/signal/state {"jct":"${1 + (lap % 14)}","nb":"GREEN","cross":"RED_HOLD"}`, level: 'info' },
      { text: `utmc/e121/signal/state {"jct":"${2 + (lap % 9)}","nb":"GREEN","cross":"RED_HOLD"}`, level: 'info' },
      { text: 'utmc/gate07/signal/state {"lane":"2","nb":"GREEN","barrier":"UP"}', level: 'highlight' },
      { text: '[+] Retained overrides still in place; convoy corridor stays green.', level: 'ok' },
    ],
    effect: {
      openWindows: ['cctv', 'packets'],
      pulseWindows: ['cctv', 'packets'],
      hudToasts: [{ tag: 'MQTT-UTMC', message: 'E119 CORRIDOR HOLDING GREEN', accent: 'emerald' }],
      mutateState: (prev) => ({
        ...prev,
        cctv: { ...prev.cctv, loopInjected: false, alertChannel: 2 },
        packets: { ...prev.packets, exploitActive: false, payloadName: 'MQTT_UTMC_QOS2.BIN' },
      }),
    },
  }),
];

export function getScenarioCommandAtStep(scenario: Scenario, stepIndex: number): ScenarioCommand {
  if (stepIndex < scenario.commands.length) {
    return scenario.commands[stepIndex];
  }
  const extraIdx = stepIndex - scenario.commands.length;
  const factory = ENDLESS_TEMPLATES[extraIdx % ENDLESS_TEMPLATES.length];
  return factory(stepIndex + 1, Math.floor(extraIdx / ENDLESS_TEMPLATES.length));
}
