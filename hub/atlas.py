"""Hardware Atlas (/atlas/): interactive 3D explorers of the machines security protects.

/atlas/server/ takes a 2U rack server apart part by part; /atlas/rack/ shows a full network rack with
live traffic and six attack scenarios you can contain by switching defenses on. Every part says what
it does, how attackers abuse it, how defenders protect it, and where to practise on CyberHub.
Geometry and motion live in web/atlasmodels.ts, web/hw3d.ts and web/atlas.ts; ids match by test.
"""
from __future__ import annotations

from html import escape as E

# group, id, name, tag (shown on the 3D callout), what it is, how it is attacked, how it is defended, (lab name, path)
SERVER_PARTS = [
    ('Enclosure', 'cover', 'Top cover', 'Physical access', 'A sliding steel lid. Underneath, a chassis-intrusion switch records every time it is opened.',
     'Anyone with a few minutes alone with the server can open it and reach every part inside.',
     'Locked racks and cages, intrusion alerts sent to the management log and the SIEM, tamper-evident seals.', ('Lockdown Lab', '/labs/physical/')),
    ('Enclosure', 'chassis', 'Chassis and rails', 'Supply chain', 'The steel frame, rails and rack ears. The serial number and asset tag tie it to an inventory.',
     'Hardware can be swapped or tampered with in shipping or repair. Documented cases are rare and mostly nation-state, but they exist.',
     'Buy from authorised channels, check serials against the vendor\'s records on arrival, and keep an accurate asset inventory.', ('What you will defend: hardware', '/defend/hardware/')),
    ('Enclosure', 'bezel', 'Front bezel and controls', 'Physical access', 'Power and ID buttons, status lights and a front USB port. Many bezels lock over the drive bays.',
     'A front USB port and a power button are all an intruder needs to boot their own operating system.',
     'A locking bezel, a firmware password, a fixed boot order and USB ports disabled in firmware.', ('Lockdown Lab', '/labs/physical/')),
    ('Storage', 'drives', 'Hot-swap drives (12 SSDs)', 'Data at rest', 'Twelve 2.5-inch SSDs in sleds that slide out without tools, even while the server runs.',
     'A drive pulled from the bay, or thrown away at end of life, still holds its data. Deleting files does not erase it.',
     'Self-encrypting drives or full-disk encryption, and sanitisation before disposal following NIST SP 800-88 (cryptographic erase or physical destruction).', ('Lockdown Lab', '/labs/physical/')),
    ('Storage', 'backplane', 'Drive backplane', 'Firmware', 'A circuit board that gives every bay power, a data link to the storage controller and a status light.',
     'Not a target by itself, but the storage controller behind it runs its own firmware, and firmware needs patching like any other software.',
     'Track controller and drive firmware versions in patch management, and install vendor updates.', ('Vulnerabilities', '/vulnerabilities/')),
    ('Thermal', 'fans', 'Fan wall (6 hot-swap fans)', 'Availability', 'Six fans pull cold air in at the front and push hot air out of the back.',
     'Availability is a security goal too. A failed fan or blocked airflow makes the server slow itself down or shut off.',
     'Watch temperature and fan alerts from the management controller, and fill empty rack spaces with blanking panels so hot air cannot loop back.', ('Network rack explorer', '/atlas/rack/')),
    ('Thermal', 'coolers', 'Heatsinks', 'Availability', 'Metal bases and thin fins carry heat from each processor into the airflow.',
     'Not attacked directly. Overheating is an outage risk, which the management controller reports.',
     'Keep airflow clear and alert on temperatures before they reach the shutdown limit.', ('Network rack explorer', '/atlas/rack/')),
    ('Compute', 'board', 'Motherboard', 'Platform', 'Connects everything: processors, memory, the chipset, expansion slots and the security chips on this page.',
     'Attacks rarely target the board itself. They go after the firmware stored on it, which runs before any security software starts.',
     'Treat firmware as part of patching, and buy platforms that verify their own firmware at power-on (a hardware root of trust).', ('What you will defend: hardware', '/defend/hardware/')),
    ('Compute', 'cpu', 'Processors (2 sockets)', 'Side channels', 'Two CPUs run the operating system and every application.',
     'Side-channel flaws such as Spectre and Meltdown (disclosed in 2018) let code read memory it should not by measuring tiny timing differences.',
     'Install microcode and operating-system updates, and keep untrusted workloads on separate hosts.', ('Vulnerabilities', '/vulnerabilities/')),
    ('Compute', 'ram', 'Memory (16 DIMMs)', 'Data in use', 'Sixteen memory modules hold everything the server is working on, including passwords and encryption keys.',
     'RAM keeps data for seconds after power is cut, longer when chilled: the 2008 cold-boot attack recovered disk-encryption keys that way. Rowhammer (2014) flips bits by hammering neighbouring rows.',
     'ECC memory, memory encryption built into the platform (AMD SME and SEV, Intel TME), and keeping attackers away from running hardware.', ('Lockdown Lab', '/labs/physical/')),
    ('Compute', 'nic', 'Network card (PCIe)', 'DMA', 'Two high-speed ports connect the server to the switch.',
     'Devices on PCIe or Thunderbolt can read memory directly (DMA). The 2019 Thunderclap research showed malicious peripherals doing exactly that.',
     'Turn on the IOMMU (Intel VT-d, AMD-Vi) and kernel DMA protection, and patch network-card firmware.', ('Networking Lab', '/linux/network/')),
    ('Trust and firmware', 'firmware', 'UEFI firmware chip', 'Bootkits', 'A small flash chip holding the first code that runs at power-on. It checks and starts the bootloader.',
     'A firmware rootkit survives disk wipes and operating-system reinstalls. ESET found LoJax, the first UEFI rootkit seen in the wild, in 2018.',
     'Secure Boot, signed firmware updates, firmware write protection, and checking firmware versions as part of patching.', ('Vulnerabilities', '/vulnerabilities/')),
    ('Trust and firmware', 'tpm', 'TPM (Trusted Platform Module)', 'Keys', 'A security chip that stores keys and records a measurement of every boot step.',
     'On some systems the disk key travels over an exposed bus. Researchers have read BitLocker keys off that bus with a cheap logic analyser.',
     'Use a TPM plus a PIN for disk encryption, prefer a TPM inside the processor, and use attestation to check boot measurements.', ('Lockdown Lab', '/labs/physical/')),
    ('Trust and firmware', 'cmos', 'CMOS battery', 'Physical access', 'A coin cell that keeps the clock and some firmware settings when the server is unplugged.',
     'On older and consumer boards, pulling the battery or moving a jumper resets the BIOS password.',
     'Platforms that store the firmware password in non-volatile memory, locked cases and intrusion alerts.', ('Lockdown Lab', '/labs/physical/')),
    ('Trust and firmware', 'bmc', 'BMC (management controller)', 'Remote control', 'A tiny separate computer with its own network port. Admins use it to power the server on and off, read sensors and open a remote console, even when the operating system is down. Vendors call it iDRAC, iLO or XClarity; the standard is IPMI or Redfish.',
     'A reachable BMC means full control of the server. In 2021 researchers reported iLOBleed, malware hidden in HPE iLO firmware that was used to wipe servers.',
     'Put BMCs on a separate management network, change default passwords, patch BMC firmware and never expose one to the internet.', ('Network rack explorer', '/atlas/rack/')),
    ('Power and I/O', 'psu', 'Power supplies (2, redundant)', 'Availability', 'Either supply can run the server alone, so one can fail or be swapped while it runs.',
     'Losing power is an outage. Power controls are also reachable through the management controller.',
     'Feed each supply from a different circuit (A and B feeds), add a UPS, and monitor power events.', ('Network rack explorer', '/atlas/rack/')),
    ('Power and I/O', 'ports', 'Rear ports', 'USB attacks', 'USB, VGA, serial and onboard network ports for local setup and troubleshooting.',
     'A USB stick or keystroke-injection device plugged in at the back can type commands or boot another operating system.',
     'Disable unused ports in firmware, block USB storage, set a firmware password and lock the rack.', ('Lockdown Lab', '/labs/physical/')),
]

