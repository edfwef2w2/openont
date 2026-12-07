# OpenONT

OpenONT is a streamlined OpenWrt-based gateway firmware.

Repository: https://github.com/edfwef2w2/openont

## Features

- PPPoE / DHCP WAN, LAN DHCP, SQM QoS, firewall4
- Console **and** Web UI for the same operations (shared backend)
- Port roles `lanN` / `wanN`; **one LAN may bind multiple eth** (bridge)
- Port mapping and DMZ (split from firewall UI)
- **Allow-access IP groups** for port mapping
- Own web UI (`openont-webui`), served as static files; works offline
- No wireless NIC / Wi-Fi stack in source (no mac80211, hostapd, or in-tree PCIe Wi-Fi drivers)

## Web UI

`package/openont/openont-webui` is the whole web interface.

- **Frontend** (`web/`): SolidJS + Vite + UnoCSS, Lucide icons, uPlot charts.
  It is prebuilt into `files/www/` and committed, so the firmware build does
  not need Node. uhttpd serves it as `/www`; nothing runs as CGI.
- **Backend**: rpcd ucode plugin `files/usr/share/rpcd/ucode/openont.uc`
  (ubus object `openont`). It keeps every method of the old exec plugin with
  the same arguments. Status, overview, history, DPI, SQM and system methods
  run in-process. The others call the same shell libraries as the CLI tools.
  `page_*` methods return a whole page in one call.
- **ACL**: `files/usr/share/rpcd/acl.d/openont-webui.json`.

```sh
cd package/openont/openont-webui/web
npm ci
npm run dev:mock     # local UI against mock data, no device needed
OPENONT_TARGET=http://192.168.1.1 npm run dev   # proxy /ubus to a device
npm run typecheck && npm run build              # rebuild files/www
npm run i18n         # list strings without a Chinese translation
```

Commit `files/www` together with the source change; CI fails if they
differ. Build budget: first load ≤ 60 KB gzip, each route chunk ≤ 30 KB.

## Interfaces (CLI ≡ Web)

Web: **Network → Interfaces**.

Each setting has exactly one owner:

| Tool | Owns |
|---|---|
| `openont-port` | which ports belong to `lanN` / `wanN` (LAN = bridge, WAN = one port), firewall zone |
| `openont-address` | protocol and its parameters: static / dhcp / pppoe |
| `openont-dhcp` | LAN DHCP pools and static leases |

Changing ports never resets an interface's address, protocol or DHCP pool.

```sh
openont-port list
openont-port create lan eth0 eth1        # next free lanN, multi-port bridge
openont-port set lan1 eth0 eth1          # create or rebind
openont-port add lan1 eth2
openont-port del-port lan1 eth1
openont-port set wan1 eth3               # new WAN defaults to dhcp
openont-port del lan1                    # also drops its DHCP pool / static leases

openont-address list
openont-address set lan1 192.168.50.1/24
openont-address set wan1 10.0.0.2/24 10.0.0.1 8.8.8.8
openont-address dhcp wan1
openont-address pppoe wan1 user pass     # empty user/pass keeps the stored value
```

A new `lanN` gets `192.168.N.1/24` (the next free /24 if taken) and a DHCP
pool. A DHCP or static WAN gets an IPv6 companion `wanN_6`; PPPoE brings up
its own dynamic `wanN_6`.

## DHCP (CLI ≡ Web)

Web: **Network → DHCP** (DNS is **Network → DNS**).

```sh
openont-dhcp list
openont-dhcp pool lan1 on 100 150 12h    # start offset, pool size, lease time
openont-dhcp pool lan1 off
openont-dhcp static-add aa:bb:cc:dd:ee:ff 192.168.1.50 nas
openont-dhcp static-del <id>
openont-dhcp leases
```

## Port map / DMZ / IP groups

Web: **Port Mapping** / **DMZ Host** / **IP Groups**

