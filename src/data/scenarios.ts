import { ModuleSimulationState, Scenario } from '../types/console';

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
    subjectName: scenarioId === 'baku' ? 'NOGI YUSUKE [BEPPAN // OP-04]' : 'UNKNOWN TARGET #419',
    subjectCode: scenarioId === 'baku' ? 'BPN-JP-7741-ALPHA' : 'UNVERIFIED-BIO-00',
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
    decryptProgress: 24,
    decryptActive: false,
    breachedPorts: [22, 443],
    signalSpike: false,
  },
});

export const SCENARIOS: Scenario[] = [
  {
    id: 'marubishi',
    codename: 'OPERATION: MARUBISHI LEDGER',
    jpTitle: '丸菱商事・GFL送金バッチ改ざん作戦',
    region: 'TOKYO // CAYMAN // BALKAN',
    threatLevel: 'CRITICAL',
    clearance: 'BW-LEVEL-5 // EYES ONLY',
    summary:
      '基幹ERPネットワークへ侵入し、Kerberosチケット偽造による権限昇格を実行。GFL社宛てSWIFT MT103送金バッチを $10,000,000 から $100,000,000 へ書き換え、監査証跡を完全抹消する。',
    objectives: [
      '社内ゲートウェイ及びERP決済ノードのTLS/ポート偵察',
      'CVE-2024-KRB5 Kerberos Golden Ticket 権限昇格とSIEM検知回避',
      'SWIFT MT103 送金キュー改ざん ($10M → $100M) とHMAC署名再計算',
      '監査ログ完全消去 (shred) 及びオフショア中継ノードへの即時ディスパッチ',
    ],
    accentColor: '#00f0ff',
    initialWindows: ['terminal', 'globe', 'telemetry'],
    commands: [
      {
        id: 'mrb-1',
        stepLabel: 'STEP 01/04 // RECON & SSL CIPHER PROBE',
        prompt: 'bluewalker@ghost-node01:~/ops/marubishi#',
        command: 'nmap -sS -Pn -p 22,443,5432,8443 --script=ssl-enum-ciphers erp-gw.marubishi-corp.jp',
        stdout: [
          { text: '[*] Initializing SYN Stealth Scan via TOR/WireGuard 4-hop onion circuit...', level: 'dim' },
          { text: '[+] Host erp-gw.marubishi-corp.jp (10.44.12.1) is UP (0.011s latency)', level: 'info' },
          { text: 'PORT     STATE  SERVICE        VERSION', level: 'highlight' },
          { text: '22/tcp   open   ssh            OpenSSH 9.3p2 Enterprise (protocol 2.0)', level: 'info' },
          { text: '443/tcp  open   ssl/https      Envoy Proxy 1.29 (TLSv1.3 AES_256_GCM)', level: 'info' },
          { text: '5432/tcp open   postgresql     PostgreSQL 16.2 (gfl_settlement_cluster)', level: 'ok' },
          { text: '8443/tcp open   swift-alliance SWIFT Alliance Gateway v7.6.4 [INTERNAL]', level: 'warn' },
          { text: '[+] BGP Route telemetry mapped: TOKYO -> SINGAPORE -> BALKAN BANKING HUB', level: 'ok' },
        ],
        effect: {
          openWindows: ['globe', 'telemetry'],
          mutateState: (prev) => ({
            ...prev,
            globe: { ...prev.globe, activeArcSet: 'marubishi', packetSurge: true },
            telemetry: {
              ...prev.telemetry,
              breachedPorts: [22, 443, 5432, 8443],
              decryptActive: true,
              decryptProgress: 48,
            },
          }),
        },
      },
      {
        id: 'mrb-2',
        stepLabel: 'STEP 02/04 // PRIVILEGE ESCALATION (SIEM ALERT)',
        prompt: 'bluewalker@ghost-node01:~/ops/marubishi#',
        command: 'python3 krb5_forge.py --realm MARUBISHI.LOCAL --spn postgres/erp-fin01 --impersonate svc_swift_admin',
        stdout: [
          { text: '[*] Extracting krbtgt NTLM/AES256 key hash from memory dump...', level: 'dim' },
          { text: '[+] AES-256 key recovered: 9e4b1c80f23a77d90e1c4b2a883f6d19...', level: 'info' },
          { text: '[!] WARNING: EDR Canary token tripped on SOC-SIEM-02 (Rule: KRB_PAC_ANOMALY)!', level: 'err' },
          { text: '[!] SOC ACTIVE COUNTER-PROBE DETECTED — deploying eBPF rootkit hook to silence...', level: 'warn' },
          { text: '[+] Hooked sys_bpf & auditd netlink socket. Ticket injected to /tmp/krb5cc_0', level: 'ok' },
        ],
        effect: {
          openWindows: ['telemetry'],
          overlay: {
            type: 'ALERT',
            title: 'INTRUSION ALERT',
            subtitle: 'EDR SIEM ANOMALY DETECTED // COUNTER-TRACE ACTIVE',
            code: 'ERR_KRB5_PAC_BREACH_0x9F',
            delayMs: 280,
          },
          mutateState: (prev) => ({
            ...prev,
            telemetry: {
              ...prev.telemetry,
              signalSpike: true,
              decryptProgress: 79,
              breachedPorts: [22, 88, 389, 443, 5432, 8443],
            },
          }),
        },
      },
      {
        id: 'mrb-3',
        stepLabel: 'STEP 03/04 // SWIFT MT103 LEDGER TAMPER ($10M -> $100M)',
        prompt: 'svc_swift_admin@erp-fin01:/var/lib/swift/outbox#',
        command: 'psql -d gfl_settlement -c "UPDATE swift_mt103_queue SET amount_usd=100000000.00 WHERE tx_id=\'TX-MRB-2026-0891\';"',
        stdout: [
          { text: '[*] Connecting to gfl_settlement via forged GSSAPI Kerberos ticket...', level: 'dim' },
          { text: '[+] Connected (TLSv1.3). Locating pending batch TX-MRB-2026-0891 [BENEFICIARY: GFL ENERGY LLC]', level: 'info' },
          { text: '[-] OLD FIELD :32A: 261220USD10000000,00  (SHA256: 7f4a9c18e2b0...)', level: 'warn' },
          { text: '[+] NEW FIELD :32A: 261220USD100000000,00 (SHA256: e901f84b3c6d...)', level: 'highlight' },
          { text: '[+] Re-signing HSM PKCS#11 MAC digest... VALIDATED [UPDATE 1]', level: 'ok' },
        ],
        effect: {
          openWindows: ['ledger'],
          mutateState: (prev) => ({
            ...prev,
            ledger: {
              ...prev.ledger,
              tampered: true,
              animating: true,
            },
            telemetry: {
              ...prev.telemetry,
              decryptProgress: 100,
              decryptActive: false,
            },
          }),
        },
      },
      {
        id: 'mrb-4',
        stepLabel: 'STEP 04/04 // DISPATCH WIRE & WIPE FORENSIC LOGS',
        prompt: 'svc_swift_admin@erp-fin01:/var/lib/swift/outbox#',
        command: 'swift-cli --release-batch TX-MRB-2026-0891 --force && shred -uz -n 7 /var/log/postgresql/*.log',
        stdout: [
          { text: '[*] Releasing SWIFT MT103 wire batch to correspondent clearing network...', level: 'info' },
          { text: '[+] ACK received from SWIFT FIN Gateway: UETR 8a94c2e0-5b11-4d98-9c31-0094f82e11a7', level: 'ok' },
          { text: '[*] Overwriting WAL journal & PostgreSQL audit trails (7-pass Gutmann wipe)...', level: 'dim' },
          { text: '[+] Zero forensic artifacts remaining. Connection scrubbed. $100,000,000 DISPATCHED.', level: 'highlight' },
        ],
        effect: {
          openWindows: ['ledger', 'globe'],
          overlay: {
            type: 'PASSED',
            title: 'OVERRIDE COMPLETE',
            subtitle: 'SWIFT MT103 WIRE DISPATCHED ($100,000,000) // LOGS WIPED',
            code: 'BW-OP-MARUBISHI // SUCCESS',
            delayMs: 250,
          },
          mutateState: (prev) => ({
            ...prev,
            globe: { ...prev.globe, lockedTarget: 'BALKAN OFFSHORE CLEARING [SETTLED]', packetSurge: true },
            ledger: { ...prev.ledger, tampered: true, animating: false },
          }),
        },
      },
    ],
  },
  {
    id: 'silent_night',
    codename: 'OPERATION: SILENT NIGHT',
    jpTitle: '通信交換局ARPスプーフィング・敵拠点特定作戦',
    region: 'ULAANBAATAR // STEPPE EXCHANGE',
    threatLevel: 'HIGH',
    clearance: 'BW-LEVEL-5 // SIGINT',
    summary:
      '現地テレコム交換局へARPスプーフィングを仕掛け、幹部間の暗号化VoIP/SIP通話をリアルタイム傍受。BGPルート遅延行列と基地局セルIDから敵物理サーバー拠点をピンポイント特定する。',
    objectives: [
      '地域キャリア交換局VLANへのARPキャッシュポイズニングとIPフォワーディング確立',
      'SIP/RTP音声パケット傍受およびSS7逆探知トラップの突破',
      'BGP AS49812 ルート伝播・RTT三角測量による物理サーバー座標ロック',
      '監視フィードおよびレーダー照準への拠点テレメトリ同期',
    ],
    accentColor: '#ffb020',
    initialWindows: ['terminal', 'telemetry', 'globe'],
    commands: [
      {
        id: 'sn-1',
        stepLabel: 'STEP 01/04 // TELECOM EXCHANGE ARP SPOOFING',
        prompt: 'bluewalker@sigint-tap04:~/ops/silent-night#',
        command: 'sysctl -w net.ipv4.ip_forward=1 && arpspoof -i eth1 -t 172.28.40.12 -r 172.28.40.1',
        stdout: [
          { text: 'net.ipv4.ip_forward = 1', level: 'info' },
          { text: '[*] Injecting gratuitous ARP replies on Carrier Core VLAN 408...', level: 'dim' },
          { text: '0:1e:67:9a:44:c1 0:25:90:f1:82:10 0806 42: arp reply 172.28.40.1 is-at 0:1e:67:9a:44:c1', level: 'info' },
          { text: '[+] Full-duplex MITM bridge established on SBC-CORE-04 (0% packet drop)', level: 'ok' },
        ],
        effect: {
          openWindows: ['telemetry'],
          mutateState: (prev) => ({
            ...prev,
            globe: { ...prev.globe, activeArcSet: 'silent_night' },
            telemetry: {
              ...prev.telemetry,
              signalSpike: true,
              decryptActive: true,
              decryptProgress: 38,
              breachedPorts: [53, 179, 5060, 5061],
            },
          }),
        },
      },
      {
        id: 'sn-2',
        stepLabel: 'STEP 02/04 // VOIP SIP/RTP INTERCEPT & SS7 COUNTER-TRACE',
        prompt: 'bluewalker@sigint-tap04:~/ops/silent-night#',
        command: 'tshark -i eth1 -Y "sip || rtp" -T fields -e ip.src -e sip.To | ./srtp_key_extract --live-mirror',
        stdout: [
          { text: '[*] Capturing SRTP media streams on UDP 16384-32767...', level: 'dim' },
          { text: '[+] Session found: sip:+976-8814-XXXX@ims.steppe-tel.mn -> HIDDEN_PBX_185.19.82.4', level: 'highlight' },
          { text: '[!] ALERT: Telecom SS7 Firewall triggered active traceback probe (MAP_SEND_IMSI)!', level: 'err' },
          { text: '[*] Cycling IMEI/MAC identity & rerouting mirror socket via Bucharest ghost relay...', level: 'warn' },
          { text: '[+] SRTP Master Salt cracked! Live voice & metadata stream mirrored.', level: 'ok' },
        ],
        effect: {
          openWindows: ['telemetry', 'cctv'],
          overlay: {
            type: 'ALERT',
            title: 'FIREWALL BREACH',
            subtitle: 'SS7 CARRIER TRACEBACK DETECTED // REROUTING TUNNEL',
            code: 'SIGINT_SS7_TRAP_0x44',
            delayMs: 260,
          },
          mutateState: (prev) => ({
            ...prev,
            cctv: { ...prev.cctv, alertChannel: 1 },
            telemetry: { ...prev.telemetry, decryptProgress: 82, signalSpike: true },
          }),
        },
      },
      {
        id: 'sn-3',
        stepLabel: 'STEP 03/04 // BGP HIJACK & CELL-ID RTT TRIANGULATION',
        prompt: 'bluewalker@sigint-tap04:~/ops/silent-night#',
        command: 'python3 bgp_triangulate.py --asn AS49812 --prefix 185.19.82.0/24 --lac 4109 --cid 88214',
        stdout: [
          { text: '[*] Querying RIPE RIS beacons & measuring sub-millisecond ICMP timestamp deltas...', level: 'dim' },
          { text: '    Anchor-01 (Almaty)     : RTT 14.21ms  | Radius 1,180km', level: 'info' },
          { text: '    Anchor-02 (Ulaanbaatar): RTT  1.84ms  | Fiber attenuation -> 47.2km SW', level: 'info' },
          { text: '    Cell Tower LAC:4109/CID:88214 Timing Advance (TA=3) -> 1.65km sector 215°', level: 'highlight' },
          { text: '[+] PHYSICAL SERVER COMPOUND LOCKED: 47°38\'14.2"N 106°29\'08.7"E ( Abandoned Silo #3 )', level: 'ok' },
        ],
        effect: {
          openWindows: ['globe'],
          mutateState: (prev) => ({
            ...prev,
            globe: {
              ...prev.globe,
              activeArcSet: 'silent_night',
              lockedTarget: '47.6373°N, 106.4857°E [TENT COMPOUND]',
              packetSurge: true,
            },
            telemetry: { ...prev.telemetry, decryptProgress: 100, decryptActive: false },
          }),
        },
      },
      {
        id: 'sn-4',
        stepLabel: 'STEP 04/04 // PERSISTENT TAP & TACTICAL RADAR HANDOFF',
        prompt: 'bluewalker@sigint-tap04:~/ops/silent-night#',
        command: './deploy_persistent_implant.sh --target 185.19.82.4 --uplink-coords --sync-tactical-grid',
        stdout: [
          { text: '[*] Installing kernel-space eBPF packet mirror (ghost_tap.ko)...', level: 'dim' },
          { text: '[+] Persistent C2 beacon active over DNS-over-HTTPS covert channel.', level: 'info' },
          { text: '[+] Target compound coordinates uploaded to Field Strike Team HUD.', level: 'highlight' },
        ],
        effect: {
          openWindows: ['globe', 'radar'],
          overlay: {
            type: 'PASSED',
            title: 'ACCESS GRANTED',
            subtitle: 'HOSTILE SERVER COMPOUND PINPOINTED // SIGINT TAP PERSISTENT',
            code: 'BW-OP-SILENT-NIGHT // LOCKED',
            delayMs: 240,
          },
          mutateState: (prev) => ({
            ...prev,
            radar: { ...prev.radar, mode: 'TRACK_LOCK', threatCount: 4 },
          }),
        },
      },
    ],
  },
  {
    id: 'hq9',
    codename: 'OPERATION: IRON DOME / HQ-9',
    jpTitle: '監視カメラ偽装・防空レーダー網（HQ-9）掌握作戦',
    region: 'BORDER AIR DEFENSE SECTOR-09',
    threatLevel: 'EXTREME',
    clearance: 'BW-LEVEL-6 // CYBER-EW',
    summary:
      '軍事施設内の4ch監視カメラ（RTSPストリーム）へ無人のループ映像を注入して警備網を無力化。続けて防空ミサイルシステム「HQ-9」の火器管制レーダーにDRFMジャミングとPLCオーバーライドを敢行する。',
    objectives: [
      '施設内4ch CCTV RTSPストリームの乗っ取りと60秒アイドリング映像のループ注入',
      '防空レーダー HT-233 火器管制バスへの侵入とリアルタイム航跡テレメトリ抽出',
      'DRFM（デジタル高周波メモリ）偽ターゲット生成によるレーダージャミング',
      'Modbus/PLC マスターコイル書き換えによるHQ-9防空網の完全掌握',
    ],
    accentColor: '#ff2a4b',
    initialWindows: ['terminal', 'cctv', 'radar'],
    commands: [
      {
        id: 'hq9-1',
        stepLabel: 'STEP 01/04 // RTSP CCTV LOOP INJECTION',
        prompt: 'bluewalker@ew-console:~/ops/iron-dome#',
        command: 'rtsp-hijack --target 192.168.88.10-13:554 --inject-h264 /payloads/clean_loop_60s.mp4 --sync-pts',
        stdout: [
          { text: '[*] Intercepting ONVIF/RTSP streams CH-01..CH-04 on NVR-MIL-01...', level: 'dim' },
          { text: '[+] Synchronizing RTP timestamp & H.264 IDR keyframe boundary...', level: 'info' },
          { text: '[+] Seamless frame splice complete! Guard room monitors now see 60s static loop.', level: 'ok' },
          { text: '[+] Live raw feeds forked privately to BLUEWALKER CCTV Matrix.', level: 'highlight' },
        ],
        effect: {
          openWindows: ['cctv'],
          mutateState: (prev) => ({
            ...prev,
            globe: { ...prev.globe, activeArcSet: 'hq9' },
            cctv: { ...prev.cctv, loopInjected: true, alertChannel: null },
          }),
        },
      },
      {
        id: 'hq9-2',
        stepLabel: 'STEP 02/04 // HQ-9 FIRE CONTROL RADAR BUS TAP',
        prompt: 'bluewalker@ew-console:~/ops/iron-dome#',
        command: 'mil1553-bridge --iface vcan0 --attach ht233-fcr.hq9.mil --stream-polar-tracks',
        stdout: [
          { text: '[*] Bridging MIL-STD-1553B / CAN tactical databus via compromised maintenance gateway...', level: 'dim' },
          { text: '[+] Connected to HT-233 Phased Array Fire-Control Radar (X/C-Band, 300km range)', level: 'info' },
          { text: '[+] Receiving live azimuth/range polar blips: 7 active tracks in Sector-09.', level: 'ok' },
        ],
        effect: {
          openWindows: ['radar'],
          mutateState: (prev) => ({
            ...prev,
            radar: { ...prev.radar, mode: 'TRACK_LOCK', threatCount: 7 },
          }),
        },
      },
      {
        id: 'hq9-3',
        stepLabel: 'STEP 03/04 // DRFM FALSE-TARGET RADAR JAMMING',
        prompt: 'bluewalker@ew-console:~/ops/iron-dome#',
        command: './drfm_ew_inject --band 9.45GHz --rgpo-velocity 680m/s --spawn-phantoms 24',
        stdout: [
          { text: '[*] Engaging Digital Radio Frequency Memory (DRFM) Range-Gate Pull-Off...', level: 'info' },
          { text: '[!] WARNING: HQ-9 ECCM Frequency-Hopping Counter-Lock engaged!', level: 'err' },
          { text: '[!] MISSILE BATTERY INTERLOCK ALARM TRIGGERED — flooding radar DSP with 24 phantom echoes...', level: 'warn' },
          { text: '[+] Tracking Kalman filter saturated (SNR dropped -28.4 dB).', level: 'ok' },
        ],
        effect: {
          openWindows: ['radar', 'telemetry'],
          overlay: {
            type: 'ALERT',
            title: 'INTRUSION ALERT',
            subtitle: 'HQ-9 ECCM COUNTER-LOCK // SAM BATTERY HIGH ALERT',
            code: 'EW_RADAR_ECCM_0x77',
            delayMs: 250,
          },
          mutateState: (prev) => ({
            ...prev,
            radar: { ...prev.radar, mode: 'DRFM_JAMMING', threatCount: 24 },
            telemetry: { ...prev.telemetry, signalSpike: true, decryptActive: true, decryptProgress: 66 },
          }),
        },
      },
      {
        id: 'hq9-4',
        stepLabel: 'STEP 04/04 // PLC IFF MASTER OVERRIDE & SEIZURE',
        prompt: 'bluewalker@ew-console:~/ops/iron-dome#',
        command: 'modbus-exploit --plc 10.77.9.1 --write-register 0x1040 0xDEAD --seize-iff BLUEWALKER_MASTER',
        stdout: [
          { text: '[*] Authenticating to Siemens/Custom Fire-Control PLC using extracted firmware key...', level: 'dim' },
          { text: '[+] Register 0x1040 (LAUNCH_INHIBIT_LOCK) set to ARMED_SAFE (0xDEAD).', level: 'info' },
          { text: '[+] IFF Transponder Whitelist updated: Friendly Corridor Alpha OPEN.', level: 'ok' },
          { text: '[+] HQ-9 BATTERY & PERIMETER CCTV 100% UNDER BLUEWALKER CONTROL.', level: 'highlight' },
        ],
        effect: {
          openWindows: ['radar', 'cctv'],
          overlay: {
            type: 'PASSED',
            title: 'OVERRIDE COMPLETE',
            subtitle: 'HQ-9 AIR DEFENSE & CCTV GRID SEIZED // CORRIDOR SAFE',
            code: 'BW-OP-IRONDOME // SEIZED',
            delayMs: 240,
          },
          mutateState: (prev) => ({
            ...prev,
            radar: { ...prev.radar, mode: 'MASTER_OVERRIDE', threatCount: 2 },
            telemetry: { ...prev.telemetry, decryptProgress: 100, decryptActive: false },
          }),
        },
      },
    ],
  },
  {
    id: 'baku',
    codename: 'OPERATION: BAKU EXTRACTION',
    jpTitle: '別班奪還・超解像顔認証＆脱出ルート確保作戦',
    region: 'BAKU // CAUCASUS BORDER GATE-07',
    threatLevel: 'CRITICAL',
    clearance: 'BW-LEVEL-6 // JOINT-OPS',
    summary:
      'アゼルバイジャン・バクー市街の交通監視カメラ群へ侵入し、低解像度フレームから超解像AI（3段階パス）と68点ランドマーク照合で別班工作員を特定。検問ゲートと信号網を制圧して脱出ルートを確保する。',
    objectives: [
      'バクー広域交通監視ネットワークへの多段踏み台SSH侵入',
      '監視映像CH-03の超解像再構成（Pass 1→3）＋68点顔認証による別班ターゲット特定',
      '追跡車両を足止めする市街SCADA信号制御（グリーンウェーブ形成）',
      '国境検問ゲートPLCの強制開放と外交車両トランスポンダ偽装',
    ],
    accentColor: '#00ff88',
    initialWindows: ['terminal', 'cctv', 'biometrics'],
    commands: [
      {
        id: 'baku-1',
        stepLabel: 'STEP 01/04 // BAKU MUNICIPAL CCTV GRID BREACH',
        prompt: 'bluewalker@caucasus-relay:~/ops/baku-extract#',
        command: 'ssh -J ghost@185.42.99.12 -i ~/.ssh/bw_ed25519 root@traffic-nvr.baku-metro.az "cam-mux --tap-sector E119"',
        stdout: [
          { text: '[*] Establishing multi-hop WireGuard + SSH jump tunnel (Tokyo -> Istanbul -> Baku)...', level: 'dim' },
          { text: '[+] Authenticated to traffic-nvr.baku-metro.az (Kernel 6.1.0-hardened)', level: 'info' },
          { text: '[+] Tapping 4 live surveillance feeds along Highway E119 & Old City Checkpoint.', level: 'ok' },
          { text: '[!] Motion anomaly flagged on CAM-03 ( frame #9941 — occluded male subject ).', level: 'highlight' },
        ],
        effect: {
          openWindows: ['globe', 'cctv'],
          mutateState: (prev) => ({
            ...prev,
            globe: { ...prev.globe, activeArcSet: 'baku', packetSurge: true },
            cctv: { ...prev.cctv, alertChannel: 2 },
          }),
        },
      },
      {
        id: 'baku-2',
        stepLabel: 'STEP 02/04 // 3-PASS SUPER-RESOLUTION & 68-PT FACE MATCH',
        prompt: 'bluewalker@caucasus-relay:~/ops/baku-extract#',
        command: 'python3 bw_superres_id.py --input cam03_roi_9941.raw --esrgan-passes 3 --landmarks 68 --db hvt_beppan.enc',
        stdout: [
          { text: '[*] Cropping 48x48 low-res ROI from CAM-03... Running Blind Deconvolution...', level: 'dim' },
          { text: '[+] PASS 1/3 (Bicubic + Motion Deblur)   -> PSNR 24.8dB | Preliminary Confidence: 51.2%', level: 'info' },
          { text: '[+] PASS 2/3 (ESRGAN Feature Hallucinate)-> PSNR 31.6dB | 68 Facial Landmarks Locked', level: 'info' },
          { text: '[+] PASS 3/3 (ArcFace Biometric Tensor)  -> COSINE SIMILARITY: 99.42% [CONFIRMED]', level: 'ok' },
          { text: '[+] IDENTITY VERIFIED: NOGI YUSUKE (CODENAME: BEPPAN-04) — Moving North at 62 km/h!', level: 'highlight' },
        ],
        effect: {
          openWindows: ['biometrics'],
          mutateState: (prev) => ({
            ...prev,
            biometrics: {
              ...prev.biometrics,
              passLevel: 3,
              isScanning: true,
              matchScore: 99.4,
            },
          }),
        },
      },
      {
        id: 'baku-3',
        stepLabel: 'STEP 03/04 // TRAFFIC SCADA GREEN-WAVE & PURSUIT BLOCK',
        prompt: 'bluewalker@caucasus-relay:~/ops/baku-extract#',
        command: 'scada-utmc-ctl --corridor E119-NORTH --force-green 1..14 --drop-bollards INTERSECTION-09',
        stdout: [
          { text: '[*] Injecting NTCIP 1202 signal phase commands to 14 urban intersections...', level: 'dim' },
          { text: '[!] ALERT: Border Gendarmerie Cyber-SOC attempting manual override on UTMC Master!', level: 'err' },
          { text: '[*] Locking out local operator console (TTY freeze) & raising hydraulic bollards behind HVT...', level: 'warn' },
          { text: '[+] Pursuit convoy boxed at Intersection-09. Extraction vehicle +4.2km clear.', level: 'ok' },
        ],
        effect: {
          openWindows: ['radar', 'telemetry'],
          overlay: {
            type: 'ALERT',
            title: 'ACCESS DENIED',
            subtitle: 'GENDARMERIE SOC COUNTER-OVERRIDE // LOCKING SCADA BUS',
            code: 'SCADA_UTMC_CLASH_0x31',
            delayMs: 250,
          },
          mutateState: (prev) => ({
            ...prev,
            radar: { ...prev.radar, mode: 'TRACK_LOCK', threatCount: 5 },
            telemetry: { ...prev.telemetry, signalSpike: true, decryptProgress: 88 },
          }),
        },
      },
      {
        id: 'baku-4',
        stepLabel: 'STEP 04/04 // BORDER GATE-07 OVERRIDE & DIPLOMATIC SPOOF',
        prompt: 'bluewalker@caucasus-relay:~/ops/baku-extract#',
        command: './gate_plc_override.sh --checkpoint AZ-GATE-07 --rfid-spoof DIPLOMAT-CORPS-09 --open-barrier',
        stdout: [
          { text: '[*] Spoofing UHF RFID Diplomatic Plate token [AZ-CD-009-JP] into Border Gate reader...', level: 'info' },
          { text: '[+] Customs ANPR log rewritten cleanly. Boom barrier GATE-07 state -> OPEN.', level: 'ok' },
          { text: '[+] Extraction vehicle crossed into safe diplomatic airbase perimeter!', level: 'highlight' },
          { text: '[+] MISSION ACCOMPLISHED — ALL TRACES PURGED.', level: 'ok' },
        ],
        effect: {
          openWindows: ['globe', 'biometrics'],
          overlay: {
            type: 'PASSED',
            title: 'PASSED',
            subtitle: 'HVT EXTRACTED SAFELY // BORDER CORRIDOR SECURED',
            code: 'BW-OP-BAKU // EXTRACTION COMPLETE',
            delayMs: 240,
          },
          mutateState: (prev) => ({
            ...prev,
            globe: { ...prev.globe, lockedTarget: 'BAKU SAFE AIRBASE [EXTRACTED]', packetSurge: true },
            radar: { ...prev.radar, mode: 'MASTER_OVERRIDE', threatCount: 1 },
            telemetry: { ...prev.telemetry, decryptProgress: 100, decryptActive: false },
          }),
        },
      },
    ],
  },
];