RACK_DEVICES = [
    ('Edge', 'patch', 'Patch panel (24 ports)', 'Cabling', 'Where the internet provider\'s hand-off and the building\'s cable runs terminate, each port labelled and numbered.',
     'An unlabelled or undocumented cable is a way in that nobody is watching.', 'Label and document every port, and audit the patching against the network diagram.', ('Networking Lab', '/linux/network/')),
    ('Edge', 'router', 'Edge router (1U)', 'Routing', 'Three onboard Gigabit ports (internet, firewall, spare), two module slots, a console port, an AUX port and a dedicated management port.',
     'Exposed management (Telnet, HTTP), default passwords and unpatched software are common targets; the router also takes DDoS floods first.', 'SSH only from the admin network, an enable secret, unused services off, and patching. Configure it yourself in the CLI lab.', ('Network CLI Lab: router', '/atlas/cli/?device=router')),
    ('Edge', 'firewall', 'Firewalls (two 1U units, high availability)', 'Policy', 'Two identical firewalls run as an active/standby pair. If the active unit fails, the standby takes over its addresses within seconds.',
     'Internet-facing firewalls and VPN gateways are among the most exploited devices in CISA\'s KEV catalog.', 'Patch quickly, default-deny rules, egress filtering, and logs sent to the SIEM.', ('Packet Lab', '/labs/packets/')),
    ('Core', 'core', 'Core switch (fibre)', 'Segmentation', 'A Layer 3 switch with 24 SFP+ cages for 10 Gb fibre and four 40/100 Gb QSFP uplinks. It routes between the VLANs.',
     'A flat network, where every server can reach every other, lets one compromised server reach them all.', 'Segment by role (web, app, data, management) and allow only the flows each tier needs.', ('Networking Lab', '/linux/network/')),
    ('Core', 'access', 'Access switch (48-port PoE+)', 'Edge ports', 'Forty-eight copper ports in four groups of twelve (odd numbers on top), Power over Ethernet for phones and access points, and four 10 Gb SFP+ uplinks.',
     'Live unused ports, everything in VLAN 1, rogue DHCP servers and hubs plugged in under desks.', 'VLANs, shut unused ports, port security, DHCP snooping, BPDU Guard and SSH-only management. Configure it yourself in the CLI lab.', ('Network CLI Lab: switch', '/atlas/cli/?device=switch')),
    ('Core', 'lb', 'Load balancer', 'Availability', 'Spreads incoming requests across web servers and takes failed ones out of rotation.',
     'It sees every request, so it is a good place to stop floods and bad requests, and a bad place for a misconfiguration.', 'Rate limiting, a web application firewall, and health checks.', ('SOC Simulator', '/labs/soc/')),
    ('Core', 'oob', 'Out-of-band management switch', 'Management', 'A separate 24-port network for server management controllers (BMCs), console servers and device management ports.',
     'If management ports share the main network, anyone on it can try default passwords on them.', 'Keep management on its own network with MFA-protected jump access.', ('Server explorer', '/atlas/server/')),
    ('Servers', 'web', 'Web servers (2U)', 'Internet-facing', 'Serve the website and API that customers use. Twelve 3.5-inch drive bays in three rows.',
     'The first thing attackers can reach, so application bugs here become footholds.', 'Patch, harden, run least privilege and segment them from the data tier.', ('Secure Code Review', '/labs/code-review/')),
    ('Servers', 'app', 'Application servers (2U)', 'Business logic', 'Run the business logic the web tier calls.',
     'Often trusted by everything else, which makes them a good pivot point.', 'Allow only the connections they need, and monitor admin logins.', ('Active Directory Lab', '/labs/active-directory/')),
    ('Servers', 'db', 'Database server (2U)', 'Crown jewels', 'Holds customer records, orders and credentials.',
     'Usually the attacker\'s goal: data theft, extortion and ransomware all end here.', 'No direct internet access, encryption, strict access and monitoring of large queries and exports.', ('Data Lab', '/labs/data/')),
    ('Servers', 'siem', 'SIEM and log server (2U)', 'Detection', 'Collects logs from every device so analysts can search and alert across all of them.',
     'Attackers try to delete or flood logs to hide.', 'Forward logs off the host quickly, protect them from deletion and alert on gaps.', ('Log Hunt', '/labs/logs/')),
    ('Data', 'storage', 'Storage array (4U, 24 bays)', 'Shared data', 'Shared disks for servers and file shares: 24 hot-swap 3.5-inch drives in six rows.',
     'Ransomware encrypts shared storage first because it hurts most.', 'Snapshots, least-privilege admin access, and monitoring for mass file changes.', ('Log Hunt', '/labs/logs/')),
    ('Data', 'backup', 'Backup appliance (2U)', 'Recovery', 'Keeps copies of servers and data to restore from.',
     'Modern ransomware hunts for backups and deletes or encrypts them before demanding payment.', 'Immutable copies, a separate admin account, an offline or offsite copy, and regular test restores.', ('Log Hunt', '/labs/logs/')),
    ('Wireless', 'ap', 'Wireless access point (ceiling)', 'Wi-Fi', 'A dual-band access point (2.4 GHz and 5 GHz) on the ceiling grid, powered over its one cable by PoE from switch port 24.',
     'Open or weak SSIDs, TKIP, default passwords and rogue access points let attackers join from the car park.', 'WPA2 or WPA3 with AES only (802.1X for staff), no open networks on the corporate VLAN, SSH-only management. Configure it yourself in the CLI lab.', ('Network CLI Lab: access point', '/atlas/cli/?device=ap')),
    ('Facility', 'cabling', 'Horizontal cable managers', 'Cabling', 'One-unit panels with fingers that route patch cables neatly between devices.',
     'Messy cabling hides unauthorised connections and causes mistakes during incidents.', 'Keep cabling tidy, colour-coded and documented.', ('Lockdown Lab', '/labs/physical/')),
    ('Facility', 'blank', 'Blanking panels', 'Airflow', 'Plates that close every empty rack unit.',
     'Without them, hot exhaust loops back into the intakes and equipment overheats.', 'Fill every empty unit, and keep a hot aisle and a cold aisle.', ('Server explorer', '/atlas/server/')),
    ('Facility', 'ups', 'UPS and battery pack (4U)', 'Power', 'A 2U uninterruptible power supply with a display, and a 2U extended battery pack below it. They carry the rack through a power cut.',
     'UPS units often have network cards with default passwords, and an attacker who turns one off takes the whole rack down.', 'Change defaults, put UPS management on the management network, and test batteries.', ('Lockdown Lab', '/labs/physical/')),
    ('Facility', 'frame', 'Rack, cable manager and PDU', 'Physical', 'The 42U frame with numbered rails, a vertical cable manager at the front and a power distribution unit (PDU) at the back.',
     'An unlocked rack door gives physical access to everything in it.', 'Locked racks, access logs and cameras in the data hall.', ('Lockdown Lab', '/labs/physical/')),
]

