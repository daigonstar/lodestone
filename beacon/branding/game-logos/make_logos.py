#!/usr/bin/env python3
"""Draws the Beacon Games logos as SVG (this folder) and renders PNGs for the app with headless Chromium.
Usage: python3 make_logos.py   (needs node with Playwright's chromium; PNGs go to ../../app/ui/games/logos/)"""
import os, subprocess, sys, pathlib

HERE = pathlib.Path(__file__).parent
OUT = HERE.parent.parent / "app/ui/games/logos"

# name, title, c1 (light), c2 (dark), glow, emblem svg (drawn in a 200x200 box, centre 100,100)
GAMES = {
 "bombers": ("BOMBERS", "#ffd66b", "#ff5a1f", "#ff7a3a", '''
   <circle cx="92" cy="118" r="62" fill="url(#em)" stroke="#2a0d05" stroke-width="6"/>
   <ellipse cx="72" cy="94" rx="18" ry="11" fill="#fff" opacity=".35" transform="rotate(-35 72 94)"/>
   <rect x="78" y="46" width="28" height="16" rx="3" fill="#3a3f55" stroke="#12141f" stroke-width="4"/>
   <path d="M106 52 C130 36 146 44 148 28" fill="none" stroke="#c9a46a" stroke-width="6" stroke-linecap="round"/>
   <g transform="translate(150 24)"><path d="M0-22 L6-7 L22-10 L11 2 L20 17 L4 10 L-3 24 L-5 8 L-21 8 L-10-3 L-16-18 L-2-10Z" fill="#fff3a8" stroke="#ff8a1f" stroke-width="3"/></g>'''),
 "brawl": ("BRAWL", "#ff9bff", "#7a2cff", "#b04dff", '''
   <path d="M100 18 L122 70 L180 74 L136 112 L152 168 L100 136 L48 168 L64 112 L20 74 L78 70Z" fill="url(#em)" stroke="#1d0a3d" stroke-width="6" stroke-linejoin="round"/>
   <g stroke="#1d0a3d" stroke-width="6" stroke-linecap="round"><path d="M64 150 L136 70" stroke="#e8f4ff" stroke-width="12"/><path d="M136 150 L64 70" stroke="#e8f4ff" stroke-width="12"/></g>
   <path d="M64 150 L136 70M136 150 L64 70" stroke="#6bd6ff" stroke-width="4" stroke-linecap="round"/>
   <circle cx="100" cy="110" r="12" fill="#fff" stroke="#1d0a3d" stroke-width="4"/>'''),
 "fighter": ("FIGHTER", "#ffe27a", "#e0202e", "#ff4a3a", '''
   <path d="M100 14 C104 46 150 62 150 110 C150 150 126 176 100 176 C74 176 50 150 50 110 C50 90 62 78 68 62 C74 80 84 82 88 78 C80 54 92 34 100 14Z" fill="url(#em)" stroke="#3a0508" stroke-width="6" stroke-linejoin="round"/>
   <path d="M100 74 C102 96 126 104 126 128 C126 148 114 160 100 160 C86 160 74 148 74 130 C74 118 82 112 86 104 C90 114 96 116 98 112 C94 98 98 88 100 74Z" fill="#ffe27a" opacity=".9"/>
   <path d="M30 170 L170 170" stroke="#ffe27a" stroke-width="5" stroke-linecap="round"/>'''),
 "streets": ("STREETS", "#8ff4ff", "#1aa3d6", "#38e8ff", '''
   <g fill="#0b1830" stroke="#8ff4ff" stroke-width="3"><rect x="18" y="96" width="30" height="76"/><rect x="52" y="62" width="34" height="110"/><rect x="90" y="84" width="26" height="88"/><rect x="120" y="50" width="34" height="122"/><rect x="158" y="90" width="26" height="82"/></g>
   <g fill="#ffe27a"><rect x="58" y="74" width="6" height="8"/><rect x="72" y="92" width="6" height="8"/><rect x="128" y="62" width="6" height="8"/><rect x="140" y="84" width="6" height="8"/><rect x="128" y="108" width="6" height="8"/><rect x="24" y="110" width="6" height="8"/></g>
   <path d="M60 128 Q60 108 80 108 L108 108 Q128 108 128 124 L128 150 Q128 166 110 166 L78 166 Q60 166 60 148Z" fill="url(#em)" stroke="#06202e" stroke-width="6" stroke-linejoin="round"/>
   <path d="M76 108 V132 M92 108 V132 M108 108 V132" stroke="#06202e" stroke-width="4"/>'''),
 "cards": ("CARDS", "#ffe27a", "#1f9d55", "#3dd17a", '''
   <g transform="rotate(-16 100 110)"><rect x="44" y="34" width="84" height="120" rx="10" fill="#f6efe0" stroke="#10311d" stroke-width="5"/><path d="M86 62 C86 62 62 84 62 100 C62 110 72 114 80 108 C78 120 74 124 70 128 L102 128 C98 124 94 120 92 108 C100 114 110 110 110 100 C110 84 86 62 86 62Z" fill="#1b1b2b"/></g>
   <g transform="rotate(14 120 112)"><rect x="88" y="42" width="84" height="120" rx="10" fill="#fff8ea" stroke="#10311d" stroke-width="5"/><path d="M130 66 L152 100 L130 134 L108 100Z" fill="#d6283a"/><text x="96" y="62" font-family="Inter" font-weight="900" font-size="18" fill="#d6283a">A</text></g>
   <circle cx="62" cy="158" r="22" fill="url(#em)" stroke="#10311d" stroke-width="5"/><circle cx="62" cy="158" r="12" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="6 4"/>'''),
}