```sh
openont-ipgroup set office office "desk" 192.168.50.0/24 10.0.0.5
openont-nat portmap-add web 192.168.1.10 80 tcp 8080 office 1
openont-nat portmap-list
openont-nat dmz-add dmz1 192.168.1.50 1
```

## Flow offload (three modes)

Web: **Network → Flow Offload**

Modes: `off` | `software` | `hardware` (software+hardware). Detects platform capability (x86 typically software-only).

```sh
openont-offload detect
openont-offload recommend
openont-offload set software    # or off | hardware
openont-offload status
```

First boot applies the recommended mode once.

## DNS

Web: **Network → DNS** (tabs: General, Upstreams, Filtering, Web Acceleration, Query Log).

The service is off until enabled. While it is on, dnsmasq keeps DHCP and stops answering on port 53. LAN clients receive this gateway as their DNS server.

```sh
openont-dns status
openont-dns set 1 53 4096 0 3600 1 1 fastest-ip tcp443 dual nxdomain 500 "0.0.0.0/8 127.0.0.0/8"
openont-dns upstream-list
openont-dns filter-set '' '||ads.example^' ''
openont-dns accel-cfg 1 ttl auto 5 1 1 www.baidu.com
openont-dns log 50 all
```

Filtering uses a small rule syntax (`||domain^`, `|domain^`, `@@` exceptions, hosts lines, `/regex/`) plus optional list URLs. Upstreams can be grouped, raced, and limited by domain. Web acceleration leaves DNS answers unchanged. It records the addresses of listed names, and `openont-desync` (NFQUEUE) sends a decoy ClientHello ahead of the client's real one on new HTTPS connections to them. The decoy is dropped before the server by a low TTL (automatic from the server's hop count, or fixed), a bad TCP checksum, or both. Clients need no certificate, and if the daemon stops, traffic passes unchanged.

## Application traffic classification

Overview pie chart buckets come from **remote IP → class** (`/tmp/openont-stats/ip_class.map`):

1. **DNS** (`openont-classify`): dnsmasq query log + `app-class.conf` keywords  
2. **Payload DPI** (`openont-dpi`): TLS SNI / HTTP Host upgrades the same IP map  
3. **statsd**: conntrack byte deltas attributed by remote IP (+ `game_udp` ports)

Web diagnostics: **Status → Application DPI**.  
Categories match historical names: `http` `video` `game` `download` `file` `im` `common` `other_app` `speedtest` `unknown`.

## PPPoE dial / redial

Web: Dial / Hang up / Redial buttons on the WAN panel in **Network → Interfaces**

```sh
openont-address pppoe wan1 user pass   # configure first
openont-pppoe status
openont-pppoe dial wan1
openont-pppoe hangup wan1
openont-pppoe redial wan1
```

## Build

```sh
./scripts/feeds update -a
./scripts/feeds install -a
./scripts/openont/apply-config.sh x86_64    # or armsr_armv8
make -j$(nproc)
```

## Internationalization

UI strings are English source strings passed to `t()`. Chinese translations
live in `web/src/i18n/zh-CN*.json`: `zh-CN.json` is the base catalogue,
the other files hold strings added per area. A key with
no translation shows the English text. CI fails if a string has no Chinese
translation (`npm run i18n` lists them).

RPC returns structured fields (`enabled`, `link`, `uptime_sec`); the UI
translates labels. Switch language from the button in the page header.

## CI

Only two workflows under `.github/workflows/`:

| Workflow | File | When |
|----------|------|------|
| **Build Smoke** | `build-smoke.yml` | push / PR — paths, shell syntax, rpcd ACL, web UI typecheck / build / size / i18n |
| **Build Images** | `build.yml` | after Smoke succeeds on `main`/`master` (**all** targets); or manual / tag `v*` |

Auto chain: **Build Smoke (success on main/master) → Build Images (`all`)**.  
Chained Images runs use the same title as Smoke (usually the commit message).  
Manual targets: `x86_64`, `armsr_armv8`, or `all`.
## License

Same as OpenWrt (primarily GPL-2.0). See `COPYING`.