RACK_CONTROLS = [
    ('ddos', 'Upstream DDoS protection', 'Scrubbing and rate limits before the link fills'),
    ('seg', 'Network segmentation', 'Each tier talks only to the tier it needs'),
    ('egress', 'Egress filtering', 'Servers cannot send data to the internet'),
    ('immut', 'Immutable, offline backups', 'Locked copies even admins cannot delete'),
    ('oob', 'Out-of-band management', 'BMCs and consoles on their own network'),
]
SCENARIO_NAMES = [('normal', 'A normal day'), ('ddos', 'DDoS flood'), ('lateral', 'Lateral movement'), ('ransom', 'Ransomware'), ('exfil', 'Data theft'), ('mgmt', 'Management takeover')]

ICON = {
    'orbit': '<path d="M15 5.5C13 2.6 6.9 2 3.9 5.1M3 12.5c2 2.9 8.1 3.5 11.1.4M3.9 2.5v2.6h2.6M14.1 15.5v-2.6h-2.6"/>',
    'minus': '<path d="M4 9h10"/>', 'plus': '<path d="M4 9h10M9 4v10"/>', 'reset': '<path d="M3.5 9a5.5 5.5 0 1 0 1.6-3.9L3.5 6.7M3.5 3v3.7h3.7"/>',
    'eye': '<path d="M1.5 9s2.8-5 7.5-5 7.5 5 7.5 5-2.8 5-7.5 5-7.5-5-7.5-5Z"/><circle cx="9" cy="9" r="2.2"/>',
}