def logo_svg(key, title, c1, c2, glow, emblem, sub="BEACON"):
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="720" height="260" viewBox="0 0 720 260">
<defs>
 <linearGradient id="em" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{c1}"/><stop offset="1" stop-color="{c2}"/></linearGradient>
 <linearGradient id="tx" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="{c1}"/><stop offset="1" stop-color="{c2}"/></linearGradient>
 <filter id="glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="7" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>
<g filter="url(#glow)" opacity=".55"><ellipse cx="116" cy="130" rx="86" ry="86" fill="{glow}" opacity=".35"/></g>
<g transform="translate(16 30)">{emblem}</g>
<g transform="skewX(-8)">
 <text x="256" y="92" font-family="Inter" font-weight="800" font-size="30" letter-spacing="14" fill="{c1}">{sub}</text>
 <text x="262" y="196" font-family="Inter" font-weight="900" font-size="{110 if len(title) <= 5 else 82 if len(title) <= 7 else 64}" letter-spacing="2" fill="#0a0a14" stroke="#0a0a14" stroke-width="14" stroke-linejoin="round">{title}</text>
 <text x="258" y="192" font-family="Inter" font-weight="900" font-size="{110 if len(title) <= 5 else 82 if len(title) <= 7 else 64}" letter-spacing="2" fill="url(#tx)" stroke="{c2}" stroke-width="2" stroke-linejoin="round" filter="url(#glow)">{title}</text>
</g>
<path d="M262 214 H690" stroke="{c1}" stroke-width="4" stroke-linecap="round" opacity=".8"/>
<path d="M262 226 H560" stroke="{c2}" stroke-width="3" stroke-linecap="round" opacity=".8"/>
</svg>'''

HUB_EMBLEM = '''
   <path d="M100 16 L112 60 L104 60 L124 168 L76 168 L96 60 L88 60Z" fill="url(#em)" stroke="#0c1030" stroke-width="5" stroke-linejoin="round"/>
   <path d="M60 100 Q100 56 140 100 M40 100 Q100 36 160 100" fill="none" stroke="#fff3a8" stroke-width="5" stroke-linecap="round" opacity=".9"/>
   <rect x="52" y="140" width="96" height="40" rx="18" fill="#1a1d3a" stroke="#8fb8ff" stroke-width="4"/>
   <path d="M72 150 V170 M62 160 H82" stroke="#8fb8ff" stroke-width="5" stroke-linecap="round"/><circle cx="122" cy="154" r="5" fill="#ff7a8a"/><circle cx="134" cy="166" r="5" fill="#7aff9a"/>'''

def build():
    OUT.mkdir(parents=True, exist_ok=True)
    items = {k: logo_svg(k, *v) for k, v in GAMES.items()}
    items["lobby"] = logo_svg("lobby", "GAMES", "#9fc4ff", "#5b6cff", "#7a8cff", HUB_EMBLEM)
    for k, svg in items.items():
        (HERE / f"{k}.svg").write_text(svg)
    # PNGs and a preview sheet are rendered by render.js (Node + Playwright's chromium)
    subprocess.run(["node", str(HERE / "render.js"), str(OUT)], check=True)

if __name__ == "__main__":
    build()
