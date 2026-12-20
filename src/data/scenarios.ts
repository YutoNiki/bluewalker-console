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
    isScanning: false,
    subjectName: scenarioId === 'baku' ? 'NOGI YUSUKE [BEPPAN // OP-04]' : 'HVT SUBJECT #419',
    subjectCode: scenarioId === 'baku' ? 'BPN-JP-7741-ALPHA' : 'BIO-TRACK-0419',
    matchScore: 18.4,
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
    hashBefore: '7f4a9c18e2b0d45183ac91e6b022d78c1f99a310e84d2c6b',
    hashAfter: 'e901f84b3c6d92a750f114e82a7c663b9d08e5214a7f0391',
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
    payloadName: 'BW_VIRTUAL_FRAME_v4',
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
      { lang: 'SYS', speaker: 'DECODER', text: 'Awaiting voice stream synchronization...' },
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
      '基幹決済ネットワークのトポロジ解析から衛星中継リンク確立、音声認証バイパス、送金バッチ（$10,000,000 → $100,000,000）書き換え、痕跡消去まで全10段階の戦術フェーズを遂行する。',
    objectives: [
      '4段オニオン中継とグローバルBGPルーティングマップ展開',
      '社内決済クラスターのノードトポロジマッピングと段階的制圧',
      'SOC監視アラート突破・プロキシ回路ローテーション・音声確認ストリーム傍受',
      'SWIFT MT103 送金キュー改ざん ($10M → $100M) と電子署名再計算・衛星追尾完了',
    ],
    accentColor: '#00f0ff',
    initialWindows: ['terminal', 'globe', 'telemetry'],
    commands: [
      {
        id: 'mrb-1',
        stepLabel: 'PHASE 01/10 // GLOBAL RELAY CIRCUIT INIT',
        prompt: 'bluewalker@ghost-node01:~/ops/marubishi#',
        command: 'bw-relay --circuit 4hop --route tokyo,singapore,cayman,balkan --verify-latency',
        stdout: [
          { text: '[*] Initializing 4-hop encrypted tactical circuit...', level: 'dim' },
          { text: '[+] HOP-01 TOKYO-GW -> HOP-02 SG-RELAY (18.4ms) [OK]', level: 'info' },
          { text: '[+] HOP-03 CAYMAN-FIN -> HOP-04 BALKAN-HUB (41.2ms) [OK]', level: 'ok' },
          { text: '[+] 3D Global Threat & Routing Telemetry synchronized.', level: 'highlight' },
        ],
        effect: {
          openWindows: ['globe', 'telemetry'],
          pulseWindows: ['globe', 'telemetry'],
          hudToasts: [{ tag: 'CIRCUIT', message: '4-HOP ENCRYPTED TUNNEL ACTIVE', accent: 'cyan' }],
          mutateState: (prev) => ({
            ...prev,
            globe: { ...prev.globe, activeArcSet: 'marubishi', packetSurge: true },
            telemetry: { ...prev.telemetry, breachedPorts: [22, 443], decryptActive: true, decryptProgress: 22 },
          }),
        },
      },
      {
        id: 'mrb-2',
        stepLabel: 'PHASE 02/10 // ENTERPRISE TOPOLOGY DISCOVERY',
        prompt: 'bluewalker@ghost-node01:~/ops/marubishi#',
        command: 'bw-topo-scan --domain marubishi-fin.internal --map-tiers dmz,core,vault',
        stdout: [
          { text: '[*] Probing internal settlement service mesh...', level: 'dim' },
          { text: '[+] Discovered 7 critical nodes across DMZ, CORE-AD, and HSM-VAULT.', level: 'info' },
          { text: '[+] Edge gateway node [EDGE-ENVOY-GW] bridged to tactical graph.', level: 'ok' },
        ],
        effect: {
          openWindows: ['topology'],
          pulseWindows: ['topology'],
          hudToasts: [{ tag: 'TOPOLOGY', message: '7 INTERNAL NODES MAPPED TO GRAPH', accent: 'emerald' }],
          mutateState: (prev) => ({
            ...prev,
            topology: { ...prev.topology, compromisedCount: 2 },
            telemetry: { ...prev.telemetry, breachedPorts: [22, 88, 389, 443], decryptProgress: 36 },
          }),
        },
      },
      {
        id: 'mrb-3',
        stepLabel: 'PHASE 03/10 // MEMORY BUFFER STREAM INJECTION',
        prompt: 'bluewalker@ghost-node01:~/ops/marubishi#',
        command: 'bw-frame-inject --node edge-envoy-gw --stream virtual_auth_token --speed turbo',
        stdout: [
          { text: '[*] Aligning frame buffer offset 0x7fff94a0c110...', level: 'dim' },
          { text: '[+] Streaming virtual session descriptors (32,768 bytes)...', level: 'info' },
          { text: '[+] Core Bastion & Directory Controller access unlocked!', level: 'highlight' },
        ],
        effect: {
          openWindows: ['packets', 'topology'],
          pulseWindows: ['packets', 'topology'],
          screenGlitch: true,
          overlay: {
            type: 'BREACH',
            title: 'SESSION OVERRIDE LANDED',
            subtitle: 'CORE DIRECTORY CONTROLLER UNLOCKED // PRIVILEGE ELEVATED',
            code: 'BW_AUTH_SYNC_0x01',
            delayMs: 220,
          },
          hudToasts: [{ tag: 'HEX-STREAM', message: '32KB TOKEN BUFFER INJECTED', accent: 'amber' }],
          mutateState: (prev) => ({
            ...prev,
            packets: { ...prev.packets, exploitActive: true, payloadName: 'FIN_TOKEN_BRIDGE', injectedBytes: 32768 },
            topology: { ...prev.topology, compromisedCount: 4 },
            telemetry: { ...prev.telemetry, decryptProgress: 52 },
          }),
        },
      },
      {
        id: 'mrb-4',
        stepLabel: 'PHASE 04/10 // SERVER ROOM CCTV THERMAL CHECK',
        prompt: 'bluewalker@erp-core01:~/ops/marubishi#',
        command: 'bw-cctv-tap --facility tokyo-datacenter-b2 --channels 1..4 --thermal-watch',
        stdout: [
          { text: '[*] Connecting to Datacenter B2 ONVIF camera multiplexer...', level: 'dim' },
          { text: '[+] 4-channel live surveillance feed mirrored (NVG / FLIR / MONO / CORRIDOR).', level: 'info' },
          { text: '[+] Vault floor clear of physical security personnel. Proceeding.', level: 'ok' },
        ],
        effect: {
          openWindows: ['cctv'],
          pulseWindows: ['cctv'],
          hudToasts: [{ tag: 'CCTV-4CH', message: 'DATACENTER B2 FEEDS ONLINE', accent: 'emerald' }],
          mutateState: (prev) => ({
            ...prev,
            cctv: { ...prev.cctv, alertChannel: 1 },
          }),
        },
      },
      {
        id: 'mrb-5',
        stepLabel: 'PHASE 05/10 // SIEM ANOMALY ALERT & COUNTER-PROBE',
        prompt: 'bluewalker@erp-core01:~/ops/marubishi#',
        command: 'bw-vault-unlock --cluster gfl-settlement-db --request-hsm-slot 0',
        stdout: [
          { text: '[*] Requesting HSM Signing Slot-0 session handle...', level: 'dim' },
          { text: '[!] ALERT: Financial SOC Anomaly Detector tripped (Rule: HSM_OFF_HOURS_AUTH)!', level: 'err' },
          { text: '[!] Automated SOC counter-trace probing inbound relay!', level: 'warn' },
        ],
        effect: {
          openWindows: ['telemetry', 'packets'],
          pulseWindows: ['telemetry', 'packets'],
          screenGlitch: true,
          overlay: {
            type: 'ALERT',
            title: 'INTRUSION ALERT',
            subtitle: 'SOC SIEM ANOMALY TRIPPED // ACTIVE COUNTER-TRACE DETECTED',
            code: 'ERR_SIEM_HSM_0x9F',
            delayMs: 220,
          },
          hudToasts: [{ tag: 'SOC-ALERT', message: 'SIEM RULE TRIPPED ON HSM SLOT-0', accent: 'crimson' }],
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
        stepLabel: 'PHASE 06/10 // STEALTH CIRCUIT ROTATION & TRACE SCRUB',
        prompt: 'bluewalker@erp-core01:~/ops/marubishi#',
        command: 'bw-cloak-rotate --reroute bucharest,zurich --mask-telemetry --calm-siem',
        stdout: [
          { text: '[*] Rotating ephemeral circuit keys across 4 international relays...', level: 'dim' },
          { text: '[+] Synthetic heartbeat fed to SOC collector — alert status downgraded to FALSE_POSITIVE.', level: 'ok' },
          { text: '[+] HSM Vault & PostgreSQL Settlement nodes unlocked.', level: 'highlight' },
        ],
        effect: {
          openWindows: ['globe', 'topology'],
          pulseWindows: ['globe', 'topology'],
          overlay: {
            type: 'TRACE_EVADED',
            title: 'COUNTER-TRACE EVADED',
            subtitle: 'RELAY CIRCUIT ROTATED // SIEM ALERT SUPPRESSED',
            code: 'BW_CLOAK_OK_0x24',
            delayMs: 200,
          },
          hudToasts: [{ tag: 'STEALTH', message: 'SIEM TELEMETRY SPOOFED CLEANLY', accent: 'cyan' }],
          mutateState: (prev) => ({
            ...prev,
            telemetry: { ...prev.telemetry, signalSpike: false, decryptProgress: 84 },
            topology: { ...prev.topology, compromisedCount: 6 },
          }),
        },
      },
      {
        id: 'mrb-7',
        stepLabel: 'PHASE 07/10 // TREASURY VOICE CONFIRMATION INTERCEPT',
        prompt: 'bluewalker@erp-core01:~/ops/marubishi#',
        command: 'bw-voice-tap --trunk sip-fin-approval --decode-codec opus-48k --live-transcript',
        stdout: [
          { text: '[*] Tapping automated treasury voice-verification trunk...', level: 'dim' },
          { text: '[+] Dual-channel voiceprint captured & authorization PIN extracted: [8841-DELTA].', level: 'ok' },
        ],
        effect: {
          openWindows: ['voice'],
          pulseWindows: ['voice'],
          hudToasts: [{ tag: 'VOICE-TAP', message: 'TREASURY AUTH PIN DECODED', accent: 'amber' }],
          mutateState: (prev) => ({
            ...prev,
            voice: {
              ...prev.voice,
              interceptActive: true,
              frequencyMhz: 'SIP-TLS 5061 // OPUS-48K',
              callerA: 'FIN_DIRECTOR_EXT402',
              callerB: 'SWIFT_CLEARING_BOT',
              decryptPct: 99,
              transcriptLines: [
                { lang: 'JA', speaker: 'EXT-402', text: 'GFL社宛て送金バッチ0891、承認コード8841-DELTAを送出。' },
                { lang: 'EN', speaker: 'GATEWAY', text: 'Voiceprint verified (99.2%). Batch TX-MRB-2026-0891 unlocked.' },
                { lang: 'SYS', speaker: 'BW-AI', text: '>> Token cloned into active ledger session.' },
              ],
            },
          }),
        },
      },
      {
        id: 'mrb-8',
        stepLabel: 'PHASE 08/10 // SWIFT MT103 LEDGER REWRITE ($10M -> $100M)',
        prompt: 'svc_swift@erp-fin01:/var/swift/outbox#',
        command: 'bw-ledger-edit --tx TX-MRB-2026-0891 --set-usd 100000000.00 --resign-digest',
        stdout: [
          { text: '[*] Opening pending wire batch TX-MRB-2026-0891 [GFL ENERGY DEVELOPMENT LLC]...', level: 'info' },
          { text: '[-] ORIGINAL :32A: USD 10,000,000.00  (DIGEST: 7f4a9c18e2b0...)', level: 'warn' },
          { text: '[+] MODIFIED :32A: USD 100,000,000.00 (DIGEST: e901f84b3c6d...)', level: 'highlight' },
          { text: '[+] HSM Slot-0 cryptographic signature recalculated and verified!', level: 'ok' },
        ],
        effect: {
          openWindows: ['ledger', 'topology'],
          pulseWindows: ['ledger', 'topology'],
          hudToasts: [
            { tag: 'MT103-DIFF', message: '$10,000,000 -> $100,000,000 REWRITTEN', accent: 'amber' },
            { tag: 'CROWN-NODE', message: '7/7 TOPOLOGY NODES UNDER CONTROL', accent: 'emerald' },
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
        stepLabel: 'PHASE 09/10 // ORBITAL SATCOM OFFSHORE NODE TRACKING',
        prompt: 'svc_swift@erp-fin01:/var/swift/outbox#',
        command: 'bw-orbital-sar --track-correspondent balkan-clearing-dc --zoom 3.8 --sensor sar',
        stdout: [
          { text: '[*] Tasking LEO commercial SAR pass over Balkan clearing facility...', level: 'dim' },
          { text: '[+] Downlink dish activity confirmed — offshore receiving server online.', level: 'ok' },
        ],
        effect: {
          openWindows: ['satellite'],
          pulseWindows: ['satellite'],
          overlay: {
            type: 'SATELLITE_LOCK',
            title: 'ORBITAL SAR UPLINK LOCKED',
            subtitle: 'OFFSHORE CLEARING FACILITY CONFIRMED ACTIVE // 3.8x ZOOM',
            code: 'SAT_KH11_PASS_09',
            delayMs: 200,
          },
          mutateState: (prev) => ({
            ...prev,
            satellite: {
              ...prev.satellite,
              orbitMode: 'SAR_SYNTHETIC',
              zoomLevel: 3.8,
              lockedCoords: '42.6977°N, 23.3219°E [CLEARING-HUB]',
              targetLabel: 'OFFSHORE SWIFT RECEIVER DISH',
              scanning: true,
            },
          }),
        },
      },
      {
        id: 'mrb-10',
        stepLabel: 'PHASE 10/10 // WIRE DISPATCH & ZERO-TRACE PURGE',
        prompt: 'svc_swift@erp-fin01:/var/swift/outbox#',
        command: 'bw-swift-dispatch --tx TX-MRB-2026-0891 --commit && bw-clean-session --all-nodes',
        stdout: [
          { text: '[*] Releasing MT103 wire batch to international clearing gateway...', level: 'info' },
          { text: '[+] ACK UETR 8a94c2e0-5b11-4d98-9c31-0094f82e11a7 — $100,000,000.00 SETTLED!', level: 'highlight' },
          { text: '[+] Scrubbing volatile session logs & restoring CCTV loop to nominal.', level: 'ok' },
          { text: '[+] PRIMARY MISSION COMPLETE — CONTINUOUS LIVE-OPS UNLOCKED!', level: 'ok' },
        ],
        effect: {
          openWindows: ['ledger', 'globe'],
          pulseWindows: ['ledger', 'globe'],
          overlay: {
            type: 'PASSED',
            title: 'OVERRIDE COMPLETE',
            subtitle: 'SWIFT WIRE $100,000,000 DISPATCHED // ZERO TRACES REMAINING',
            code: 'BW-OP-MARUBISHI // SUCCESS',
            delayMs: 220,
          },
          hudToasts: [{ tag: 'COMPLETE', message: '$100M SETTLED // LIVE-OPS MODE ACTIVE', accent: 'emerald' }],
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
      '現地キャリア交換局への侵入から暗号化通話の傍受・声紋デコード、BGP遅延三角測量、合成開口レーダー衛星（SAR）による砂漠の廃サイロ特定まで全10段階を実行する。',
    objectives: [
      '地域テレコム交換局コアルーターのトポロジ掌握とパケットミラー確立',
      '暗号化VoIP通話のリアルタイム復号と幹部通信トランスクリプト抽出',
      'キャリア逆探知トラップの回避とBGP/基地局タイミング三角測量',
      'LEO偵察衛星SARスキャンと戦術レーダー照準による敵拠点座標の完全ロック',
    ],
    accentColor: '#ffb020',
    initialWindows: ['terminal', 'telemetry', 'globe'],
    commands: [
      {
        id: 'sn-1',
        stepLabel: 'PHASE 01/10 // STEPPE CARRIER VLAN BRIDGE',
        prompt: 'bluewalker@sigint-tap04:~/ops/silent-night#',
        command: 'bw-carrier-bridge --vlan 408 --exchange steppe-ixp-core --mirror-duplex',
        stdout: [
          { text: '[*] Attaching virtual tap to Steppe Carrier Core VLAN 408...', level: 'dim' },
          { text: '[+] Full-duplex packet mirror active (14.2 Gbps throughput, 0% loss).', level: 'ok' },
        ],
        effect: {
          openWindows: ['telemetry', 'globe'],
          pulseWindows: ['telemetry', 'globe'],
          hudToasts: [{ tag: 'VLAN-408', message: 'DUPLEX CARRIER TAP ESTABLISHED', accent: 'cyan' }],
          mutateState: (prev) => ({
            ...prev,
            globe: { ...prev.globe, activeArcSet: 'silent_night', packetSurge: true },
            telemetry: { ...prev.telemetry, signalSpike: true, decryptActive: true, decryptProgress: 25, breachedPorts: [53, 179, 5060] },
          }),
        },
      },
      {
        id: 'sn-2',
        stepLabel: 'PHASE 02/10 // EXCHANGE SWITCH TOPOLOGY MAPPING',
        prompt: 'bluewalker@sigint-tap04:~/ops/silent-night#',
        command: 'bw-topo-scan --asn AS49812 --discover-sbc --graph-links',
        stdout: [
          { text: '[*] Enumerating Session Border Controllers & mobile trunk gateways...', level: 'dim' },
          { text: '[+] 7 carrier switching nodes mapped; 3 core relays bridged.', level: 'ok' },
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
        stepLabel: 'PHASE 03/10 // SIGNALING BUFFER FRAME STREAM',
        prompt: 'bluewalker@sigint-tap04:~/ops/silent-night#',
        command: 'bw-frame-inject --target sbc-core-04 --module srtp_session_tap --alloc 64k',
        stdout: [
          { text: '[*] Streaming media-proxy hook frames into SBC-CORE-04...', level: 'info' },
          { text: '[+] Ephemeral SRTP session keys mirrored to local RAM buffer!', level: 'highlight' },
        ],
        effect: {
          openWindows: ['packets'],
          pulseWindows: ['packets'],
          screenGlitch: true,
          overlay: {
            type: 'BREACH',
            title: 'SBC MEDIA CORE HOOKED',
            subtitle: 'EPHEMERAL SRTP KEYS MIRRORED TO DECODER ENGINE',
            code: 'SIGINT_HOOK_0x3A',
            delayMs: 200,
          },
          mutateState: (prev) => ({
            ...prev,
            packets: { ...prev.packets, exploitActive: true, payloadName: 'SRTP_KEY_MIRROR', injectedBytes: 65536 },
            topology: { ...prev.topology, compromisedCount: 5 },
            telemetry: { ...prev.telemetry, decryptProgress: 55 },
          }),
        },
      },
      {
        id: 'sn-4',
        stepLabel: 'PHASE 04/10 // LIVE ENCRYPTED CALL INTERCEPT',
        prompt: 'bluewalker@sigint-tap04:~/ops/silent-night#',
        command: 'bw-voice-tap --filter "+976-8814-*" --decrypt-stream --transcribe-realtime',
        stdout: [
          { text: '[*] Locking onto encrypted VoIP call sip:ghost-cmd@185.19.82.4...', level: 'info' },
          { text: '[+] Live voice waveform & multi-language transcript streaming!', level: 'ok' },
        ],
        effect: {
          openWindows: ['voice'],
          pulseWindows: ['voice'],
          hudToasts: [{ tag: 'SIGINT-VOICE', message: 'HOSTILE COMMAND CALL DECODED', accent: 'amber' }],
          mutateState: (prev) => ({
            ...prev,
            voice: {
              ...prev.voice,
              interceptActive: true,
              frequencyMhz: 'LTE-BAND-3 // SRTP-AES128',
              callerA: 'CELL_+976_8814_9920',
              callerB: 'HIDDEN_PBX_185.19.82.4',
              decryptPct: 96,
              transcriptLines: [
                { lang: 'RU/MN', speaker: 'CALLER-A', text: 'メインサーバーを第3廃サイロ地下へ移設完了。衛星リンク起動。' },
                { lang: 'EN', speaker: 'PBX-NODE', text: 'Acknowledged. Keep diesel generators masked under thermal tarp.' },
                { lang: 'SYS', speaker: 'BW-GEO', text: '>> Acoustic echo & RTT signature tagged for triangulation!' },
              ],
            },
          }),
        },
      },
      {
        id: 'sn-5',
        stepLabel: 'PHASE 05/10 // CARRIER TRACEBACK ALARM',
        prompt: 'bluewalker@sigint-tap04:~/ops/silent-night#',
        command: 'bw-cell-probe --query-hlr --imsi-target 42899018472 --timing-advance',
        stdout: [
          { text: '[*] Querying cellular Home Location Register for Timing Advance...', level: 'dim' },
          { text: '[!] WARNING: Telecom NOC Firewall detected HLR query anomaly!', level: 'err' },
          { text: '[!] Active traceback sweep inbound on Fiber Trunk #09!', level: 'warn' },
        ],
        effect: {
          openWindows: ['telemetry'],
          pulseWindows: ['telemetry'],
          screenGlitch: true,
          overlay: {
            type: 'ALERT',
            title: 'FIREWALL BREACH',
            subtitle: 'TELECOM NOC TRACEBACK DETECTED // EVASIVE MANEUVER REQUIRED',
            code: 'NOC_TRACE_0x44',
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
        stepLabel: 'PHASE 06/10 // DECOY AS-PATH CLOAK & REROUTE',
        prompt: 'bluewalker@sigint-tap04:~/ops/silent-night#',
        command: 'bw-cloak-rotate --spoof-asn AS64512 --bounce almaty,istanbul --scrub-logs',
        stdout: [
          { text: '[*] Deflecting NOC probe into decoy honeypot subnet...', level: 'info' },
          { text: '[+] Traceback neutralized! Stealth tap remains undetected.', level: 'ok' },
        ],
        effect: {
          openWindows: ['globe'],
          pulseWindows: ['globe'],
          overlay: {
            type: 'TRACE_EVADED',
            title: 'TRACEBACK DEFLECTED',
            subtitle: 'BGP DECOY PATH DEPLOYED // SIGINT TAP CLOAKED',
            code: 'CLOAK_ASN_OK',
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
        stepLabel: 'PHASE 07/10 // BGP & CELL-ID RTT TRIANGULATION',
        prompt: 'bluewalker@sigint-tap04:~/ops/silent-night#',
        command: 'bw-geo-triangulate --prefix 185.19.82.0/24 --lac 4109 --cid 88214 --solve',
        stdout: [
          { text: '[*] Solving hyperbolic RTT equations across 3 regional fiber anchors...', level: 'dim' },
          { text: '    Almaty Anchor: 14.21ms | Ulaanbaatar IXP: 1.84ms | Cell TA=3 (1.65km SW)', level: 'info' },
          { text: '[+] COORDINATE CONVERGENCE: 47.6373°N, 106.4857°E (Abandoned Silo #3)!', level: 'highlight' },
        ],
        effect: {
          openWindows: ['globe'],
          pulseWindows: ['globe'],
          hudToasts: [{ tag: 'TRIANGULATED', message: '47.6373°N, 106.4857°E PINPOINTED', accent: 'emerald' }],
          mutateState: (prev) => ({
            ...prev,
            globe: { ...prev.globe, lockedTarget: '47.6373°N, 106.4857°E [SILO #3]' },
          }),
        },
      },
      {
        id: 'sn-8',
        stepLabel: 'PHASE 08/10 // LEO SATELLITE THERMAL-IR CONFIRMATION',
        prompt: 'bluewalker@sigint-tap04:~/ops/silent-night#',
        command: 'bw-orbital-sar --coords 47.6373,106.4857 --sensor thermal-ir --zoom 3.8',
        stdout: [
          { text: '[*] Slewing LEO Thermal-IR sensor over 47.6373°N, 106.4857°E...', level: 'dim' },
          { text: '[+] Subterranean exhaust heat plume (+48.6°C) detected under Silo #3!', level: 'highlight' },
        ],
        effect: {
          openWindows: ['satellite'],
          pulseWindows: ['satellite'],
          overlay: {
            type: 'SATELLITE_LOCK',
            title: 'THERMAL PLUME CONFIRMED',
            subtitle: 'UNDERGROUND SERVER SILO VERIFIED VIA ORBITAL IR',
            code: 'ORBIT_IR_LOCK_08',
            delayMs: 200,
          },
          mutateState: (prev) => ({
            ...prev,
            satellite: {
              ...prev.satellite,
              orbitMode: 'THERMAL_IR',
              zoomLevel: 3.8,
              lockedCoords: '47.6373°N, 106.4857°E [SILO #3]',
              targetLabel: 'HIDDEN SERVER COOLING VENT (+48.6°C)',
              scanning: true,
            },
          }),
        },
      },
      {
        id: 'sn-9',
        stepLabel: 'PHASE 09/10 // PERIMETER CAMERA & SENTRY BIOMETRIC ID',
        prompt: 'bluewalker@sigint-tap04:~/ops/silent-night#',
        command: 'bw-cctv-tap --remote-silo 185.19.82.19 --run-biometrics --passes 3',
        stdout: [
          { text: '[*] Accessing compound wireless perimeter cams & enhancing sentry ROI...', level: 'info' },
          { text: '[+] 3-Pass Super-Resolution complete: High-value operative confirmed on site!', level: 'ok' },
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
        stepLabel: 'PHASE 10/10 // TACTICAL RADAR HANDOFF & MISSION LOCK',
        prompt: 'bluewalker@sigint-tap04:~/ops/silent-night#',
        command: 'bw-tactical-sync --upload-target-package --arm-radar-watch --finalize',
        stdout: [
          { text: '[*] Uploading full geolocation, thermal, and voice dossier to HQ...', level: 'info' },
          { text: '[+] Perimeter airspace radar tracking synced. All 10 phases complete!', level: 'highlight' },
        ],
        effect: {
          openWindows: ['radar', 'globe'],
          pulseWindows: ['radar', 'globe'],
          overlay: {
            type: 'PASSED',
            title: 'ACCESS GRANTED',
            subtitle: 'HOSTILE COMPOUND PINPOINTED // FULL DOSSIER UPLOADED',
            code: 'BW-OP-SILENT-NIGHT // COMPLETE',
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
      '施設監視カメラ4chへの無人ループ映像注入から、衛星SAR偵察、火器管制バストポロジ制圧、DRFM電子戦ジャミング、防空レーダーの完全掌握まで全10段階を遂行する。',
    objectives: [
      'LEO合成開口レーダー衛星による防空陣地（Sector-09）の精密座標特定',
      '4ch監視カメラストリームの乗っ取りと60秒アイドリング映像のシームレス注入',
      'レーダー火器管制データバス侵入とDRFM偽ターゲット大量生成ジャミング',
      'IFF（敵味方識別）マスターオーバーライドによる安全飛行回廊の確立',
    ],
    accentColor: '#ff2a4b',
    initialWindows: ['terminal', 'cctv', 'radar'],
    commands: [
      {
        id: 'hq9-1',
        stepLabel: 'PHASE 01/10 // ORBITAL SAR BATTERY RECONNAISSANCE',
        prompt: 'bluewalker@ew-console:~/ops/iron-dome#',
        command: 'bw-orbital-sar --sector border-s09 --locate-phased-array --zoom 2.4',
        stdout: [
          { text: '[*] Tasking SAR satellite sweep over Border Air Defense Sector-09...', level: 'dim' },
          { text: '[+] Located HT-233 Phased Array Radar & 4 perimeter NVR camera towers.', level: 'ok' },
        ],
        effect: {
          openWindows: ['satellite', 'globe'],
          pulseWindows: ['satellite', 'globe'],
          overlay: {
            type: 'SATELLITE_LOCK',
            title: 'BATTERY COORDINATES LOCKED',
            subtitle: 'HT-233 RADAR & NVR PERIMETER MAPPED FROM LEO',
            code: 'SAR_SECTOR09_LOCK',
            delayMs: 200,
          },
          mutateState: (prev) => ({
            ...prev,
            globe: { ...prev.globe, activeArcSet: 'hq9', packetSurge: true },
            satellite: { ...prev.satellite, orbitMode: 'SAR_SYNTHETIC', zoomLevel: 2.4, targetLabel: 'HQ-9 RADAR BATTERY S-09', scanning: true },
          }),
        },
      },
      {
        id: 'hq9-2',
        stepLabel: 'PHASE 02/10 // 4CH CCTV LOOP VIDEO INJECTION',
        prompt: 'bluewalker@ew-console:~/ops/iron-dome#',
        command: 'bw-cctv-loop --nvr 192.168.88.10 --channels 1..4 --clip clean_idle_60s.h264',
        stdout: [
          { text: '[*] Synchronizing keyframe boundaries on CH-01..CH-04...', level: 'dim' },
          { text: '[+] 60-second clean idle loop injected! Guard room sees static empty perimeter.', level: 'highlight' },
        ],
        effect: {
          openWindows: ['cctv'],
          pulseWindows: ['cctv'],
          hudToasts: [{ tag: 'CCTV-SPOOF', message: '4CH 60s IDLE LOOP ACTIVE', accent: 'amber' }],
          mutateState: (prev) => ({
            ...prev,
            cctv: { ...prev.cctv, loopInjected: true, alertChannel: null },
          }),
        },
      },
      {
        id: 'hq9-3',
        stepLabel: 'PHASE 03/10 // DEFENSE GRID TOPOLOGY DISCOVERY',
        prompt: 'bluewalker@ew-console:~/ops/iron-dome#',
        command: 'bw-topo-scan --grid sector09-ew.internal --enumerate-controllers',
        stdout: [
          { text: '[*] Mapping tactical fiber ring between C2 bunker and radar van...', level: 'info' },
          { text: '[+] 4 tactical controllers discovered and bridged to graph.', level: 'ok' },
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
        stepLabel: 'PHASE 04/10 // FIRE-CONTROL BUS TELEMETRY TAP',
        prompt: 'bluewalker@ew-console:~/ops/iron-dome#',
        command: 'bw-radar-link --bus vcan0 --attach ht233-fcr --stream-polar-tracks',
        stdout: [
          { text: '[*] Bridging fire-control polar track bus (X/C-Band 9.45 GHz)...', level: 'dim' },
          { text: '[+] Live azimuth sweep & 7 airborne tracks streaming to Radar Scope!', level: 'ok' },
        ],
        effect: {
          openWindows: ['radar'],
          pulseWindows: ['radar'],
          hudToasts: [{ tag: 'RADAR-TAP', message: 'HT-233 POLAR TRACKS STREAMING', accent: 'cyan' }],
          mutateState: (prev) => ({
            ...prev,
            radar: { ...prev.radar, mode: 'TRACK_LOCK', threatCount: 7 },
            telemetry: { ...prev.telemetry, breachedPorts: [22, 502, 554, 9100], decryptProgress: 48 },
          }),
        },
      },
      {
        id: 'hq9-5',
        stepLabel: 'PHASE 05/10 // DSP FIRMWARE BUFFER INJECTION',
        prompt: 'bluewalker@ew-console:~/ops/iron-dome#',
        command: 'bw-frame-inject --target ht233-dsp01 --stream ew_waveform_hook --size 128k',
        stdout: [
          { text: '[*] Uploading custom DSP waveform table into radar signal processor...', level: 'info' },
          { text: '[+] Signal processor ring buffer hooked (131,072 bytes).', level: 'highlight' },
        ],
        effect: {
          openWindows: ['packets', 'topology'],
          pulseWindows: ['packets', 'topology'],
          screenGlitch: true,
          overlay: {
            type: 'BREACH',
            title: 'RADAR DSP HOOKED',
            subtitle: 'SIGNAL PROCESSOR WAVEFORM TABLE ACCESSED',
            code: 'EW_DSP_SYNC_0x55',
            delayMs: 200,
          },
          mutateState: (prev) => ({
            ...prev,
            packets: { ...prev.packets, exploitActive: true, payloadName: 'DRFM_DSP_WAVE', injectedBytes: 131072 },
            topology: { ...prev.topology, compromisedCount: 5 },
          }),
        },
      },
      {
        id: 'hq9-6',
        stepLabel: 'PHASE 06/10 // COMMAND BUNKER RADIO INTERCEPT',
        prompt: 'bluewalker@ew-console:~/ops/iron-dome#',
        command: 'bw-voice-tap --uhf 318.450MHz --demodulate- tactical --live-subtitles',
        stdout: [
          { text: '[*] Tuning SDR receiver to Sector-09 UHF battery command net...', level: 'dim' },
          { text: '[+] Live command bunker radio communications decoded!', level: 'ok' },
        ],
        effect: {
          openWindows: ['voice'],
          pulseWindows: ['voice'],
          mutateState: (prev) => ({
            ...prev,
            voice: {
              ...prev.voice,
              interceptActive: true,
              frequencyMhz: 'UHF 318.450 MHz // MIL-COM',
              callerA: 'BATTERY_CMD_S09',
              callerB: 'RADAR_VAN_02',
              decryptPct: 94,
              transcriptLines: [
                { lang: 'CN/RU', speaker: 'RADAR-02', text: 'カメラ映像は異常なし。ただしXバンド帯に微弱な位相ノイズを観測。' },
                { lang: 'CN/RU', speaker: 'CMD-S09', text: 'ECCM周波数ホッピング待機。未確認機接近時は即時ロックせよ。' },
              ],
            },
          }),
        },
      },
      {
        id: 'hq9-7',
        stepLabel: 'PHASE 07/10 // DRFM PHANTOM TARGET SATURATION',
        prompt: 'bluewalker@ew-console:~/ops/iron-dome#',
        command: 'bw-drfm-jam --freq 9.45GHz --spawn-phantoms 24 --velocity 680m/s --engage',
        stdout: [
          { text: '[*] Engaging Digital RF Memory Range-Gate Pull-Off...', level: 'info' },
          { text: '[+] Spawning 24 high-RCS phantom echoes across all azimuth sectors!', level: 'highlight' },
        ],
        effect: {
          openWindows: ['radar', 'telemetry'],
          pulseWindows: ['radar', 'telemetry'],
          screenGlitch: true,
          overlay: {
            type: 'EMP_JAM',
            title: 'DRFM SPECTRUM SATURATED',
            subtitle: '24 PHANTOM TARGETS INJECTED // KALMAN FILTER BLINDED',
            code: 'EW_DRFM_JAM_0x99',
            delayMs: 200,
          },
          hudToasts: [{ tag: 'EW-JAMMING', message: '24 PHANTOM RADAR BLIPS ACTIVE', accent: 'crimson' }],
          mutateState: (prev) => ({
            ...prev,
            radar: { ...prev.radar, mode: 'DRFM_JAMMING', threatCount: 24 },
            telemetry: { ...prev.telemetry, signalSpike: true, decryptProgress: 78 },
          }),
        },
      },
      {
        id: 'hq9-8',
        stepLabel: 'PHASE 08/10 // ECCM COUNTER-LOCK ALARM',
        prompt: 'bluewalker@ew-console:~/ops/iron-dome#',
        command: 'bw-plc-unlock --controller fcr-interlock-01 --request-master-coil',
        stdout: [
          { text: '[!] ALERT: HQ-9 Automated ECCM Counter-Lock triggered battery klaxon!', level: 'err' },
          { text: '[!] Hardware watchdog attempting emergency bus reset!', level: 'warn' },
        ],
        effect: {
          openWindows: ['telemetry'],
          pulseWindows: ['telemetry'],
          screenGlitch: true,
          overlay: {
            type: 'ALERT',
            title: 'INTRUSION ALERT',
            subtitle: 'HQ-9 ECCM WATCHDOG ALARM // COUNTER-LOCK ENGAGED',
            code: 'ECCM_ALARM_0x77',
            delayMs: 220,
          },
        },
      },
      {
        id: 'hq9-9',
        stepLabel: 'PHASE 09/10 // WATCHDOG FREEZE & BUS CLOAK',
        prompt: 'bluewalker@ew-console:~/ops/iron-dome#',
        command: 'bw-cloak-rotate --freeze-watchdog --emulate-nominal-status --lock-tty',
        stdout: [
          { text: '[*] Feeding synthetic green-board telemetry to operator console...', level: 'info' },
          { text: '[+] Watchdog disarmed! All 7 defense grid nodes under control.', level: 'ok' },
        ],
        effect: {
          openWindows: ['topology'],
          pulseWindows: ['topology'],
          overlay: {
            type: 'TRACE_EVADED',
            title: 'WATCHDOG NEUTRALIZED',
            subtitle: 'SYNTHETIC GREEN-BOARD STATUS ACTIVE // CONSOLE LOCKED',
            code: 'PLC_CLOAK_0x09',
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
        stepLabel: 'PHASE 10/10 // MASTER IFF OVERRIDE & SAFE CORRIDOR',
        prompt: 'bluewalker@ew-console:~/ops/iron-dome#',
        command: 'bw-iff-seize --corridor ALPHA-NORTH --set-safe-lock --commit-master',
        stdout: [
          { text: '[*] Writing friendly IFF whitelist & engaging launch-inhibit safe lock...', level: 'info' },
          { text: '[+] Safe Air Corridor ALPHA-NORTH opened across Sector-09!', level: 'highlight' },
          { text: '[+] HQ-9 RADAR & CCTV GRID 100% UNDER BLUEWALKER CONTROL.', level: 'ok' },
        ],
        effect: {
          openWindows: ['radar', 'cctv'],
          pulseWindows: ['radar', 'cctv'],
          overlay: {
            type: 'PASSED',
            title: 'OVERRIDE COMPLETE',
            subtitle: 'HQ-9 AIR DEFENSE SEIZED // SAFE FLIGHT CORRIDOR OPEN',
            code: 'BW-OP-IRONDOME // SEIZED',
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
      'バクー広域監視カメラ網への接続から、3段階超解像AI（Pass 1→2→3）による別班ターゲット顔認証、衛星コンボイ追尾、追跡部隊の信号封鎖、国境ゲート開放まで全10段階を遂行する。',
    objectives: [
      'バクー都市交通監視グリッドへの接続とハイウェイE119カメラ映像取得',
      '段階的超解像処理（Pass 1 → Pass 2 → Pass 3）と68点顔認証による別班員特定',
      '追跡部隊の無線傍受・LEO衛星コンボイ追尾・都市信号グリーンウェーブ形成',
      '国境検問ゲート開放と外交トランスポンダ認証による完全脱出支援',
    ],
    accentColor: '#00ff88',
    initialWindows: ['terminal', 'cctv', 'biometrics'],
    commands: [
      {
        id: 'baku-1',
        stepLabel: 'PHASE 01/10 // CAUCASUS RELAY & CCTV GRID LINK',
        prompt: 'bluewalker@caucasus-relay:~/ops/baku-extract#',
        command: 'bw-relay --hop tokyo,istanbul,baku && bw-cctv-tap --sector highway-e119',
        stdout: [
          { text: '[*] Connecting multi-hop tactical relay into Baku Metro NVR grid...', level: 'dim' },
          { text: '[+] 4 surveillance feeds online! Motion ROI #9941 flagged on CAM-03.', level: 'highlight' },
        ],
        effect: {
          openWindows: ['globe', 'cctv'],
          pulseWindows: ['globe', 'cctv'],
          hudToasts: [{ tag: 'BAKU-GRID', message: 'CAM-03 ROI #9941 FLAGGED', accent: 'cyan' }],
          mutateState: (prev) => ({
            ...prev,
            globe: { ...prev.globe, activeArcSet: 'baku', packetSurge: true },
            cctv: { ...prev.cctv, alertChannel: 2, selectedChannel: 2 },
          }),
        },
      },
      {
        id: 'baku-2',
        stepLabel: 'PHASE 02/10 // SUPER-RESOLUTION PASS 1 (MOTION DEBLUR)',
        prompt: 'bluewalker@caucasus-relay:~/ops/baku-extract#',
        command: 'bw-biometric-sr --roi cam03_9941.raw --pass 1 --deblur-motion',
        stdout: [
          { text: '[*] Extracting 48x48 low-res crop from CAM-03... Running Pass 1 Deblur...', level: 'dim' },
          { text: '[+] PASS 1 COMPLETE: PSNR 24.8 dB | Preliminary silhouette confidence: 51.2%', level: 'info' },
        ],
        effect: {
          openWindows: ['biometrics'],
          pulseWindows: ['biometrics'],
          hudToasts: [{ tag: 'SUPER-RES P1', message: 'MOTION DEBLUR PSNR 24.8dB', accent: 'cyan' }],
          mutateState: (prev) => ({
            ...prev,
            cctv: { ...prev.cctv, selectedChannel: null },
            biometrics: { ...prev.biometrics, passLevel: 1, matchScore: 51.2 },
          }),
        },
      },
      {
        id: 'baku-3',
        stepLabel: 'PHASE 03/10 // SUPER-RESOLUTION PASS 2 (68-PT MESH)',
        prompt: 'bluewalker@caucasus-relay:~/ops/baku-extract#',
        command: 'bw-biometric-sr --roi cam03_9941.raw --pass 2 --landmarks 68 --hallucinate',
        stdout: [
          { text: '[*] Running ESRGAN Tensor Feature Reconstruction & 68-point mesh alignment...', level: 'info' },
          { text: '[+] PASS 2 COMPLETE: PSNR 31.6 dB | All 68 facial landmarks locked (84.7%)!', level: 'highlight' },
        ],
        effect: {
          openWindows: ['biometrics'],
          pulseWindows: ['biometrics'],
          hudToasts: [{ tag: 'SUPER-RES P2', message: '68-PT FACIAL MESH ALIGNED', accent: 'amber' }],
          mutateState: (prev) => ({
            ...prev,
            biometrics: { ...prev.biometrics, passLevel: 2, matchScore: 84.7 },
          }),
        },
      },
      {
        id: 'baku-4',
        stepLabel: 'PHASE 04/10 // SUPER-RESOLUTION PASS 3 (IDENTITY LOCK)',
        prompt: 'bluewalker@caucasus-relay:~/ops/baku-extract#',
        command: 'bw-biometric-sr --roi cam03_9941.raw --pass 3 --match-dossier beppan_ops',
        stdout: [
          { text: '[*] Executing ArcFace Deep Cosine Similarity verification...', level: 'dim' },
          { text: '[+] PASS 3 MATCH 99.4%: NOGI YUSUKE [BEPPAN // OP-04] CONFIRMED!', level: 'ok' },
          { text: '[+] Target vehicle moving North on Corridor E119 at 68 km/h.', level: 'highlight' },
        ],
        effect: {
          openWindows: ['biometrics'],
          pulseWindows: ['biometrics'],
          overlay: {
            type: 'BREACH',
            title: 'BIOMETRIC MATCH 99.4%',
            subtitle: 'HVT IDENTIFIED: NOGI YUSUKE [BEPPAN-04] // TRACKING LIVE',
            code: 'BIO_ARCFACE_LOCK',
            delayMs: 200,
          },
          hudToasts: [{ tag: 'ID-VERIFIED', message: 'NOGI YUSUKE (99.4% CONFIRMED)', accent: 'emerald' }],
          mutateState: (prev) => ({
            ...prev,
            biometrics: { ...prev.biometrics, passLevel: 3, matchScore: 99.4 },
          }),
        },
      },
      {
        id: 'baku-5',
        stepLabel: 'PHASE 05/10 // ORBITAL CONVOY & PURSUIT TRACKING',
        prompt: 'bluewalker@caucasus-relay:~/ops/baku-extract#',
        command: 'bw-orbital-sar --corridor baku-e119-north --sensor kh11-optic --zoom 3.8',
        stdout: [
          { text: '[*] Locking LEO Optical sensor onto Extraction SUV & trailing pursuit units...', level: 'dim' },
          { text: '[+] Warning: 3 pursuit vehicles closing distance (-1.4 km behind HVT)!', level: 'warn' },
        ],
        effect: {
          openWindows: ['satellite'],
          pulseWindows: ['satellite'],
          overlay: {
            type: 'SATELLITE_LOCK',
            title: 'EXTRACTION CONVOY TRACKED',
            subtitle: 'KH-11 OPTICAL LOCK ON CORRIDOR E119 // 3 PURSUIT UNITS DETECTED',
            code: 'KH11_CONVOY_05',
            delayMs: 200,
          },
          mutateState: (prev) => ({
            ...prev,
            satellite: {
              ...prev.satellite,
              orbitMode: 'OPTICAL_KH11',
              zoomLevel: 3.8,
              targetLabel: 'EXTRACTION SUV [E119 NORTH]',
              scanning: true,
            },
          }),
        },
      },
      {
        id: 'baku-6',
        stepLabel: 'PHASE 06/10 // PURSUIT RADIO INTERCEPT',
        prompt: 'bluewalker@caucasus-relay:~/ops/baku-extract#',
        command: 'bw-voice-tap --net patrol-tetra-412 --decrypt-tea2 --live-feed',
        stdout: [
          { text: '[*] Decoding tactical pursuit radio group TETRA-412...', level: 'info' },
          { text: '[+] Intercepted checkpoint lockdown order at Gate-07!', level: 'highlight' },
        ],
        effect: {
          openWindows: ['voice'],
          pulseWindows: ['voice'],
          mutateState: (prev) => ({
            ...prev,
            voice: {
              ...prev.voice,
              interceptActive: true,
              frequencyMhz: 'TETRA 412.825 MHz // PURSUIT',
              callerA: 'PURSUIT_LEAD_01',
              callerB: 'GATE_07_COMMAND',
              decryptPct: 97,
              transcriptLines: [
                { lang: 'AZ/RU', speaker: 'PURSUIT-01', text: 'ターゲット車両は北ハイウェイE119を北上中！交差点09で封鎖せよ！' },
                { lang: 'AZ/RU', speaker: 'GATE-07', text: '了解。国境検問ゲート07の油圧バリケードを閉鎖準備。' },
              ],
            },
          }),
        },
      },
      {
        id: 'baku-7',
        stepLabel: 'PHASE 07/10 // MUNICIPAL TRAFFIC SCADA GREEN-WAVE',
        prompt: 'bluewalker@caucasus-relay:~/ops/baku-extract#',
        command: 'bw-traffic-ctl --corridor e119-jct-1..14 --green-wave-hvt --red-lock-pursuit',
        stdout: [
          { text: '[*] Seizing 14 urban traffic signal controllers along E119...', level: 'info' },
          { text: '[+] Green-wave cleared for HVT; cross-traffic & bollards raised behind!', level: 'ok' },
        ],
        effect: {
          openWindows: ['topology', 'packets'],
          pulseWindows: ['topology', 'packets'],
          hudToasts: [{ tag: 'GREEN-WAVE', message: '14 TRAFFIC JUNCTIONS OVERRIDDEN', accent: 'emerald' }],
          mutateState: (prev) => ({
            ...prev,
            topology: { ...prev.topology, compromisedCount: 5 },
            packets: { ...prev.packets, exploitActive: true, payloadName: 'UTMC_SIGNAL_SYNC', injectedBytes: 49152 },
          }),
        },
      },
      {
        id: 'baku-8',
        stepLabel: 'PHASE 08/10 // BORDER SOC COUNTER-OVERRIDE ALERT',
        prompt: 'bluewalker@caucasus-relay:~/ops/baku-extract#',
        command: 'bw-gate-bridge --checkpoint az-border-gate07 --access-barrier-plc',
        stdout: [
          { text: '[!] ALERT: Border Cyber-SOC detected remote SCADA control at Gate-07!', level: 'err' },
          { text: '[!] Manual lockdown command colliding on PLC control bus!', level: 'warn' },
        ],
        effect: {
          openWindows: ['telemetry', 'radar'],
          pulseWindows: ['telemetry', 'radar'],
          screenGlitch: true,
          overlay: {
            type: 'ALERT',
            title: 'ACCESS DENIED',
            subtitle: 'BORDER SOC MANUAL LOCKDOWN CLASH // OVERRIDING BUS',
            code: 'GATE07_SOC_CLASH',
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
        stepLabel: 'PHASE 09/10 // RF TRANSPONDER JAM & DIPLOMATIC TOKEN',
        prompt: 'bluewalker@caucasus-relay:~/ops/baku-extract#',
        command: 'bw-drfm-jam --uhf-pursuit-comms && bw-rfid-emulate --token DIPLOMAT-CD-009',
        stdout: [
          { text: '[*] Blanking local pursuit radio repeaters & emulating Diplomatic RFID token...', level: 'info' },
          { text: '[+] Gate-07 ANPR & RFID reader accepted Diplomatic Convoy clearance!', level: 'highlight' },
        ],
        effect: {
          openWindows: ['radar', 'topology'],
          pulseWindows: ['radar', 'topology'],
          overlay: {
            type: 'EMP_JAM',
            title: 'PURSUIT COMMS JAMMED',
            subtitle: 'DIPLOMATIC RFID TOKEN ACCEPTED AT GATE-07',
            code: 'RFID_CD009_VALID',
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
        stepLabel: 'PHASE 10/10 // GATE-07 OPEN & EXTRACTION COMPLETE',
        prompt: 'bluewalker@caucasus-relay:~/ops/baku-extract#',
        command: 'bw-gate-open --barrier GATE-07 --hold 45s --scrub-anpr-cameras',
        stdout: [
          { text: '[*] Raising hydraulic barrier GATE-07 and looping checkpoint CCTV...', level: 'info' },
          { text: '[+] Extraction vehicle crossed safely into diplomatic airbase zone!', level: 'highlight' },
          { text: '[+] MISSION ACCOMPLISHED — ALL FORENSIC LOGS PURGED.', level: 'ok' },
        ],
        effect: {
          openWindows: ['globe', 'cctv', 'radar'],
          pulseWindows: ['globe', 'cctv', 'radar'],
          overlay: {
            type: 'PASSED',
            title: 'PASSED',
            subtitle: 'HVT EXTRACTED SAFELY // CORRIDOR & GATE-07 SECURED',
            code: 'BW-OP-BAKU // COMPLETE',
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

// Endless Live-Ops Command Generator so typing NEVER dead-ends even after Phase 10!
const ENDLESS_TEMPLATES: Array<(cycleNum: number) => ScenarioCommand> = [
  (n) => ({
    id: `endless-sat-${n}`,
    stepLabel: `LIVE-OPS #${n} // ORBITAL MULTI-SPECTRAL RE-TASK`,
    prompt: 'bluewalker@autonomous-c2:~/live-ops#',
    command: `bw-orbital-sar --pass ${100 + n} --sweep-grid sector-${(n % 9) + 1} --zoom 3.8`,
    stdout: [
      { text: `[*] Re-tasking LEO satellite constellation pass #${100 + n}...`, level: 'dim' },
      { text: '[+] High-resolution synthetic aperture swath captured & synced.', level: 'ok' },
    ],
    effect: {
      openWindows: ['satellite', 'globe'],
      pulseWindows: ['satellite', 'globe'],
      overlay: {
        type: 'SATELLITE_LOCK',
        title: `ORBITAL PASS #${100 + n} LOCKED`,
        subtitle: 'REAL-TIME SAR TELEMETRY STREAMING TO C2 DESKTOP',
        code: `LEO_SAR_${100 + n}`,
        delayMs: 180,
      },
      hudToasts: [{ tag: `ORBIT-#${n}`, message: 'NEW SATELLITE SWATH ACQUIRED', accent: 'cyan' }],
      mutateState: (prev) => ({
        ...prev,
        satellite: {
          ...prev.satellite,
          orbitMode: n % 2 === 0 ? 'THERMAL_IR' : 'SAR_SYNTHETIC',
          zoomLevel: n % 2 === 0 ? 3.8 : 2.4,
          scanning: true,
        },
        globe: { ...prev.globe, packetSurge: true },
      }),
    },
  }),
  (n) => ({
    id: `endless-ew-${n}`,
    stepLabel: `LIVE-OPS #${n} // DRFM SPECTRUM & RADAR SWEEP`,
    prompt: 'bluewalker@autonomous-c2:~/live-ops#',
    command: `bw-drfm-jam --channel ${(n % 12) + 1} --rotate-waveforms --false-echoes ${16 + (n % 12)}`,
    stdout: [
      { text: '[*] Cycling electronic countermeasures & radar deception waveforms...', level: 'info' },
      { text: `[+] Injected ${16 + (n % 12)} phantom radar tracks across theater grid.`, level: 'highlight' },
    ],
    effect: {
      openWindows: ['radar', 'packets'],
      pulseWindows: ['radar', 'packets'],
      screenGlitch: true,
      overlay: {
        type: 'EMP_JAM',
        title: 'EW SPECTRUM OVERDRIVE',
        subtitle: 'DYNAMIC PHANTOM TRACKS INJECTED // RADAR GRID MASKED',
        code: `DRFM_WAVE_${n}`,
        delayMs: 180,
      },
      hudToasts: [{ tag: 'EW-PULSE', message: 'PHANTOM RADAR TRACKS REFRESHED', accent: 'crimson' }],
      mutateState: (prev) => ({
        ...prev,
        radar: {
          ...prev.radar,
          mode: prev.radar.mode === 'DRFM_JAMMING' ? 'MASTER_OVERRIDE' : 'DRFM_JAMMING',
          threatCount: 16 + (n % 12),
        },
        packets: { ...prev.packets, exploitActive: true, injectedBytes: prev.packets.injectedBytes + 16384 },
      }),
    },
  }),
  (n) => ({
    id: `endless-bio-${n}`,
    stepLabel: `LIVE-OPS #${n} // CCTV MATRIX & BIOMETRIC SCAN`,
    prompt: 'bluewalker@autonomous-c2:~/live-ops#',
    command: `bw-cctv-scan --matrix-rotate --auto-enhance-faces --batch ${400 + n}`,
    stdout: [
      { text: `[*] Scanning 4-channel surveillance feeds (Batch #${400 + n})...`, level: 'dim' },
      { text: '[+] Biometric mesh & voice intercept streams synchronized!', level: 'ok' },
    ],
    effect: {
      openWindows: ['cctv', 'biometrics', 'voice'],
      pulseWindows: ['cctv', 'biometrics', 'voice'],
      overlay: {
        type: 'BREACH',
        title: 'MULTI-SENSOR FUSION SYNC',
        subtitle: 'CCTV + 68-PT BIOMETRICS + SIGINT AUDIO CORRELATED',
        code: `FUSION_BATCH_${400 + n}`,
        delayMs: 180,
      },
      hudToasts: [{ tag: 'FUSION-AI', message: 'CCTV & BIOMETRICS CORRELATED', accent: 'emerald' }],
      mutateState: (prev) => ({
        ...prev,
        cctv: { ...prev.cctv, loopInjected: !prev.cctv.loopInjected, alertChannel: n % 4 },
        biometrics: { ...prev.biometrics, passLevel: 3, matchScore: 99.4 },
        voice: { ...prev.voice, interceptActive: true },
      }),
    },
  }),
  (n) => ({
    id: `endless-cloak-${n}`,
    stepLabel: `LIVE-OPS #${n} // GLOBAL RELAY ROTATION & AUDIT SYNC`,
    prompt: 'bluewalker@autonomous-c2:~/live-ops#',
    command: `bw-cloak-rotate --epoch ${900 + n} --verify-ledger-hash --full-stealth`,
    stdout: [
      { text: `[*] Rotating global 4-hop onion relays (Epoch #${900 + n})...`, level: 'info' },
      { text: '[+] Zero hostile tracebacks active. All 10 tactical modules nominal!', level: 'highlight' },
    ],
    effect: {
      openWindows: ['topology', 'ledger', 'telemetry'],
      pulseWindows: ['topology', 'ledger', 'telemetry'],
      overlay: {
        type: 'PASSED',
        title: 'AUTONOMOUS SYNC PASSED',
        subtitle: `EPOCH #${900 + n} VERIFIED // ZERO TRACEBACKS DETECTED`,
        code: `BW_EPOCH_${900 + n}`,
        delayMs: 180,
      },
      hudToasts: [{ tag: 'STEALTH-OK', message: `RELAY EPOCH #${900 + n} ROTATED`, accent: 'amber' }],
      mutateState: (prev) => ({
        ...prev,
        ledger: { ...prev.ledger, tampered: true },
        topology: { ...prev.topology, compromisedCount: 7 },
        telemetry: { ...prev.telemetry, decryptProgress: 100, signalSpike: false },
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
  return factory(stepIndex + 1);
}