def icon(name: str) -> str:
    return f'<svg class="at-ic" viewBox="0 0 18 18" aria-hidden="true">{ICON[name]}</svg>'


def _inventory(site, parts, hide: bool) -> str:
    b, out, last = E(site.base), [], None
    for i, (grp, pid, name, tag, what, attack, defend, (lab, path)) in enumerate(parts, 1):
        if grp != last:
            out.append(f'<p class="at-group label">{E(grp)}</p>')
            last = grp
        eye = (f'<button type="button" class="at-eye" data-hide="{pid}" aria-pressed="false" aria-label="Hide {E(name)}">{icon("eye")}</button>' if hide else '')
        out.append(f'<div class="at-row"><details data-part="{pid}" data-tag="{E(tag)}"><summary><span class="at-num">{i:02d}</span><b>{E(name)}</b><span class="at-tag label">{E(tag)}</span></summary>'
                   f'<div class="at-card"><p>{E(what)}</p><dl><div><dt class="label">How it is attacked</dt><dd>{E(attack)}</dd></div>'
                   f'<div><dt class="label">How defenders protect it</dt><dd>{E(defend)}</dd></div></dl>'
                   f'<p class="at-practice"><a href="{b}{E(path)}">Practise: {E(lab)} →</a></p></div></details>{eye}</div>')
    return ''.join(out)


def _stage(views: list[tuple[str, str]], modes: bool, label: str) -> str:
    opts = ''.join(f'<option value="{v}">{E(t)}</option>' for v, t in views) + '<option value="free" hidden>Free orbit</option>'
    mode_html = ('<div class="at-modes" role="group" aria-label="Assembly view">'
                 '<button type="button" data-mode="assembled" aria-pressed="true">Assembled</button>'
                 '<button type="button" data-mode="exploded" aria-pressed="false">Exploded</button>'
                 '<button type="button" data-mode="inside" aria-pressed="false">Inside</button></div>') if modes else '<span></span>'
    return (f'<section class="at-stage" aria-label="Interactive 3D model">'
            f'<div class="at-render"><canvas id="at-canvas" tabindex="0" aria-label="{E(label)} Drag or use the arrow keys to rotate, scroll or press plus and minus to zoom, Home to reset. Click a part to inspect it."></canvas>'
            '<div class="at-callout" id="at-callout" hidden><i></i><b></b><span class="label"></span></div></div>'
            '<p class="at-status" id="at-status" role="status">Loading the 3D model…</p>'
            '<p class="at-hint label">Drag to orbit · Scroll or pinch to zoom · Click a part</p>'
            f'<label class="at-angle label"><span class="sr-only">Camera angle</span><select id="at-angle">{opts}</select></label>'
            f'<div class="at-toolbar">{mode_html}<div class="at-tools">'
            f'<button type="button" id="at-rotate" aria-pressed="false" aria-label="Auto-rotate" title="Auto-rotate">{icon("orbit")}</button>'
            f'<button type="button" id="at-minus" aria-label="Zoom out" title="Zoom out">{icon("minus")}</button>'
            f'<button type="button" id="at-plus" aria-label="Zoom in" title="Zoom in">{icon("plus")}</button>'
            f'<button type="button" id="at-reset" aria-label="Reset the view" title="Reset">{icon("reset")}</button></div></div></section>')


def server_page(site) -> str:
    body = site.heading('Server explorer', 'Take a rack server apart. Every part shows how attackers abuse it and how defenders protect it.', 'Learn / Hardware Atlas')
    stage = _stage([('studio', 'Studio view'), ('front', 'Front'), ('rear', 'Rear ports'), ('top', 'Top down'), ('board', 'Board close-up')], True, 'A 3D model of a 2U rack server.')
    panel = ('<aside class="at-panel" aria-label="Parts">'
             '<div class="at-head"><p class="label">Model inspector</p><h2>2U rack server</h2><p>Click a part, in the model or the list, to isolate it. Use the eye to hide a layer.</p>'
             '<button type="button" class="at-all" id="at-all" hidden>Show all parts</button></div>'
             '<div class="at-sep"><label for="at-explode">Separation <output id="at-pct" for="at-explode">0%</output></label><input id="at-explode" type="range" min="0" max="100" value="0"></div>'
             f'<div class="at-inv">{_inventory(site, SERVER_PARTS, True)}</div>'
             '<div class="at-spec"><div><b>2U</b>8.9 cm tall</div><div><b>2 × CPU</b>16 DIMMs</div><div><b>12</b>Hot-swap SSDs</div></div></aside>')
    return body + f'<div class="atlas" data-model="server">{stage}{panel}</div>' + _notes(site)


def rack_page(site) -> str:
    body = site.heading('Network rack explorer', 'Watch traffic move through a real rack layout, then run six attacks and switch on the defenses that stop them.', 'Learn / Hardware Atlas')
    stage = _stage([('studio', 'Studio view'), ('front', 'Front'), ('top', 'Edge, core and access'), ('wifi', 'Access point'), ('core', 'Servers'), ('bottom', 'Storage and power')], False, 'A 3D model of a 42U network rack and a ceiling access point, with animated traffic.')
    scen = ''.join(f'<button type="button" data-scenario="{i}" aria-pressed="{"true" if i == "normal" else "false"}">{E(n)}</button>' for i, n in SCENARIO_NAMES)
    ctl = ''.join(f'<label class="at-ctl"><input type="checkbox" data-control="{i}"><span><b>{E(n)}</b><small>{E(w)}</small></span></label>' for i, n, w in RACK_CONTROLS)
    sim = (f'<div class="at-sim"><p class="label">Scenario</p><div class="at-scen" role="group" aria-label="Scenario">{scen}</div>'
           '<p class="at-story" id="at-story">Choose a scenario to watch it play out on the rack.</p>'
           f'<p class="label">Defenses</p><div class="at-ctls">{ctl}</div>'
           '<div class="at-out" aria-live="polite"><p class="at-verdict label" id="at-verdict" data-v="normal">Normal</p><p id="at-result"></p>'
           '<p class="at-legend label"><i class="k-ok"></i>Traffic <i class="k-bad"></i>Attack <i class="k-log"></i>Log or alert</p>'
           '<a class="at-lab" id="at-lab" href="#">Practise it</a></div></div>')
    panel = ('<aside class="at-panel" aria-label="Rack and scenarios">'
             '<div class="at-head"><p class="label">Rack inspector</p><h2>42U network rack</h2><p>Run a scenario, switch defenses on, then click any device to see what it does.</p>'
             '<button type="button" class="at-all" id="at-all" hidden>Back to the whole rack</button></div>'
             f'{sim}<div class="at-inv">{_inventory(site, RACK_DEVICES, False)}</div></aside>')
    return body + f'<div class="atlas atlas-rack" data-model="rack">{stage}{panel}</div>' + _notes(site)


def _notes(site) -> str:
    return ('<section class="at-notes"><p class="label">About these models</p><p>These are original, simplified models drawn for teaching: real servers and racks vary by vendor and site. '
            'Part layouts follow common 2U server and 42U rack designs; the incidents and research named on each part are public and linked from the '
            f'<a href="{E(site.base)}/defend/hardware/">hardware</a> and <a href="{E(site.base)}/defend/infrastructure/">infrastructure</a> guides.</p></section>')


def landing_page(site) -> str:
    b = E(site.base)
    body = site.heading('Hardware Atlas', 'The machines you will defend, in 3D. Take them apart, watch traffic move through them, and see where attacks land.', 'Learn / Hardware Atlas')
    cards = [('server', 'Server explorer', '17 parts', 'Take a 2U rack server apart: drives, fans, processors, memory, the firmware chip, the TPM and the management controller. Each part shows how it is attacked and defended.'),
             ('rack', 'Network rack explorer', '6 scenarios', 'A 42U rack from the internet uplink to the UPS. Watch normal traffic, then run DDoS, lateral movement, ransomware, data theft and a management takeover, and switch on the defenses that stop them.'),
             ('cli', 'Network CLI Lab', '3 devices · 29 tasks', 'Configure the rack\'s router, 48-port PoE switch and access point from a Cisco IOS-style console. Harden each one, then attack your own configuration.')]
    grid = ''.join(f'<a class="at-pick" href="{b}/atlas/{k}/"><span class="at-pick-art at-art-{k}" aria-hidden="true">{_mini(k)}</span><span class="label">{E(m)}</span><b>{E(t)}</b><span>{E(d)}</span><em>{"Open the lab" if k == "cli" else "Open the explorer"} →</em></a>' for k, t, m, d in cards)
    return body + f'<div class="at-picks">{grid}</div>' + _notes(site)


def _mini(kind: str) -> str:
    """Line-art preview in the site's drawing style."""
    if kind == 'server':
        bays = ''.join(f'<rect x="{46 + i * 17}" y="62" width="13" height="40"/>' for i in range(12))
        return (f'<svg viewBox="0 0 320 170"><path class="ln" d="M30 52 L250 52 L292 28 L72 28 Z"/><rect class="ln" x="30" y="52" width="220" height="58"/><path class="ln" d="M250 52 L292 28 L292 86 L250 110"/>'
                f'<g class="bay">{bays}</g><path class="lt" d="M118 22 L118 8 M196 22 L196 8"/><circle class="dot" cx="118" cy="8" r="3"/><circle class="dot" cx="196" cy="8" r="3"/></svg>')
    if kind == 'cli':
        return ('<svg viewBox="0 0 320 170"><rect class="ln" x="40" y="26" width="240" height="118"/><path class="lt" d="M40 44 H280"/>'
                '<text x="56" y="70" class="tx">ACC-SW1(config)# int range g1/0/21 - 48</text><text x="56" y="90" class="tx">ACC-SW1(config-if-range)# shutdown</text>'
                '<text x="56" y="110" class="tx dim">%LINK-5-CHANGED: Gi1/0/21 down</text><rect class="dot" x="56" y="122" width="7" height="12"/></svg>')
    units = ''.join(f'<rect class="u{" hi" if i in (2, 6, 9) else ""}" x="112" y="{18 + i * 11}" width="96" height="8"/>' for i in range(13))
    return (f'<svg viewBox="0 0 320 170"><rect class="ln" x="104" y="10" width="112" height="152"/><g>{units}</g>'
            '<path class="lt" d="M216 40 H250 V104 H216 M216 72 H250"/><circle class="dot pk" cx="250" cy="60" r="3"/></svg>')


CLI_DEVICES = [
    ('router', 'EDGE-R1', 'Edge router', 'Interfaces, a default route, SSH, an ACL on the VTY lines'),
    ('switch', 'ACC-SW1', 'Access switch', 'VLANs, a locked trunk, port security, DHCP snooping'),
    ('ap', 'AP-1', 'Access point', 'Remove the open SSID, WPA2 with AES, SSH-only management'),
]
CHEAT = [
    ('Get in', ['enable', 'configure terminal', 'end   (or Ctrl+Z)', 'exit']),
    ('Look around', ['show running-config', 'show ip interface brief', 'show vlan brief', 'show interfaces status', 'show run | include vty']),
    ('Interfaces', ['interface g1/0/1', 'interface range g1/0/1 - 20', 'description <text>', 'no shutdown']),
    ('Save or undo', ['copy running-config startup-config', 'reload   (loses unsaved changes)', 'no <command>   (removes a setting)']),
]


def cli_page(site) -> str:
    body = site.heading('Network CLI Lab', 'Configure an edge router, a 48-port PoE switch and a ceiling access point from a Cisco IOS-style console, harden them, then attack your own configuration.', 'Practice / Hardware Atlas')
    tabs = ''.join(f'<button type="button" role="tab" data-dev="{k}" aria-selected="{"true" if k == "router" else "false"}"><span class="label">{E(h)}</span><b>{E(n)}</b><small>{E(w)}</small><span class="cli-prog label">0/0</span></button>' for k, h, n, w in CLI_DEVICES)
    cheat = ''.join(f'<div><dt class="label">{E(t)}</dt>' + ''.join(f'<dd><code>{E(c)}</code></dd>' for c in cmds) + '</div>' for t, cmds in CHEAT)
    lab = (f'<div class="cli" id="cli"><div class="cli-devs" role="tablist" aria-label="Device">{tabs}</div><div class="cli-grid"><div class="cli-main">'
           '<figure class="cli-view"><canvas id="cli-canvas" aria-label="3D front panel of the selected device. Port lights follow your configuration: green is up, dark is shut down, amber is an error or an open Wi-Fi network." tabindex="0"></canvas>'
           '<figcaption class="label"><i class="led-up"></i>Up <i class="led-off"></i>Shut down <i class="led-err"></i>Error or open Wi-Fi</figcaption></figure>'
           '<div class="lx-term cli-term"><div class="term-bar label"><span id="cli-title">Console</span><span class="term-actions"><button type="button" id="cli-reset">Reset device</button></span></div>'
           '<div class="term-out" id="cli-out" role="log" aria-live="polite" aria-label="Console output"></div>'
           '<form class="term-form" id="cli-form" autocomplete="off"><label class="term-ps1" id="cli-ps1" for="cli-in">Router&gt;</label>'
           '<input id="cli-in" class="term-in" type="text" spellcheck="false" autocapitalize="off" autocorrect="off" aria-label="Type an IOS command and press Enter. Question mark shows help, Tab completes."></form></div>'
           '<p class="cli-keys label">Enter runs · ? help · Tab completes · ↑ ↓ history · Ctrl+Z ends config mode · abbreviations work: conf t, int g0/0/0, sh run</p></div>'
           '<aside class="cli-side"><section class="cli-box"><p class="label">Hardening lab</p><h2 id="cli-task-title">Harden the device</h2>'
           '<p class="cli-score"><span id="cli-score">0 done</span><span class="cli-bar" id="cli-bar"><i></i></span></p><ol class="cli-tasks" id="cli-tasks"></ol></section>'
           '<section class="cli-box"><p class="label">Test your configuration</p><p class="cli-small">Run a real-world attack against the device as it is configured right now.</p><div class="cli-attacks" id="cli-attacks"></div></section>'
           f'<section class="cli-box"><p class="label">Cheat sheet</p><dl class="cli-cheat">{cheat}</dl></section></aside></div></div>')
    notes = ('<section class="at-notes"><p class="label">About this console</p><p>This is a training simulator that follows Cisco IOS and IOS XE command syntax, prompts and messages for the commands used here. '
             'It is not Cisco software and does not run real network code. Command coverage is focused on secure baseline configuration; '
             'unsupported commands return the same "% Invalid input" error a real device would. Your devices are saved in this browser only. '
             f'See the devices in place in the <a href="{E(site.base)}/atlas/rack/">network rack explorer</a>.</p></section>')
    return body + lab + notes


def build_atlas(site) -> None:
    site.page('/atlas/', 'Hardware Atlas', landing_page(site), 'Interactive 3D explorers of a rack server and a network rack, with how each part is attacked and defended.', 'Learn')
    site.page('/atlas/server/', 'Server explorer', server_page(site), 'Take a 2U rack server apart in 3D and see how each part is attacked and defended.', 'Learn', module='atlas')
    site.page('/atlas/rack/', 'Network rack explorer', rack_page(site), 'A 3D network rack with live traffic and six attack scenarios you contain by switching on defenses.', 'Learn', module='atlas')
    site.page('/atlas/cli/', 'Network CLI Lab', cli_page(site), 'Configure and harden a router, a switch and an access point from a Cisco IOS-style console, then attack your own configuration.', 'Practice', module='cli')
